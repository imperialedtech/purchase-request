import "server-only";
import { renderToBuffer } from "@react-pdf/renderer";
import type { getInvoice } from "../services/invoices";
import { InvoiceDocument } from "./invoice-document";
import { loadLogo } from "./logo";

type Inv = Awaited<ReturnType<typeof getInvoice>>;

export async function renderInvoicePdf(inv: Inv) {
  const { logo, onDark } = await loadLogo(inv.entity);
  return renderToBuffer(
    InvoiceDocument({
      logo,
      logoOnDark: onDark,
      from: { name: inv.entity.name, legalName: inv.entity.legalName, address: inv.entity.address, email: inv.entity.email, phone: inv.entity.phone },
      invoiceNumber: inv.invoiceNumber,
      status: inv.displayStatus,
      issueDate: inv.issueDate,
      dueDate: inv.dueDate,
      reference: inv.reference,
      client: { name: inv.clientName, company: inv.clientCompany, email: inv.clientEmail, phone: inv.clientPhone, address: inv.clientAddress },
      currency: inv.currency,
      items: inv.items.map((i) => ({ description: i.description, quantity: i.quantity.toString(), unitPrice: i.unitPrice.toString(), lineTotal: i.lineTotal.toString() })),
      subtotal: inv.subtotal.toString(),
      discount: inv.discount.toString(),
      taxRate: inv.taxRate.toString(),
      taxAmount: inv.taxAmount.toString(),
      total: inv.total.toString(),
      notes: inv.notes,
      paymentDetails: inv.paymentDetails,
      paidAt: inv.paidAt,
      footerText: inv.entity.pdfFooterText,
    }),
  );
}

export const invoiceFileName = (inv: { invoiceNumber: string | null; clientName: string }) => `${inv.invoiceNumber ?? `Draft-invoice-${inv.clientName.replace(/[^\w]+/g, "-")}`}.pdf`;
