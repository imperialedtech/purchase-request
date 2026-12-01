import Decimal from "decimal.js";

// Client-safe invoice maths. The server recomputes totals with these same functions and never
// trusts amounts sent from the browser.

export type InvoiceLine = { quantity: Decimal.Value; unitPrice: Decimal.Value };

const money = (d: Decimal) => d.toDecimalPlaces(2, Decimal.ROUND_HALF_UP);

export function invoiceLineTotal(quantity: Decimal.Value, unitPrice: Decimal.Value) {
  return money(new Decimal(quantity || 0).mul(new Decimal(unitPrice || 0)));
}

/** Subtotal → minus discount → plus tax (percent of the discounted amount) → total. */
export function invoiceTotals(lines: InvoiceLine[], discount: Decimal.Value, taxRate: Decimal.Value) {
  const subtotal = lines.reduce((a, l) => a.add(invoiceLineTotal(l.quantity, l.unitPrice)), new Decimal(0));
  const disc = money(Decimal.min(new Decimal(discount || 0), subtotal));
  const taxable = subtotal.sub(disc);
  const taxAmount = money(taxable.mul(new Decimal(taxRate || 0)).div(100));
  const total = taxable.add(taxAmount);
  return { subtotal: subtotal.toFixed(2), discount: disc.toFixed(2), taxAmount: taxAmount.toFixed(2), total: total.toFixed(2) };
}

export type InvoiceDisplayStatus = "DRAFT" | "ISSUED" | "OVERDUE" | "PAID" | "VOID";

/** Today's date (YYYY-MM-DD) in Lagos, which is what due dates are compared against. */
export function todayLagos(now = new Date()) {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Lagos", year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
}

export const isoDate = (d: Date) => d.toISOString().slice(0, 10);

export function invoiceDisplayStatus(status: string, dueDate: Date | string, today = todayLagos()): InvoiceDisplayStatus {
  const due = typeof dueDate === "string" ? dueDate : isoDate(dueDate);
  if (status === "ISSUED" && due < today) return "OVERDUE";
  return status as InvoiceDisplayStatus;
}

export const INVOICE_STATUS_LABEL: Record<InvoiceDisplayStatus, string> = { DRAFT: "Draft", ISSUED: "Unpaid", OVERDUE: "Overdue", PAID: "Paid", VOID: "Void" };
export const INVOICE_STATUS_TONE: Record<InvoiceDisplayStatus, "gray" | "amber" | "red" | "green" | "slate"> = { DRAFT: "gray", ISSUED: "amber", OVERDUE: "red", PAID: "green", VOID: "slate" };
