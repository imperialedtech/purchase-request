"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { db } from "@/server/db";
import { requireActor } from "@/server/auth/session";
import { rateLimit } from "@/server/auth/rate-limit";
import { toActionError, type ActionResult } from "@/server/errors";
import { emailConfigured, sendEmail } from "@/server/email";
import {
  deleteInvoiceDraft,
  getInvoice,
  issueInvoice,
  markInvoicePaid,
  recordInvoiceSent,
  saveInvoiceDraft,
  voidInvoice,
  type InvoiceInput,
} from "@/server/services/invoices";
import { invoiceFileName, renderInvoicePdf } from "@/server/pdf/render-invoice";
import { formatMoney } from "@/lib/money";
import { fmtDate } from "@/lib/utils";

const refresh = (id?: string) => {
  revalidatePath("/invoices");
  if (id) revalidatePath(`/invoices/${id}`);
  revalidatePath("/");
};

/** Saves a draft; with `issue` it is issued in the same transaction so it gets its number at once. */
export async function saveInvoiceAction(
  id: string | null,
  input: InvoiceInput,
  issue: boolean,
): Promise<ActionResult<{ id: string }>> {
  const actor = await requireActor();
  try {
    const inv = await db.$transaction(async (tx) => {
      const saved = await saveInvoiceDraft(tx, actor, id, input);
      return issue ? issueInvoice(tx, actor, saved.id) : saved;
    });
    refresh(inv.id);
    return {
      ok: true,
      data: { id: inv.id },
      message: issue ? `Invoice ${inv.invoiceNumber} issued` : "Draft saved",
    };
  } catch (e) {
    return toActionError(e);
  }
}

export async function issueInvoiceAction(id: string): Promise<ActionResult> {
  const actor = await requireActor();
  try {
    const inv = await db.$transaction((tx) => issueInvoice(tx, actor, id));
    refresh(id);
    return { ok: true, message: `Invoice ${inv.invoiceNumber} issued` };
  } catch (e) {
    return toActionError(e);
  }
}

export async function markInvoicePaidAction(
  id: string,
  paidOn: string,
  reference: string,
): Promise<ActionResult> {
  const actor = await requireActor();
  try {
    await db.$transaction((tx) =>
      markInvoicePaid(tx, actor, id, { paidOn, reference }),
    );
    refresh(id);
    return { ok: true, message: "Payment recorded" };
  } catch (e) {
    return toActionError(e);
  }
}

export async function voidInvoiceAction(
  id: string,
  reason: string,
): Promise<ActionResult> {
  const actor = await requireActor();
  try {
    await db.$transaction((tx) => voidInvoice(tx, actor, id, reason));
    refresh(id);
    return { ok: true, message: "Invoice voided" };
  } catch (e) {
    return toActionError(e);
  }
}

export async function deleteInvoiceDraftAction(
  id: string,
): Promise<ActionResult> {
  const actor = await requireActor();
  try {
    await db.$transaction((tx) => deleteInvoiceDraft(tx, actor, id));
    refresh();
    return { ok: true, message: "Draft deleted" };
  } catch (e) {
    return toActionError(e);
  }
}

/** Emails the invoice PDF to the client (or another address the user enters). */
export async function sendInvoiceAction(
  id: string,
  toRaw: string,
  message: string,
): Promise<ActionResult> {
  const actor = await requireActor();
  try {
    const to = z
      .string()
      .trim()
      .email("Enter a valid email address")
      .parse(toRaw);
    const note = z
      .string()
      .trim()
      .max(2000)
      .parse(message ?? "");
    if (!emailConfigured())
      return { ok: false, error: "Email is not configured on this server" };
    const rl = await rateLimit(db, `invoice-send:${actor.id}`, 20, 60 * 60_000);
    if (!rl.allowed)
      return {
        ok: false,
        error: "Too many invoices sent recently. Try again later.",
      };

    const inv = await getInvoice(db, actor, id);
    if (!inv.canManage)
      return { ok: false, error: "You are not permitted to send invoices" };
    if (inv.status === "DRAFT" || inv.status === "VOID")
      return {
        ok: false,
        error:
          inv.status === "DRAFT"
            ? "Issue the invoice before sending it"
            : "A void invoice cannot be sent",
      };

    const pdf = await renderInvoicePdf(inv);
    const from = inv.entity.legalName || inv.entity.name;
    const amountDue =
      inv.status === "PAID"
        ? "Paid"
        : formatMoney(inv.total.toString(), inv.currency);
    try {
      await sendEmail({
        to,
        replyTo: inv.entity.email ?? undefined,
        subject: `Invoice ${inv.invoiceNumber} from ${from}`,
        intro:
          note ||
          `Dear ${inv.clientName}, please find attached invoice ${inv.invoiceNumber} from ${from}.`,
        lines: [
          ["Invoice", inv.invoiceNumber ?? ""],
          ["Amount due", amountDue],
          ["Due date", fmtDate(inv.dueDate)],
          ...(inv.reference
            ? ([["Reference", inv.reference]] as [string, string][])
            : []),
        ],
        actions: [],
        attachments: [
          {
            filename: invoiceFileName(inv),
            content: pdf,
            contentType: "application/pdf",
          },
        ],
        footer: `${from}${inv.entity.email ? ` · ${inv.entity.email}` : ""}${inv.entity.phone ? ` · ${inv.entity.phone}` : ""}`,
      });
    } catch (err) {
      console.error("[IPRAMS] invoice email failed", err);
      return {
        ok: false,
        error: `Sending failed: ${err instanceof Error ? err.message.slice(0, 200) : "mail server error"}`,
      };
    }
    await db.$transaction((tx) => recordInvoiceSent(tx, actor, id, to));
    refresh(id);
    return { ok: true, message: `Invoice emailed to ${to}` };
  } catch (e) {
    if (e instanceof z.ZodError)
      return { ok: false, error: e.issues[0]?.message ?? "Invalid input" };
    console.error("[IPRAMS] invoice email failed", e);
    return toActionError(e);
  }
}
