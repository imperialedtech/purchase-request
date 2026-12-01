import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { requireActor } from "@/server/auth/session";
import { db } from "@/server/db";
import { getInvoice, invoiceDefaults } from "@/server/services/invoices";
import { AppError } from "@/server/errors";
import { PageHeader } from "@/components/ui";
import { InvoiceEditor } from "@/components/invoices/invoice-editor";
import { isoDate } from "@/lib/invoice-math";

export const metadata = { title: "Edit invoice" };

export default async function EditInvoicePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const actor = await requireActor();
  let inv;
  try {
    inv = await getInvoice(db, actor, id);
  } catch (e) {
    if (e instanceof AppError) notFound();
    throw e;
  }
  if (!inv.canManage || inv.status !== "DRAFT") redirect(`/invoices/${id}`);
  const d = await invoiceDefaults(db, actor);
  return (
    <>
      <PageHeader
        title="Edit draft invoice"
        breadcrumb={
          <Link href="/invoices" className="hover:underline">
            Invoices
          </Link>
        }
      />
      <InvoiceEditor
        id={inv.id}
        entities={d.entities}
        clients={d.clients}
        today={d.today}
        initial={{
          entityId: inv.entityId,
          currency: inv.currency,
          issueDate: isoDate(inv.issueDate),
          dueDate: isoDate(inv.dueDate),
          reference: inv.reference ?? "",
          clientName: inv.clientName,
          clientCompany: inv.clientCompany ?? "",
          clientEmail: inv.clientEmail ?? "",
          clientPhone: inv.clientPhone ?? "",
          clientAddress: inv.clientAddress ?? "",
          items: inv.items.map((i) => ({ description: i.description, quantity: String(Number(i.quantity)), unitPrice: i.unitPrice.toFixed(2) })),
          discount: inv.discount.toFixed(2),
          taxRate: String(Number(inv.taxRate)),
          notes: inv.notes ?? "",
          paymentDetails: inv.paymentDetails ?? "",
        }}
      />
    </>
  );
}
