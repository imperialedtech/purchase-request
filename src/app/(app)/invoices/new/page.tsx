import Link from "next/link";
import { redirect } from "next/navigation";
import { requireActor } from "@/server/auth/session";
import { entitiesWith } from "@/server/auth/actor";
import { db } from "@/server/db";
import { invoiceDefaults } from "@/server/services/invoices";
import { PageHeader } from "@/components/ui";
import { InvoiceEditor } from "@/components/invoices/invoice-editor";

export const metadata = { title: "New invoice" };

export default async function NewInvoicePage() {
  const actor = await requireActor();
  if (entitiesWith(actor, "invoice.manage").length === 0) redirect("/invoices");
  const d = await invoiceDefaults(db, actor);
  if (d.entities.length === 0) redirect("/invoices");
  return (
    <>
      <PageHeader
        title="New invoice"
        breadcrumb={
          <Link href="/invoices" className="hover:underline">
            Invoices
          </Link>
        }
        description="Fill in the client and items. Totals update as you type."
      />
      <InvoiceEditor id={null} entities={d.entities} clients={d.clients} today={d.today} />
    </>
  );
}
