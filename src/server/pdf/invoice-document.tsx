import React from "react";
import { Document, Image, Page, StyleSheet, Text, View } from "@react-pdf/renderer";
import { formatMoney } from "@/lib/money";
import { INVOICE_STATUS_LABEL, type InvoiceDisplayStatus } from "@/lib/invoice-math";
import { fmtDate } from "@/lib/utils";

const INK = "#0a0a0a";
const RED = "#dc2626";
const MUTED = "#6b7280";
const BORDER = "#e5e7eb";

const s = StyleSheet.create({
  page: { paddingBottom: 56, fontFamily: "Helvetica", fontSize: 9.5, color: "#111827" },
  header: { backgroundColor: INK, paddingVertical: 22, paddingHorizontal: 40, flexDirection: "row", justifyContent: "space-between", alignItems: "center", borderBottomWidth: 3, borderBottomColor: RED },
  title: { color: "#fff", fontSize: 22, fontFamily: "Helvetica-Bold", letterSpacing: 3, textAlign: "right" },
  number: { color: "#d1d5db", fontSize: 10, textAlign: "right", marginTop: 4 },
  body: { paddingHorizontal: 40, paddingTop: 22 },
  row: { flexDirection: "row", justifyContent: "space-between" },
  label: { fontSize: 7.5, color: MUTED, textTransform: "uppercase", letterSpacing: 0.6, marginBottom: 4 },
  strong: { fontFamily: "Helvetica-Bold", fontSize: 10.5, marginBottom: 2 },
  line: { lineHeight: 1.45, color: "#374151" },
  metaBox: { borderWidth: 1, borderColor: BORDER, borderRadius: 4, padding: 10, width: 200 },
  metaRow: { flexDirection: "row", justifyContent: "space-between", marginBottom: 4 },
  status: { fontFamily: "Helvetica-Bold" },
  due: { backgroundColor: "#fef2f2", borderRadius: 4, padding: 8, marginTop: 6, flexDirection: "row", justifyContent: "space-between" },
  table: { marginTop: 22 },
  th: { flexDirection: "row", backgroundColor: "#f3f4f6", paddingVertical: 7, paddingHorizontal: 8, fontFamily: "Helvetica-Bold", fontSize: 8, color: "#374151", textTransform: "uppercase", letterSpacing: 0.4 },
  tr: { flexDirection: "row", paddingVertical: 8, paddingHorizontal: 8, borderBottomWidth: 0.75, borderBottomColor: BORDER },
  right: { textAlign: "right" },
  totals: { marginTop: 14, alignSelf: "flex-end", width: 240 },
  totalRow: { flexDirection: "row", justifyContent: "space-between", paddingVertical: 4 },
  grand: { flexDirection: "row", justifyContent: "space-between", paddingVertical: 8, paddingHorizontal: 8, marginTop: 4, backgroundColor: INK, color: "#fff", borderRadius: 3 },
  box: { marginTop: 22, borderWidth: 1, borderColor: BORDER, borderRadius: 4, padding: 10 },
  stamp: { position: "absolute", top: 260, left: 150, fontSize: 70, fontFamily: "Helvetica-Bold", opacity: 0.08, transform: "rotate(-25deg)" },
  footer: { position: "absolute", bottom: 22, left: 40, right: 40, flexDirection: "row", justifyContent: "space-between", fontSize: 7.5, color: MUTED, borderTopWidth: 0.5, borderTopColor: BORDER, paddingTop: 6 },
});

export type InvoicePdfData = {
  logo: { data: Buffer; format: "png" | "jpg" } | null;
  logoOnDark: boolean;
  from: { name: string; legalName: string | null; address: string | null; email: string | null; phone: string | null };
  invoiceNumber: string | null;
  status: InvoiceDisplayStatus;
  issueDate: Date;
  dueDate: Date;
  reference: string | null;
  client: { name: string; company: string | null; email: string | null; phone: string | null; address: string | null };
  currency: string;
  items: { description: string; quantity: string; unitPrice: string; lineTotal: string }[];
  subtotal: string;
  discount: string;
  taxRate: string;
  taxAmount: string;
  total: string;
  notes: string | null;
  paymentDetails: string | null;
  paidAt: Date | null;
  footerText: string | null;
};

const qty = (q: string) => String(Number(q));
const days = (a: Date, b: Date) => Math.round((b.getTime() - a.getTime()) / 86_400_000);

