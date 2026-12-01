import { z } from "zod";
import Decimal from "decimal.js";
import type { Prisma } from "@prisma/client";
import type { DB, Tx } from "../db";
import { type Actor, assertCan, entitiesWith } from "../auth/actor";
import { conflict, invalid, notFound } from "../errors";
import { audit } from "./audit";
import { formatPrNumber } from "./workflow";
import { invoiceDisplayStatus, invoiceLineTotal, invoiceTotals, isoDate, todayLagos } from "@/lib/invoice-math";

const dateStr = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Enter a valid date");
const optText = (max: number) => z.string().trim().max(max).optional().default("");
const amount = (label: string) =>
  z
    .string()
    .trim()
    .regex(/^\d+(\.\d{1,2})?$/, `${label}: enter an amount with up to 2 decimals`);

export const invoiceSchema = z.object({
  entityId: z.string().uuid(),
  currency: z.string().length(3),
  issueDate: dateStr,
  dueDate: dateStr,
  reference: optText(100),
  clientName: z.string().trim().min(2, "Enter the client's name").max(150),
  clientCompany: optText(150),
  clientEmail: z.union([z.literal(""), z.string().trim().email("Enter a valid email")]).optional().default(""),
  clientPhone: optText(40),
  clientAddress: optText(500),
  items: z
    .array(
      z.object({
        description: z.string().trim().min(1, "Describe each item").max(500),
        quantity: z.string().trim().regex(/^\d+(\.\d{1,3})?$/, "Quantity: up to 3 decimals"),
        unitPrice: amount("Price"),
      }),
    )
    .min(1, "Add at least one item")
    .max(50, "An invoice can have at most 50 items"),
  discount: amount("Discount").optional().default("0"),
  taxRate: z
    .string()
    .trim()
    .regex(/^\d+(\.\d{1,2})?$/, "Tax rate: a percentage such as 7.5")
    .optional()
    .default("0"),
  notes: optText(2000),
  paymentDetails: optText(1000),
});
export type InvoiceInput = z.input<typeof invoiceSchema>;

const nul = (s: string) => s || null;
const asDate = (s: string) => new Date(`${s}T00:00:00.000Z`);

function validate(raw: InvoiceInput) {
  const r = invoiceSchema.safeParse(raw);
  if (!r.success) {
    const first = r.error.issues[0];
    throw invalid(first?.message ?? "Check the invoice details");
  }
  const input = r.data;
  if (input.dueDate < input.issueDate) throw invalid("The due date cannot be before the issue date");
  if (new Decimal(input.taxRate).gt(100)) throw invalid("Tax rate cannot exceed 100%");
  for (const it of input.items) if (new Decimal(it.quantity).lte(0)) throw invalid("Quantity must be greater than zero");
  const totals = invoiceTotals(input.items, input.discount, input.taxRate);
  if (new Decimal(input.discount).gt(totals.subtotal)) throw invalid("The discount cannot be more than the subtotal");
  return { input, totals };
}

async function checkEntity(tx: Tx, actor: Actor, entityId: string, currency: string) {
  assertCan(actor, "invoice.manage", entityId);
  const entity = await tx.entity.findUnique({ where: { id: entityId } });
  if (!entity || !entity.isActive) throw notFound("Entity not found");
  if (!entity.allowedCurrencies.includes(currency)) throw invalid(`${currency} is not an allowed currency for ${entity.code}`);
  return entity;
}

function itemRows(items: { description: string; quantity: string; unitPrice: string }[]) {
  return items.map((it, i) => ({ position: i + 1, description: it.description, quantity: it.quantity, unitPrice: it.unitPrice, lineTotal: invoiceLineTotal(it.quantity, it.unitPrice).toFixed(2) }));
}

