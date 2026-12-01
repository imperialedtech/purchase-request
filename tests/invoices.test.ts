import { describe, expect, it } from "vitest";
import { db, world } from "./helpers";
import { deleteInvoiceDraft, getInvoice, invoiceStats, issueInvoice, listInvoices, markInvoicePaid, saveInvoiceDraft, voidInvoice, type InvoiceInput } from "@/server/services/invoices";
import { invoiceTotals, todayLagos } from "@/lib/invoice-math";
import type { Actor } from "@/server/auth/actor";

const base = async (over: Partial<InvoiceInput> = {}): Promise<InvoiceInput> => {
  const w = await world();
  const today = todayLagos();
  return {
    entityId: w.ietId,
    currency: "NGN",
    issueDate: today,
    dueDate: today,
    clientName: "Pixel Studio Ltd",
    clientEmail: "accounts@pixel.example",
    items: [
      { description: "LMS setup", quantity: "1", unitPrice: "150000.00" },
      { description: "Training sessions", quantity: "3", unitPrice: "25000.50" },
    ],
    discount: "1000",
    taxRate: "7.5",
    ...over,
  };
};
const draft = async (actor: Actor, over: Partial<InvoiceInput> = {}) => db.$transaction(async (tx) => saveInvoiceDraft(tx, actor, null, await base(over)));

describe("invoice maths", () => {
  it("applies discount before tax and rounds to kobo", () => {
    const t = invoiceTotals([{ quantity: "3", unitPrice: "25000.50" }, { quantity: "1", unitPrice: "150000" }], "1000", "7.5");
    expect(t).toEqual({ subtotal: "225001.50", discount: "1000.00", taxAmount: "16800.11", total: "240801.61" });
  });
});

describe("invoices", () => {
  it("finance creates a draft with server-computed totals; issuing assigns sequential numbers", async () => {
    const w = await world();
    const a = await draft(w.actors.finance);
    expect(a.status).toBe("DRAFT");
    expect(a.invoiceNumber).toBeNull();
    expect(a.total.toFixed(2)).toBe("240801.61");

    const b = await draft(w.actors.finance);
    const ia = await db.$transaction((tx) => issueInvoice(tx, w.actors.finance, a.id));
    const ib = await db.$transaction((tx) => issueInvoice(tx, w.actors.finance, b.id));
    const year = new Date().getFullYear();
    expect(ia.invoiceNumber).toMatch(new RegExp(`^IET-INV-${year}-\\d{4}$`));
    expect(Number(ib.invoiceNumber!.slice(-4))).toBe(Number(ia.invoiceNumber!.slice(-4)) + 1);
    await expect(db.$transaction((tx) => issueInvoice(tx, w.actors.finance, a.id))).rejects.toThrow(/already been issued/);
  });

  it("gives concurrent issues unique numbers", async () => {
    const w = await world();
    const drafts = await Promise.all(Array.from({ length: 8 }, () => draft(w.actors.finance)));
    const issued = await Promise.all(drafts.map((d) => db.$transaction((tx) => issueInvoice(tx, w.actors.finance, d.id))));
    expect(new Set(issued.map((i) => i.invoiceNumber)).size).toBe(8);
  });

  it("locks issued invoices, records payment and voiding", async () => {
    const w = await world();
    const d = await draft(w.actors.finance);
    await db.$transaction((tx) => issueInvoice(tx, w.actors.finance, d.id));
    await expect(db.$transaction(async (tx) => saveInvoiceDraft(tx, w.actors.finance, d.id, await base({ clientName: "Changed" })))).rejects.toThrow(/Only draft/);
    await expect(db.$transaction((tx) => deleteInvoiceDraft(tx, w.actors.finance, d.id))).rejects.toThrow(/void them instead/);

    const paid = await db.$transaction((tx) => markInvoicePaid(tx, w.actors.finance, d.id, { paidOn: todayLagos(), reference: "TRF-123" }));
    expect(paid.status).toBe("PAID");
    await expect(db.$transaction((tx) => voidInvoice(tx, w.actors.finance, d.id, "Duplicate"))).rejects.toThrow(/Only unpaid/);

    const e = await draft(w.actors.finance);
    await db.$transaction((tx) => issueInvoice(tx, w.actors.finance, e.id));
    await expect(db.$transaction((tx) => voidInvoice(tx, w.actors.finance, e.id, ""))).rejects.toThrow();
    expect((await db.$transaction((tx) => voidInvoice(tx, w.actors.finance, e.id, "Raised in error"))).status).toBe("VOID");
  });

  it("rejects invalid input", async () => {
    const w = await world();
    await expect(draft(w.actors.finance, { items: [] })).rejects.toThrow(/at least one item/);
    await expect(draft(w.actors.finance, { dueDate: "2000-01-01" })).rejects.toThrow(/due date/);
    await expect(draft(w.actors.finance, { discount: "999999999" })).rejects.toThrow(/discount/);
    await expect(draft(w.actors.finance, { currency: "JPY" })).rejects.toThrow(/not an allowed currency/);
    await expect(draft(w.actors.finance, { items: [{ description: "x", quantity: "0", unitPrice: "10" }] })).rejects.toThrow(/greater than zero/);
  });

  it("enforces permissions: employees cannot see or create; viewers can see but not change", async () => {
    const w = await world();
    const d = await draft(w.actors.finance);
    await expect(draft(w.actors.employee)).rejects.toThrow();
    await expect(getInvoice(db, w.actors.employee, d.id)).rejects.toThrow();
    expect((await listInvoices(db, w.actors.employee, {})).length).toBe(0);

    const seen = await getInvoice(db, w.actors.viewer, d.id);
    expect(seen.canManage).toBe(false);
    await expect(db.$transaction((tx) => issueInvoice(tx, w.actors.viewer, d.id))).rejects.toThrow();
    await expect(getInvoice(db, w.actors.paveOnly, d.id)).rejects.toThrow();
  });

  it("shows overdue invoices and outstanding totals", async () => {
    const w = await world();
    const d = await draft(w.actors.finance, { issueDate: "2026-01-05", dueDate: "2026-01-20" });
    await db.$transaction((tx) => issueInvoice(tx, w.actors.finance, d.id));
    expect((await getInvoice(db, w.actors.finance, d.id)).displayStatus).toBe("OVERDUE");
    expect((await listInvoices(db, w.actors.finance, { status: "OVERDUE" })).some((i) => i.id === d.id)).toBe(true);
    const s = await invoiceStats(db, w.actors.finance);
    expect(s.overdueCount).toBeGreaterThanOrEqual(1);
    expect(Number(s.outstanding.NGN)).toBeGreaterThan(0);
  });

  it("database rejects inconsistent line totals and issued invoices without numbers", async () => {
    const w = await world();
    const d = await draft(w.actors.finance);
    await expect(db.invoiceItem.create({ data: { invoiceId: d.id, position: 9, description: "x", quantity: "2", unitPrice: "10", lineTotal: "25" } })).rejects.toThrow();
    await expect(db.invoice.update({ where: { id: d.id }, data: { status: "ISSUED" } })).rejects.toThrow();
  });
});

