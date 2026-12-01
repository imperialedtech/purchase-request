import Image from "next/image";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, Mail, Phone } from "lucide-react";
import { requireActor } from "@/server/auth/session";
import { db } from "@/server/db";
import { getInvoice } from "@/server/services/invoices";
import { AppError } from "@/server/errors";
import { emailConfigured } from "@/server/email";
import { Alert, Badge, Card } from "@/components/ui";
import { InvoiceActions } from "@/components/invoices/invoice-actions";
import { INVOICE_STATUS_LABEL, INVOICE_STATUS_TONE, todayLagos } from "@/lib/invoice-math";
import { formatMoney } from "@/lib/money";
import { cn, fmtDate, fmtDateTime } from "@/lib/utils";

export const metadata = { title: "Invoice" };

export default async function InvoicePage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ issued?: string }> }) {
  const { id } = await params;
  const justIssued = (await searchParams).issued === "1";
  const actor = await requireActor();
  let inv;
  try {
    inv = await getInvoice(db, actor, id);
  } catch (e) {
    if (e instanceof AppError) notFound();
    throw e;
  }
  const m = (v: { toString(): string }) => formatMoney(v.toString(), inv.currency);
  const termDays = Math.round((inv.dueDate.getTime() - inv.issueDate.getTime()) / 86_400_000);
  const amountDue = inv.status === "PAID" || inv.status === "VOID" ? "0" : inv.total.toString();
  const from = inv.entity;

  return (
    <div className="space-y-5">
      <div className="no-print flex flex-wrap items-center justify-between gap-3">
        <Link href="/invoices" className="inline-flex items-center gap-1.5 text-sm text-slate-600 hover:text-slate-900">
          <ArrowLeft className="h-4 w-4" /> Back to invoices
        </Link>
        <InvoiceActions id={inv.id} status={inv.displayStatus} canManage={inv.canManage} clientEmail={inv.clientEmail} today={todayLagos()} emailEnabled={emailConfigured()} invoiceNumber={inv.invoiceNumber} />
      </div>

      {justIssued && inv.invoiceNumber && <Alert tone="green" title={`Invoice ${inv.invoiceNumber} issued`}>You can now send it to the client, download it or print it.</Alert>}
      {inv.status === "DRAFT" && <Alert tone="amber" title="Draft">This invoice has no number yet and hasn&apos;t been sent. Issue it when it&apos;s ready.</Alert>}
      {inv.displayStatus === "OVERDUE" && <Alert tone="red" title="Overdue">Payment was due on {fmtDate(inv.dueDate)}.</Alert>}
      {inv.status === "VOID" && <Alert tone="red" title={`Voided ${fmtDate(inv.voidedAt)}`}>{inv.voidReason}</Alert>}

      <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_300px]">
        <Card className="overflow-hidden">
          {/* header band */}
          <div className="relative flex flex-wrap items-center justify-between gap-4 border-b-2 border-brand-600 bg-black px-6 py-6 sm:px-8">
            <div aria-hidden className="pointer-events-none absolute -top-20 right-10 h-48 w-48 rounded-full bg-[radial-gradient(closest-side,rgba(220,38,38,0.3),transparent)]" />
            {from.code === "IET" && !from.logoKey ? (
              <Image src="/brand/iet-logo-white.png" alt={from.name} width={140} height={27} className="h-[27px] w-auto" />
            ) : from.logoKey ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={`/api/entities/${from.id}/logo`} alt={from.name} className="h-9 w-auto" />
            ) : (
              <span className="text-lg font-semibold text-white">{from.name}</span>
            )}
            <div className="relative text-right">
              <p className="text-2xl font-semibold tracking-[0.2em] text-white">INVOICE</p>
              <p className="mt-1 text-sm text-slate-500">{inv.invoiceNumber ?? "Draft — number assigned on issue"}</p>
            </div>
          </div>

          <div className="grid gap-6 px-6 py-6 sm:grid-cols-2 sm:px-8">
            <div>
              <p className="text-[11px] font-semibold tracking-wide text-slate-500 uppercase">From</p>
              <p className="mt-1.5 font-semibold text-slate-900">{from.legalName || from.name}</p>
              {from.address && <p className="text-sm whitespace-pre-line text-slate-600">{from.address}</p>}
              {from.email && <p className="text-sm text-slate-600">{from.email}</p>}
              {from.phone && <p className="text-sm text-slate-600">{from.phone}</p>}
            </div>
            <div className="rounded-lg border border-slate-200 bg-canvas/40 p-4 text-sm">
              <dl className="space-y-1.5">
                <div className="flex justify-between gap-3">
                  <dt className="text-slate-500">Status</dt>
                  <dd>
                    <Badge tone={INVOICE_STATUS_TONE[inv.displayStatus]}>{INVOICE_STATUS_LABEL[inv.displayStatus]}</Badge>
                  </dd>
                </div>
                <div className="flex justify-between gap-3">
                  <dt className="text-slate-500">Issue date</dt>
                  <dd className="text-slate-900">{fmtDate(inv.issueDate)}</dd>
                </div>
                <div className="flex justify-between gap-3">
                  <dt className="text-slate-500">Due date</dt>
                  <dd className={cn("text-slate-900", inv.displayStatus === "OVERDUE" && "font-medium text-red-600")}>{fmtDate(inv.dueDate)}</dd>
                </div>
                <div className="flex justify-between gap-3">
                  <dt className="text-slate-500">Terms</dt>
                  <dd className="text-slate-900">{termDays === 0 ? "Due on receipt" : `Net ${termDays} days`}</dd>
                </div>
                {inv.reference && (
                  <div className="flex justify-between gap-3">
                    <dt className="text-slate-500">Reference</dt>
                    <dd className="text-slate-900">{inv.reference}</dd>
                  </div>
                )}
              </dl>
              <div className="mt-3 flex items-center justify-between rounded-md bg-brand-50 px-3 py-2.5 ring-1 ring-brand-200 ring-inset">
                <span className="font-medium text-slate-900">Amount due</span>
                <span className="text-lg font-semibold text-brand-700">{m(amountDue)}</span>
              </div>
            </div>
          </div>

          <div className="border-t border-slate-200 px-6 py-5 sm:px-8">
            <p className="text-[11px] font-semibold tracking-wide text-slate-500 uppercase">Billed to</p>
            <p className="mt-1.5 font-semibold text-slate-900">{inv.clientName}</p>
            {inv.clientCompany && <p className="text-sm text-slate-600">{inv.clientCompany}</p>}
            {inv.clientAddress && <p className="text-sm whitespace-pre-line text-slate-600">{inv.clientAddress}</p>}
            <div className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-sm text-slate-600">
              {inv.clientEmail && (
                <span className="inline-flex items-center gap-1.5">
                  <Mail className="h-3.5 w-3.5 text-slate-500" /> {inv.clientEmail}
                </span>
              )}
              {inv.clientPhone && (
                <span className="inline-flex items-center gap-1.5">
                  <Phone className="h-3.5 w-3.5 text-slate-500" /> {inv.clientPhone}
                </span>
              )}
            </div>
          </div>

          <div className="overflow-x-auto border-t border-slate-200">
            <table className="w-full min-w-[520px] text-sm">
              <thead>
                <tr className="bg-slate-50 text-left text-[11px] tracking-wide text-slate-500 uppercase">
                  <th className="px-6 py-3 font-semibold sm:px-8">Description</th>
                  <th className="px-3 py-3 text-right font-semibold">Qty</th>
                  <th className="px-3 py-3 text-right font-semibold">Price</th>
                  <th className="px-6 py-3 text-right font-semibold sm:px-8">Amount</th>
                </tr>
              </thead>
              <tbody>
                {inv.items.map((it) => (
                  <tr key={it.id} className="border-b border-slate-100">
                    <td className="px-6 py-3 text-slate-900 sm:px-8">{it.description}</td>
                    <td className="px-3 py-3 text-right text-slate-700">{Number(it.quantity)}</td>
                    <td className="px-3 py-3 text-right whitespace-nowrap text-slate-700">{m(it.unitPrice)}</td>
                    <td className="px-6 py-3 text-right font-medium whitespace-nowrap text-slate-900 sm:px-8">{m(it.lineTotal)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="flex justify-end px-6 py-5 sm:px-8">
            <dl className="w-full max-w-xs space-y-2 text-sm">
              <div className="flex justify-between">
                <dt className="text-slate-500">Subtotal</dt>
                <dd className="text-slate-900">{m(inv.subtotal)}</dd>
              </div>
              {Number(inv.discount) > 0 && (
                <div className="flex justify-between">
                  <dt className="text-slate-500">Discount</dt>
                  <dd className="text-slate-900">− {m(inv.discount)}</dd>
                </div>
              )}
              {Number(inv.taxRate) > 0 && (
                <div className="flex justify-between">
                  <dt className="text-slate-500">Tax ({Number(inv.taxRate)}%)</dt>
                  <dd className="text-slate-900">{m(inv.taxAmount)}</dd>
                </div>
              )}
              <div className="flex justify-between border-t border-slate-200 pt-2 text-base">
                <dt className="font-semibold text-slate-900">Total</dt>
                <dd className="font-semibold text-slate-900">{m(inv.total)}</dd>
              </div>
              {inv.status === "PAID" && inv.paidAt && <p className="text-right text-xs font-medium text-emerald-600">Paid on {fmtDate(inv.paidAt)}</p>}
            </dl>
          </div>

          {(inv.paymentDetails || inv.notes) && (
            <div className="grid gap-4 border-t border-slate-200 px-6 py-5 sm:grid-cols-2 sm:px-8">
              {inv.paymentDetails && (
                <div>
                  <p className="text-[11px] font-semibold tracking-wide text-slate-500 uppercase">Payment details</p>
                  <p className="mt-1.5 text-sm whitespace-pre-line text-slate-700">{inv.paymentDetails}</p>
                  {inv.invoiceNumber && <p className="mt-1 text-sm text-slate-700">Payment reference: <span className="font-medium text-slate-900">{inv.invoiceNumber}</span></p>}
                </div>
              )}
              {inv.notes && (
                <div>
                  <p className="text-[11px] font-semibold tracking-wide text-slate-500 uppercase">Notes</p>
                  <p className="mt-1.5 text-sm whitespace-pre-line text-slate-700">{inv.notes}</p>
                </div>
              )}
            </div>
          )}
          <p className="border-t border-slate-200 px-6 py-4 text-center text-sm text-slate-500 sm:px-8">Thank you for your business.</p>
        </Card>

        <div className="no-print space-y-4">
          <Card className="p-5">
            <p className="text-xs font-medium text-slate-500">Amount due</p>
            <p className="mt-1 text-2xl font-semibold text-slate-900">{m(amountDue)}</p>
            <p className="mt-1 text-xs text-slate-500">
              {inv.status === "PAID" ? `Paid ${fmtDate(inv.paidAt)}${inv.paymentReference ? ` · ref ${inv.paymentReference}` : ""}` : inv.status === "VOID" ? "Voided" : `Due ${fmtDate(inv.dueDate)}`}
            </p>
          </Card>
          <Card className="p-5">
            <p className="mb-3 text-sm font-semibold text-slate-900">History</p>
            <ol className="space-y-3 text-xs">
              <li>
                <p className="text-slate-800">Created by {inv.createdByName}</p>
                <p className="text-slate-500">{fmtDateTime(inv.createdAt)}</p>
              </li>
              {inv.issuedAt && (
                <li>
                  <p className="text-slate-800">Issued by {inv.issuedByName}</p>
                  <p className="text-slate-500">{fmtDateTime(inv.issuedAt)}</p>
                </li>
              )}
              {inv.sentAt && (
                <li>
                  <p className="text-slate-800">Last emailed to {inv.sentTo}</p>
                  <p className="text-slate-500">{fmtDateTime(inv.sentAt)}</p>
                </li>
              )}
              {inv.paidAt && (
                <li>
                  <p className="text-slate-800">Marked paid by {inv.markedPaidByName}</p>
                  <p className="text-slate-500">Paid {fmtDate(inv.paidAt)}</p>
                </li>
              )}
              {inv.voidedAt && (
                <li>
                  <p className="text-slate-800">Voided</p>
                  <p className="text-slate-500">{fmtDateTime(inv.voidedAt)}</p>
                </li>
              )}
            </ol>
          </Card>
        </div>
      </div>
    </div>
  );
}