/** Creates a draft (id null) or updates an existing draft. Issued invoices are never edited. */
export async function saveInvoiceDraft(tx: Tx, actor: Actor, id: string | null, raw: InvoiceInput) {
  const { input, totals } = validate(raw);
  await checkEntity(tx, actor, input.entityId, input.currency);
  const data = {
    entityId: input.entityId,
    currency: input.currency,
    issueDate: asDate(input.issueDate),
    dueDate: asDate(input.dueDate),
    reference: nul(input.reference),
    clientName: input.clientName,
    clientCompany: nul(input.clientCompany),
    clientEmail: nul(input.clientEmail),
    clientPhone: nul(input.clientPhone),
    clientAddress: nul(input.clientAddress),
    subtotal: totals.subtotal,
    discount: totals.discount,
    taxRate: input.taxRate,
    taxAmount: totals.taxAmount,
    total: totals.total,
    notes: nul(input.notes),
    paymentDetails: nul(input.paymentDetails),
  };
  if (!id) {
    const inv = await tx.invoice.create({ data: { ...data, createdById: actor.id, createdByName: actor.name, items: { create: itemRows(input.items) } } });
    await audit(tx, { actor, action: "INVOICE_CREATED", targetType: "Invoice", targetId: inv.id, entityId: inv.entityId, summary: `Draft invoice for ${inv.clientName} created (${inv.currency} ${inv.total.toFixed(2)})` });
    return inv;
  }
  await lock(tx, id);
  const existing = await tx.invoice.findUnique({ where: { id } });
  if (!existing) throw notFound();
  assertCan(actor, "invoice.manage", existing.entityId);
  if (existing.status !== "DRAFT") throw conflict("Only draft invoices can be edited");
  await tx.invoiceItem.deleteMany({ where: { invoiceId: id } });
  const inv = await tx.invoice.update({ where: { id }, data: { ...data, items: { create: itemRows(input.items) } } });
  await audit(tx, { actor, action: "INVOICE_UPDATED", targetType: "Invoice", targetId: id, entityId: inv.entityId, summary: `Draft invoice for ${inv.clientName} updated (${inv.currency} ${inv.total.toFixed(2)})` });
  return inv;
}

async function lock(tx: Tx, id: string) {
  await tx.$queryRaw`SELECT id FROM "invoices" WHERE id = ${id}::uuid FOR UPDATE`;
}

async function loadForChange(tx: Tx, actor: Actor, id: string) {
  await lock(tx, id);
  const inv = await tx.invoice.findUnique({ where: { id }, include: { entity: true } });
  if (!inv) throw notFound();
  assertCan(actor, "invoice.manage", inv.entityId);
  return inv;
}

/** Issues a draft: allocates the next invoice number for the entity and year, atomically. */
export async function issueInvoice(tx: Tx, actor: Actor, id: string) {
  const inv = await loadForChange(tx, actor, id);
  if (inv.status !== "DRAFT") throw conflict("This invoice has already been issued");
  const year = inv.issueDate.getUTCFullYear();
  const rows = await tx.$queryRaw<{ lastValue: number }[]>`
    INSERT INTO "invoice_number_sequences" ("entityId", "year", "lastValue")
    VALUES (${inv.entityId}::uuid, ${year}, 1)
    ON CONFLICT ("entityId", "year") DO UPDATE SET "lastValue" = "invoice_number_sequences"."lastValue" + 1
    RETURNING "lastValue"`;
  const invoiceNumber = formatPrNumber(inv.entity.invoiceNumberFormat, inv.entity.code, year, rows[0]!.lastValue, inv.entity.sequencePadding);
  const out = await tx.invoice.update({ where: { id }, data: { status: "ISSUED", invoiceNumber, issuedAt: new Date(), issuedByName: actor.name } });
  await audit(tx, { actor, action: "INVOICE_ISSUED", targetType: "Invoice", targetId: id, entityId: inv.entityId, summary: `Invoice ${invoiceNumber} issued to ${inv.clientName} (${inv.currency} ${inv.total.toFixed(2)})` });
  return out;
}

export async function markInvoicePaid(tx: Tx, actor: Actor, id: string, raw: { paidOn: string; reference: string }) {
  const paidOn = dateStr.parse(raw.paidOn);
  const reference = z.string().trim().max(120).parse(raw.reference ?? "");
  const inv = await loadForChange(tx, actor, id);
  if (inv.status !== "ISSUED") throw conflict("Only unpaid issued invoices can be marked as paid");
  if (paidOn > todayLagos()) throw invalid("The payment date cannot be in the future");
  const out = await tx.invoice.update({ where: { id }, data: { status: "PAID", paidAt: asDate(paidOn), paymentReference: reference || null, markedPaidByName: actor.name } });
  await audit(tx, { actor, action: "INVOICE_PAID", targetType: "Invoice", targetId: id, entityId: inv.entityId, summary: `Invoice ${inv.invoiceNumber} marked paid on ${paidOn}${reference ? ` (ref ${reference})` : ""}` });
  return out;
}