describe("invoice PDF", () => {
  it("renders a PDF for an issued invoice", async () => {
    const { renderInvoicePdf } = await import("@/server/pdf/render-invoice");
    const w = await world();
    const d = await draft(w.actors.finance);
    await db.$transaction((tx) => issueInvoice(tx, w.actors.finance, d.id));
    const buf = await renderInvoicePdf(await getInvoice(db, w.actors.finance, d.id));
    expect(buf.subarray(0, 4).toString()).toBe("%PDF");
    expect(buf.length).toBeGreaterThan(2000);
  });
});

describe("profile", () => {
  it("lets every user edit their own name, job title and phone", async () => {
    const { updateOwnProfile, setOwnAvatar } = await import("@/server/services/admin");
    const w = await world();
    await db.user.update({ where: { id: w.ids.employee2 }, data: { canEditProfile: false } });
    await db.$transaction((tx) => updateOwnProfile(tx, w.actors.employee2, { name: "Ada Obi", jobTitle: "Programme Officer", phone: "+234 800 000 0000" }));
    const u = await db.user.findUniqueOrThrow({ where: { id: w.ids.employee2 } });
    expect([u.name, u.jobTitle, u.phone]).toEqual(["Ada Obi", "Programme Officer", "+234 800 000 0000"]);
    await expect(db.$transaction((tx) => updateOwnProfile(tx, w.actors.employee2, { name: "A", jobTitle: "", phone: "" }))).rejects.toThrow();

    const prev = await db.$transaction((tx) => setOwnAvatar(tx, w.actors.employee2, "avatars/test-key"));
    expect(prev).toBeNull();
    expect(await db.$transaction((tx) => setOwnAvatar(tx, w.actors.employee2, null))).toBe("avatars/test-key");
  });
});
