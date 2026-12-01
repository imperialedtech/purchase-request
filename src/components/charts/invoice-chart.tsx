"use client";

import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { APPROVED, AXIS_TEXT, GRID, TOOLTIP_STYLE } from "./palette";

const INVOICED = "#3b82f6";
const compact = (n: number) => new Intl.NumberFormat("en-GB", { notation: "compact", maximumFractionDigits: 1 }).format(n);

/** Invoiced vs paid per month (one currency, one axis). */
export function InvoiceChart({ data, currency }: { data: { label: string; invoiced: number; paid: number }[]; currency: string }) {
  if (data.every((d) => d.invoiced === 0 && d.paid === 0)) return <p className="flex h-48 items-center justify-center text-sm text-slate-500">No invoices issued in the last 6 months</p>;
  return (
    <div>
      <div className="flex gap-5 px-1 pb-2 text-xs text-slate-600">
        <span className="flex items-center gap-1.5">
          <span className="h-2 w-2 rounded-full" style={{ background: INVOICED }} />
          Invoiced
        </span>
        <span className="flex items-center gap-1.5">
          <span className="h-2 w-2 rounded-full" style={{ background: APPROVED }} />
          Paid
        </span>
      </div>
      <div className="h-48">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={data} margin={{ top: 4, right: 4, left: 0, bottom: 0 }} barGap={2}>
            <CartesianGrid stroke={GRID} strokeDasharray="3 4" vertical={false} />
            <XAxis dataKey="label" tick={{ fontSize: 11, fill: AXIS_TEXT }} tickLine={false} axisLine={false} />
            <YAxis tick={{ fontSize: 11, fill: AXIS_TEXT }} tickLine={false} axisLine={false} width={44} tickFormatter={compact} />
            <Tooltip cursor={{ fill: "#1d1d1d" }} contentStyle={TOOLTIP_STYLE} formatter={(v, n) => [`${currency} ${Number(v).toLocaleString("en-GB", { maximumFractionDigits: 2 })}`, n]} />
            <Bar dataKey="invoiced" name="Invoiced" fill={INVOICED} radius={[4, 4, 0, 0]} maxBarSize={18} />
            <Bar dataKey="paid" name="Paid" fill={APPROVED} radius={[4, 4, 0, 0]} maxBarSize={18} />
          </BarChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}