export async function voidInvoice(tx: Tx, actor: Actor, id: string, reasonRaw: string) {
  const reason = z.string().trim().min(3, "Give a reason for voiding").max(500).parse(reasonRaw ?? "");
  const inv = await loadForChange(tx, actor, id);
  if (inv.status !== "ISSUED") throw conflict("Only unpaid issued invoices can be voided");
  const out = await tx.invoice.update({ where: { id }, data: { status: "VOID", voidedAt: new Date(), voidReason: reason } });
  await audit(tx, { actor, action: "INVOICE_VOIDED", targetType: "Invoice", targetId: id, entityId: inv.entityId, summary: `Invoice ${inv.invoiceNumber} voided: ${reason}` });
  return out;
}

/** Drafts have no number yet, so they can be deleted outright. */
export async function deleteInvoiceDraft(tx: Tx, actor: Actor, id: string) {
  const inv = await loadForChange(tx, actor, id);
  if (inv.status !== "DRAFT") throw conflict("Issued invoices cannot be deleted; void them instead");
  await tx.invoice.delete({ where: { id } });
  await audit(tx, { actor, action: "INVOICE_DRAFT_DELETED", targetType: "Invoice", targetId: id, entityId: inv.entityId, summary: `Draft invoice for ${inv.clientName} deleted` });
}

export async function recordInvoiceSent(tx: Tx, actor: Actor, id: string, to: string) {
  await tx.invoice.update({ where: { id }, data: { sentAt: new Date(), sentTo: to } });
  const inv = await tx.invoice.findUniqueOrThrow({ where: { id } });
  await audit(tx, { actor, action: "INVOICE_SENT", targetType: "Invoice", targetId: id, entityId: inv.entityId, summary: `Invoice ${inv.invoiceNumber} emailed to ${to}` });
}

// ───────────────────────────── reading ─────────────────────────────

function viewableWhere(actor: Actor): Prisma.InvoiceWhereInput {
  return { entityId: { in: entitiesWith(actor, "invoice.view") } };
}

export async function getInvoice(db: DB, actor: Actor, id: string) {
  const inv = await db.invoice.findFirst({ where: { AND: [{ id }, viewableWhere(actor)] }, include: { items: { orderBy: { position: "asc" } }, entity: true } });
  if (!inv) throw notFound();
  return { ...inv, displayStatus: invoiceDisplayStatus(inv.status, inv.dueDate), canManage: entitiesWith(actor, "invoice.manage").includes(inv.entityId) };
}

export type InvoiceFilter = "ALL" | "DRAFT" | "UNPAID" | "OVERDUE" | "PAID" | "VOID";

export async function listInvoices(db: DB, actor: Actor, opts: { status?: InvoiceFilter; q?: string }) {
  const today = asDate(todayLagos());
  const status: Prisma.InvoiceWhereInput =
    opts.status === "DRAFT" ? { status: "DRAFT" }
    : opts.status === "UNPAID" ? { status: "ISSUED" }
    : opts.status === "OVERDUE" ? { status: "ISSUED", dueDate: { lt: today } }
    : opts.status === "PAID" ? { status: "PAID" }
    : opts.status === "VOID" ? { status: "VOID" }
    : {};
  const q = opts.q?.trim();
  const search: Prisma.InvoiceWhereInput = q
    ? { OR: [{ invoiceNumber: { contains: q, mode: "insensitive" } }, { clientName: { contains: q, mode: "insensitive" } }, { clientCompany: { contains: q, mode: "insensitive" } }, { reference: { contains: q, mode: "insensitive" } }] }
    : {};
  const rows = await db.invoice.findMany({ where: { AND: [viewableWhere(actor), status, search] }, orderBy: [{ createdAt: "desc" }], take: 200 });
  return rows.map((r) => ({ ...r, displayStatus: invoiceDisplayStatus(r.status, r.dueDate) }));
}

