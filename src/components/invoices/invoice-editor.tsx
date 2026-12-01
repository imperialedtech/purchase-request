"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Loader2, Plus, Save, Send, Trash2 } from "lucide-react";
import { Alert, Button, Card, CardHeader, Field, Input, Select, Textarea } from "@/components/ui";
import { saveInvoiceAction } from "@/app/actions/invoices";
import { invoiceLineTotal, invoiceTotals } from "@/lib/invoice-math";
import { formatMoney } from "@/lib/money";

type EntityOpt = { id: string; code: string; name: string; defaultCurrency: string; currencies: string[]; dueDays: number; paymentDetails: string; notes: string };
type Client = { clientName: string; clientCompany: string | null; clientEmail: string | null; clientPhone: string | null; clientAddress: string | null };
type Item = { key: number; description: string; quantity: string; unitPrice: string };
export type InvoiceFormValues = {
  entityId: string;
  currency: string;
  issueDate: string;
  dueDate: string;
  reference: string;
  clientName: string;
  clientCompany: string;
  clientEmail: string;
  clientPhone: string;
  clientAddress: string;
  items: { description: string; quantity: string; unitPrice: string }[];
  discount: string;
  taxRate: string;
  notes: string;
  paymentDetails: string;
};

const addDays = (iso: string, n: number) => {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};
const num = (v: string) => (/^\d*(\.\d*)?$/.test(v) ? v : null);

