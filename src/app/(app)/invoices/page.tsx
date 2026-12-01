import Link from "next/link";
import { redirect } from "next/navigation";
import { AlertTriangle, CheckCircle2, FilePen, Plus, ReceiptText, Search, Wallet } from "lucide-react";
import { requireActor } from "@/server/auth/session";
import { entitiesWith } from "@/server/auth/actor";
import { db } from "@/server/db";
import { invoiceStats, listInvoices, type InvoiceFilter } from "@/server/services/invoices";
import { Badge, Card, EmptyState, Input, LinkButton, PageHeader, Table, Td, Th } from "@/components/ui";
import { INVOICE_STATUS_LABEL, INVOICE_STATUS_TONE } from "@/lib/invoice-math";
import { formatCompactMoney, formatMoney } from "@/lib/money";
import { cn, fmtDate } from "@/lib/utils";

export const metadata = { title: "Invoices" };

const FILTERS: { key: InvoiceFilter; label: string }[] = [
  { key: "ALL", label: "All" },
  { key: "DRAFT", label: "Drafts" },
  { key: "UNPAID", label: "Unpaid" },
  { key: "OVERDUE", label: "Overdue" },
  { key: "PAID", label: "Paid" },
  { key: "VOID", label: "Void" },
];

function Money({ m }: { m: Record<string, string> }) {
  const e = Object.entries(m);
  if (!e.length) return <>—</>;
  return (
    <>
      {e.map(([c, v]) => (
        <span key={c} className="block" title={formatMoney(v, c)}>
          {formatCompactMoney(v, c)}
        </span>
      ))}
    </>
  );
}

export default async function InvoicesPage({ searchParams }: { searchParams: Promise<{ status?: string; q?: string }> }) {
  const actor = await requireActor();
  if (entitiesWith(actor, "invoice.view").length === 0) redirect("/");
  const canManage = entitiesWith(actor, "invoice.manage").length > 0;
  const sp = await searchParams;
  const status = (FILTERS.find((f) => f.key === sp.status)?.key ?? "ALL") as InvoiceFilter;
  const [rows, stats] = await Promise.all([listInvoices(db, actor, { status, q: sp.q }), invoiceStats(db, actor)]);

  const cards = [
    { label: "Outstanding", value: <Money m={stats.outstanding} />, sub: `${stats.unpaidCount} unpaid invoice${stats.unpaidCount === 1 ? "" : "s"}`, icon: Wallet, color: "#d97706", href: "/invoices?status=UNPAID" },
    { label: "Overdue", value: <Money m={stats.overdue} />, sub: `${stats.overdueCount} past due date`, icon: AlertTriangle, color: "#ef4444", href: "/invoices?status=OVERDUE" },
    { label: "Paid this month", value: <Money m={stats.paidThisMonth} />, sub: "Payments recorded", icon: CheckCircle2, color: "#16a34a", href: "/invoices?status=PAID" },
    { label: "Drafts", value: stats.drafts, sub: "Not yet issued", icon: FilePen, color: "#8b5cf6", href: "/invoices?status=DRAFT" },
  ];

  return (
    <>
      <PageHeader
        title="Invoices"
        description="Invoices issued by Imperial EdTech to its clients."
        actions={
          canManage ? (
            <LinkButton href="/invoices/new">
              <Plus className="h-4 w-4" /> New invoice
            </LinkButton>
          ) : undefined
        }
      />

      <div className="grid grid-cols-2 gap-4 xl:grid-cols-4">
        {cards.map((c) => (
          <Link key={c.label} href={c.href}>
            <Card className="flex h-full items-start gap-3 p-4 transition hover:border-slate-300">
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg" style={{ background: `${c.color}1f`, color: c.color, boxShadow: `inset 0 0 0 1px ${c.color}40` }}>
                <c.icon className="h-4 w-4" />
              </span>
              <div className="min-w-0">
                <p className="text-xs font-medium text-slate-500">{c.label}</p>
                <div className="mt-0.5 truncate text-xl font-semibold text-slate-900">{c.value}</div>
                <p className="mt-0.5 text-[11px] text-slate-500">{c.sub}</p>
              </div>
            </Card>
          </Link>
        ))}
      </div>

      <Card className="mt-6 overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-4 py-3">
          <nav className="flex flex-wrap gap-1" aria-label="Filter invoices">
            {FILTERS.map((f) => (
              <Link
                key={f.key}
                href={`/invoices${f.key === "ALL" ? "" : `?status=${f.key}`}`}
                aria-current={status === f.key ? "page" : undefined}
                className={cn("rounded-md px-3 py-1.5 text-xs font-medium transition-colors", status === f.key ? "bg-brand-600 text-white" : "text-slate-600 hover:bg-slate-100 hover:text-slate-900")}
              >
                {f.label}
              </Link>
            ))}
          </nav>
          <form className="relative w-full max-w-xs" role="search">
            {status !== "ALL" && <input type="hidden" name="status" value={status} />}
            <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-500" />
            <Input name="q" defaultValue={sp.q ?? ""} placeholder="Search number, client, reference…" aria-label="Search invoices" className="pl-9" />
          </form>
        </div>
        {rows.length === 0 ? (
          <EmptyState
            icon={<ReceiptText className="h-8 w-8" />}
            title={sp.q || status !== "ALL" ? "No invoices match" : "No invoices yet"}
            description={canManage ? "Create your first invoice to bill a client." : undefined}
            action={canManage && !sp.q && status === "ALL" ? <LinkButton href="/invoices/new" size="sm">New invoice</LinkButton> : undefined}
          />
        ) : (
          <Table>
            <thead>
              <tr>
                <Th>Invoice</Th>
                <Th>Client</Th>
                <Th>Issued</Th>
                <Th>Due</Th>
                <Th className="text-right">Amount</Th>
                <Th>Status</Th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id} className="hover:bg-slate-50">
                  <Td>
                    <Link href={`/invoices/${r.id}`} className="font-medium text-brand-700 hover:underline">
                      {r.invoiceNumber ?? "Draft"}
                    </Link>
                  </Td>
                  <Td>
                    <p className="font-medium text-slate-900">{r.clientName}</p>
                    {r.clientCompany && <p className="text-xs text-slate-500">{r.clientCompany}</p>}
                  </Td>
                  <Td className="whitespace-nowrap">{fmtDate(r.issueDate)}</Td>
                  <Td className={cn("whitespace-nowrap", r.displayStatus === "OVERDUE" && "font-medium text-red-600")}>{fmtDate(r.dueDate)}</Td>
                  <Td className="text-right font-medium whitespace-nowrap text-slate-900">{formatMoney(r.total.toString(), r.currency)}</Td>
                  <Td>
                    <Badge tone={INVOICE_STATUS_TONE[r.displayStatus]}>{INVOICE_STATUS_LABEL[r.displayStatus]}</Badge>
                  </Td>
                </tr>
              ))}
            </tbody>
          </Table>
        )}
      </Card>
    </>
  );
}