/** Figures for the invoice page and dashboard. Amounts stay per currency and are never converted. */
export async function invoiceStats(db: DB, actor: Actor) {
  const where = viewableWhere(actor);
  const today = todayLagos();
  const monthStart = `${today.slice(0, 7)}-01`;
  const since = new Date(`${today.slice(0, 7)}-01T00:00:00.000Z`);
  since.setUTCMonth(since.getUTCMonth() - 5);
  const [open, paidRecent, issuedRecent, drafts] = await Promise.all([
    db.invoice.findMany({ where: { AND: [where, { status: "ISSUED" }] }, select: { currency: true, total: true, dueDate: true } }),
    db.invoice.findMany({ where: { AND: [where, { status: "PAID", paidAt: { gte: since } }] }, select: { currency: true, total: true, paidAt: true } }),
    db.invoice.findMany({ where: { AND: [where, { status: { in: ["ISSUED", "PAID"] }, issueDate: { gte: since } }] }, select: { currency: true, total: true, issueDate: true } }),
    db.invoice.count({ where: { AND: [where, { status: "DRAFT" }] } }),
  ]);
  const add = (m: Record<string, Decimal>, c: string, v: Decimal.Value) => (m[c] = (m[c] ?? new Decimal(0)).add(v));
  const fix = (m: Record<string, Decimal>) => Object.fromEntries(Object.entries(m).map(([k, v]) => [k, v.toFixed(2)]));
  const outstanding: Record<string, Decimal> = {};
  const overdue: Record<string, Decimal> = {};
  const paidThisMonth: Record<string, Decimal> = {};
  let overdueCount = 0;
  for (const i of open) {
    add(outstanding, i.currency, i.total.toString());
    if (isoDate(i.dueDate) < today) {
      overdueCount++;
      add(overdue, i.currency, i.total.toString());
    }
  }
  for (const p of paidRecent) if (p.paidAt && isoDate(p.paidAt) >= monthStart) add(paidThisMonth, p.currency, p.total.toString());

  const counts: Record<string, number> = {};
  for (const r of [...open, ...paidRecent, ...issuedRecent]) counts[r.currency] = (counts[r.currency] ?? 0) + 1;
  const currency = Object.entries(counts).sort((a, b) => b[1] - a[1])[0]?.[0] ?? "NGN";
  const months: { key: string; label: string; invoiced: number; paid: number }[] = [];
  for (let i = 0; i < 6; i++) {
    const d = new Date(since);
    d.setUTCMonth(since.getUTCMonth() + i);
    months.push({ key: d.toISOString().slice(0, 7), label: d.toLocaleString("en-GB", { month: "short", timeZone: "UTC" }), invoiced: 0, paid: 0 });
  }
  for (const r of issuedRecent) if (r.currency === currency) {
    const m = months.find((x) => x.key === isoDate(r.issueDate).slice(0, 7));
    if (m) m.invoiced += Number(r.total);
  }
  for (const r of paidRecent) if (r.currency === currency && r.paidAt) {
    const m = months.find((x) => x.key === isoDate(r.paidAt!).slice(0, 7));
    if (m) m.paid += Number(r.total);
  }
  return { outstanding: fix(outstanding), overdue: fix(overdue), overdueCount, unpaidCount: open.length, paidThisMonth: fix(paidThisMonth), drafts, currency, months };
}

/** Defaults for a new invoice: entity "From" details, payment details, notes and due date. */
export async function invoiceDefaults(db: DB, actor: Actor) {
  const ids = entitiesWith(actor, "invoice.manage");
  const entities = await db.entity.findMany({ where: { id: { in: ids }, isActive: true }, orderBy: { code: "asc" } });
  const clients = await db.invoice.findMany({
    where: { entityId: { in: ids } },
    distinct: ["clientName"],
    orderBy: { createdAt: "desc" },
    take: 100,
    select: { clientName: true, clientCompany: true, clientEmail: true, clientPhone: true, clientAddress: true },
  });
  return {
    entities: entities.map((e) => ({ id: e.id, code: e.code, name: e.name, defaultCurrency: e.defaultCurrency, currencies: e.allowedCurrencies, dueDays: e.invoiceDueDays, paymentDetails: e.invoicePaymentDetails ?? "", notes: e.invoiceNotes ?? "" })),
    clients,
    today: todayLagos(),
  };
}