export function InvoiceEditor({ id, entities, clients, today, initial }: { id: string | null; entities: EntityOpt[]; clients: Client[]; today: string; initial?: InvoiceFormValues }) {
  const router = useRouter();
  const first = entities.find((e) => e.id === initial?.entityId) ?? entities[0];
  const [v, setV] = useState<Omit<InvoiceFormValues, "items">>(
    initial ?? {
      entityId: first.id,
      currency: first.defaultCurrency,
      issueDate: today,
      dueDate: addDays(today, first.dueDays),
      reference: "",
      clientName: "",
      clientCompany: "",
      clientEmail: "",
      clientPhone: "",
      clientAddress: "",
      discount: "0",
      taxRate: "0",
      notes: first.notes,
      paymentDetails: first.paymentDetails,
    },
  );
  const [items, setItems] = useState<Item[]>((initial?.items ?? [{ description: "", quantity: "1", unitPrice: "" }]).map((it, i) => ({ ...it, key: i })));
  const [nextKey, setNextKey] = useState(items.length);
  const [dueTouched, setDueTouched] = useState(Boolean(initial));
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  const entity = entities.find((e) => e.id === v.entityId) ?? first;
  const totals = useMemo(() => invoiceTotals(items.map((i) => ({ quantity: i.quantity || "0", unitPrice: i.unitPrice || "0" })), v.discount || "0", v.taxRate || "0"), [items, v.discount, v.taxRate]);
  const set = <K extends keyof typeof v>(k: K, val: (typeof v)[K]) => setV((p) => ({ ...p, [k]: val }));
  const m = (x: string) => formatMoney(x, v.currency);

  function pickClient(name: string) {
    set("clientName", name);
    const c = clients.find((x) => x.clientName === name);
    if (c) setV((p) => ({ ...p, clientName: name, clientCompany: c.clientCompany ?? "", clientEmail: c.clientEmail ?? "", clientPhone: c.clientPhone ?? "", clientAddress: c.clientAddress ?? "" }));
  }

  function save(issue: boolean) {
    setError(null);
    start(async () => {
      const r = await saveInvoiceAction(id, { ...v, items: items.map(({ description, quantity, unitPrice }) => ({ description, quantity, unitPrice })) }, issue);
      if (r.ok) router.push(`/invoices/${r.data!.id}${issue ? "?issued=1" : ""}`);
      else setError(r.error);
    });
  }

  return (
    <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_340px]">
      <div className="min-w-0 space-y-6">
        <Card>
          <CardHeader title="Billed to" description="Pick a previous client to fill their details, or type a new one." />
          <div className="grid gap-4 p-5 sm:grid-cols-2">
            <Field label="Client name" required>
              <Input list="iet-clients" value={v.clientName} onChange={(e) => pickClient(e.target.value)} maxLength={150} placeholder="e.g. Pixel Studio Ltd" autoFocus={!id} />
              <datalist id="iet-clients">
                {clients.map((c) => (
                  <option key={c.clientName} value={c.clientName} />
                ))}
              </datalist>
            </Field>
            <Field label="Company / organisation">
              <Input value={v.clientCompany} onChange={(e) => set("clientCompany", e.target.value)} maxLength={150} />
            </Field>
            <Field label="Email" hint="Used when you send the invoice">
              <Input type="email" value={v.clientEmail} onChange={(e) => set("clientEmail", e.target.value)} maxLength={200} />
            </Field>
            <Field label="Phone">
              <Input value={v.clientPhone} onChange={(e) => set("clientPhone", e.target.value)} maxLength={40} />
            </Field>
            <Field label="Address" className="sm:col-span-2">
              <Textarea rows={2} value={v.clientAddress} onChange={(e) => set("clientAddress", e.target.value)} maxLength={500} />
            </Field>
          </div>
        </Card>

        <Card>
          <CardHeader title="Invoice details" />
          <div className="grid gap-4 p-5 sm:grid-cols-2 lg:grid-cols-4">
            {entities.length > 1 && (
              <Field label="From (entity)" className="sm:col-span-2 lg:col-span-4">
                <Select
                  value={v.entityId}
                  onChange={(e) => {
                    const ent = entities.find((x) => x.id === e.target.value)!;
                    setV((p) => ({ ...p, entityId: ent.id, currency: ent.currencies.includes(p.currency) ? p.currency : ent.defaultCurrency, paymentDetails: p.paymentDetails || ent.paymentDetails, notes: p.notes || ent.notes }));
                  }}
                >
                  {entities.map((e) => (
                    <option key={e.id} value={e.id}>
                      {e.name} ({e.code})
                    </option>
                  ))}
                </Select>
              </Field>
            )}
            <Field label="Issue date" required>
              <Input
                type="date"
                value={v.issueDate}
                onChange={(e) => {
                  const d = e.target.value;
                  setV((p) => ({ ...p, issueDate: d, dueDate: dueTouched || !d ? p.dueDate : addDays(d, entity.dueDays) }));
                }}
              />
            </Field>
            <Field label="Due date" required>
              <Input
                type="date"
                value={v.dueDate}
                min={v.issueDate}
                onChange={(e) => {
                  setDueTouched(true);
                  set("dueDate", e.target.value);
                }}
              />
            </Field>
            <Field label="Currency" required>
              <Select value={v.currency} onChange={(e) => set("currency", e.target.value)}>
                {entity.currencies.map((c) => (
                  <option key={c}>{c}</option>
                ))}
              </Select>
            </Field>
            <Field label="Client reference / PO">
              <Input value={v.reference} onChange={(e) => set("reference", e.target.value)} maxLength={100} />
            </Field>
          </div>
        </Card>

        <Card>
          <CardHeader title="Items" description={`${items.length} item${items.length === 1 ? "" : "s"}`} />
          <div className="overflow-x-auto">
            <table className="w-full min-w-[640px] text-sm">
              <thead>
                <tr className="border-b border-slate-200 text-left text-[11px] tracking-wide text-slate-500 uppercase">
                  <th className="px-5 py-2.5 font-semibold">Description</th>
                  <th className="w-24 px-2 py-2.5 text-right font-semibold">Qty</th>
                  <th className="w-40 px-2 py-2.5 text-right font-semibold">Price</th>
                  <th className="w-40 px-2 py-2.5 text-right font-semibold">Amount</th>
                  <th className="w-12" />
                </tr>
              </thead>
              <tbody>
                {items.map((it, i) => (
                  <tr key={it.key} className="border-b border-slate-100 align-top">
                    <td className="px-5 py-2">
                      <Input aria-label={`Item ${i + 1} description`} value={it.description} maxLength={500} placeholder="What are you billing for?" onChange={(e) => setItems((l) => l.map((x) => (x.key === it.key ? { ...x, description: e.target.value } : x)))} />
                    </td>
                    <td className="px-2 py-2">
                      <Input aria-label={`Item ${i + 1} quantity`} inputMode="decimal" className="text-right" value={it.quantity} onChange={(e) => num(e.target.value) !== null && setItems((l) => l.map((x) => (x.key === it.key ? { ...x, quantity: e.target.value } : x)))} />
                    </td>
                    <td className="px-2 py-2">
                      <Input aria-label={`Item ${i + 1} price`} inputMode="decimal" className="text-right" placeholder="0.00" value={it.unitPrice} onChange={(e) => num(e.target.value) !== null && setItems((l) => l.map((x) => (x.key === it.key ? { ...x, unitPrice: e.target.value } : x)))} />
                    </td>
                    <td className="px-2 py-4 text-right font-medium whitespace-nowrap text-slate-900">{m(invoiceLineTotal(it.quantity || 0, it.unitPrice || 0).toFixed(2))}</td>
                    <td className="py-2 pr-3">
                      <button type="button" disabled={items.length === 1} onClick={() => setItems((l) => l.filter((x) => x.key !== it.key))} className="rounded p-2 text-slate-500 hover:bg-slate-100 hover:text-red-600 disabled:opacity-30" aria-label={`Remove item ${i + 1}`}>
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="p-4">
            <Button
              type="button"
              variant="secondary"
              size="sm"
              disabled={items.length >= 50}
              onClick={() => {
                setItems((l) => [...l, { key: nextKey, description: "", quantity: "1", unitPrice: "" }]);
                setNextKey((k) => k + 1);
              }}
            >
              <Plus className="h-4 w-4" /> Add item
            </Button>
          </div>
        </Card>

        <Card>
          <CardHeader title="Payment details & notes" description="Defaults come from the entity settings; you can change them for this invoice." />
          <div className="grid gap-4 p-5 sm:grid-cols-2">
            <Field label="Payment details (bank, account, sort code)">
              <Textarea rows={4} value={v.paymentDetails} onChange={(e) => set("paymentDetails", e.target.value)} maxLength={1000} />
            </Field>
            <Field label="Notes / terms">
              <Textarea rows={4} value={v.notes} onChange={(e) => set("notes", e.target.value)} maxLength={2000} />
            </Field>
          </div>
        </Card>
      </div>

      <div className="space-y-4 xl:sticky xl:top-20 xl:self-start">
        <Card>
          <CardHeader title="Summary" />
          <div className="space-y-3 p-5 text-sm">
            <div className="flex justify-between">
              <span className="text-slate-500">Subtotal</span>
              <span className="font-medium text-slate-900">{m(totals.subtotal)}</span>
            </div>
            <div className="flex items-center justify-between gap-3">
              <label htmlFor="inv-discount" className="text-slate-500">Discount</label>
              <Input id="inv-discount" inputMode="decimal" className="h-8 w-36 text-right" value={v.discount} onChange={(e) => num(e.target.value) !== null && set("discount", e.target.value)} />
            </div>
            <div className="flex items-center justify-between gap-3">
              <label htmlFor="inv-tax" className="text-slate-500">Tax / VAT (%)</label>
              <Input id="inv-tax" inputMode="decimal" className="h-8 w-36 text-right" value={v.taxRate} onChange={(e) => num(e.target.value) !== null && set("taxRate", e.target.value)} />
            </div>
            {Number(totals.taxAmount) > 0 && (
              <div className="flex justify-between">
                <span className="text-slate-500">Tax amount</span>
                <span className="text-slate-900">{m(totals.taxAmount)}</span>
              </div>
            )}
            <div className="flex items-center justify-between rounded-lg bg-brand-50 px-3 py-3 ring-1 ring-brand-200 ring-inset">
              <span className="font-semibold text-slate-900">Total</span>
              <span className="text-lg font-semibold text-slate-900">{m(totals.total)}</span>
            </div>
          </div>
        </Card>
        {error && <Alert tone="red">{error}</Alert>}
        <div className="grid gap-2">
          <Button type="button" onClick={() => save(true)} disabled={pending}>
            {pending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />} Save & issue
          </Button>
          <Button type="button" variant="secondary" onClick={() => save(false)} disabled={pending}>
            <Save className="h-4 w-4" /> Save as draft
          </Button>
          <p className="text-center text-[11px] text-slate-500">Issuing assigns the invoice number. Issued invoices can&apos;t be edited, only voided.</p>
        </div>
      </div>
    </div>
  );
}