export function InvoiceDocument(d: InvoicePdfData) {
  const m = (v: string) => formatMoney(v, d.currency);
  const terms = days(d.issueDate, d.dueDate);
  const amountDue = d.status === "PAID" || d.status === "VOID" ? "0.00" : d.total;
  return (
    <Document title={d.invoiceNumber ?? "Draft invoice"} author={d.from.name}>
      <Page size="A4" style={s.page}>
        <View style={s.header}>
          {/* eslint-disable-next-line jsx-a11y/alt-text -- react-pdf Image has no alt */}
          {d.logo && d.logoOnDark ? <Image src={d.logo} style={{ height: 26, width: 136, objectFit: "contain" }} /> : <Text style={{ color: "#fff", fontSize: 13, fontFamily: "Helvetica-Bold" }}>{d.from.name}</Text>}
          <View>
            <Text style={s.title}>INVOICE</Text>
            <Text style={s.number}>{d.invoiceNumber ?? "DRAFT — not yet issued"}</Text>
          </View>
        </View>

        {(d.status === "PAID" || d.status === "VOID" || d.status === "DRAFT") && <Text style={[s.stamp, { color: d.status === "PAID" ? "#16a34a" : RED }]}>{INVOICE_STATUS_LABEL[d.status].toUpperCase()}</Text>}

        <View style={s.body}>
          <View style={s.row}>
            <View style={{ width: 230 }}>
              <Text style={s.label}>From</Text>
              <Text style={s.strong}>{d.from.legalName || d.from.name}</Text>
              {d.from.address && <Text style={s.line}>{d.from.address}</Text>}
              {d.from.email && <Text style={s.line}>{d.from.email}</Text>}
              {d.from.phone && <Text style={s.line}>{d.from.phone}</Text>}
            </View>
            <View style={s.metaBox}>
              <View style={s.metaRow}>
                <Text style={{ color: MUTED }}>Status</Text>
                <Text style={[s.status, { color: d.status === "PAID" ? "#16a34a" : d.status === "OVERDUE" || d.status === "VOID" ? RED : "#b45309" }]}>{INVOICE_STATUS_LABEL[d.status]}</Text>
              </View>
              <View style={s.metaRow}>
                <Text style={{ color: MUTED }}>Issue date</Text>
                <Text>{fmtDate(d.issueDate)}</Text>
              </View>
              <View style={s.metaRow}>
                <Text style={{ color: MUTED }}>Due date</Text>
                <Text>{fmtDate(d.dueDate)}</Text>
              </View>
              <View style={s.metaRow}>
                <Text style={{ color: MUTED }}>Terms</Text>
                <Text>{terms === 0 ? "Due on receipt" : `Net ${terms} days`}</Text>
              </View>
              {d.reference && (
                <View style={s.metaRow}>
                  <Text style={{ color: MUTED }}>Reference</Text>
                  <Text>{d.reference}</Text>
                </View>
              )}
              <View style={s.due}>
                <Text style={{ fontFamily: "Helvetica-Bold" }}>Amount due</Text>
                <Text style={{ fontFamily: "Helvetica-Bold", color: RED }}>{m(amountDue)}</Text>
              </View>
            </View>
          </View>

          <View style={{ marginTop: 18 }}>
            <Text style={s.label}>Billed to</Text>
            <Text style={s.strong}>{d.client.name}</Text>
            {d.client.company && <Text style={s.line}>{d.client.company}</Text>}
            {d.client.address && <Text style={s.line}>{d.client.address}</Text>}
            {(d.client.email || d.client.phone) && <Text style={s.line}>{[d.client.email, d.client.phone].filter(Boolean).join(" · ")}</Text>}
          </View>

          <View style={s.table}>
            <View style={s.th}>
              <Text style={{ width: "52%" }}>Description</Text>
              <Text style={[{ width: "12%" }, s.right]}>Qty</Text>
              <Text style={[{ width: "18%" }, s.right]}>Price</Text>
              <Text style={[{ width: "18%" }, s.right]}>Amount</Text>
            </View>
            {d.items.map((it, i) => (
              <View key={i} style={s.tr} wrap={false}>
                <Text style={{ width: "52%" }}>{it.description}</Text>
                <Text style={[{ width: "12%" }, s.right]}>{qty(it.quantity)}</Text>
                <Text style={[{ width: "18%" }, s.right]}>{m(it.unitPrice)}</Text>
                <Text style={[{ width: "18%" }, s.right]}>{m(it.lineTotal)}</Text>
              </View>
            ))}
          </View>

          <View style={s.totals} wrap={false}>
            <View style={s.totalRow}>
              <Text style={{ color: MUTED }}>Subtotal</Text>
              <Text>{m(d.subtotal)}</Text>
            </View>
            {Number(d.discount) > 0 && (
              <View style={s.totalRow}>
                <Text style={{ color: MUTED }}>Discount</Text>
                <Text>− {m(d.discount)}</Text>
              </View>
            )}
            {Number(d.taxRate) > 0 && (
              <View style={s.totalRow}>
                <Text style={{ color: MUTED }}>Tax ({Number(d.taxRate)}%)</Text>
                <Text>{m(d.taxAmount)}</Text>
              </View>
            )}
            <View style={s.grand}>
              <Text style={{ fontFamily: "Helvetica-Bold" }}>Total</Text>
              <Text style={{ fontFamily: "Helvetica-Bold" }}>{m(d.total)}</Text>
            </View>
            {d.status === "PAID" && d.paidAt && <Text style={{ marginTop: 6, textAlign: "right", color: "#16a34a" }}>Paid on {fmtDate(d.paidAt)}</Text>}
          </View>

          {d.paymentDetails && (
            <View style={s.box} wrap={false}>
              <Text style={s.label}>Payment details</Text>
              <Text style={s.line}>{d.paymentDetails}</Text>
              {d.invoiceNumber && <Text style={[s.line, { marginTop: 4 }]}>Payment reference: {d.invoiceNumber}</Text>}
            </View>
          )}
          {d.notes && (
            <View style={[s.box, { marginTop: 10 }]} wrap={false}>
              <Text style={s.label}>Notes</Text>
              <Text style={s.line}>{d.notes}</Text>
            </View>
          )}
          <Text style={{ marginTop: 22, textAlign: "center", color: MUTED }}>Thank you for your business.</Text>
        </View>

        <View style={s.footer} fixed>
          <Text>{d.footerText ?? d.from.legalName ?? d.from.name}</Text>
          <Text render={({ pageNumber, totalPages }) => `${d.invoiceNumber ?? "Draft"} · Page ${pageNumber} of ${totalPages}`} />
        </View>
      </Page>
    </Document>
  );
}
