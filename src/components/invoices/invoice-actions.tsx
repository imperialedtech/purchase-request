"use client";

import { useRef, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Ban, CheckCircle2, Download, Loader2, Mail, Pencil, Printer, Send, Trash2 } from "lucide-react";
import { Alert, Button, Field, Input, Textarea, buttonClass } from "@/components/ui";
import { deleteInvoiceDraftAction, issueInvoiceAction, markInvoicePaidAction, sendInvoiceAction, voidInvoiceAction } from "@/app/actions/invoices";

type Kind = "send" | "paid" | "void" | "delete" | null;

export function InvoiceActions({ id, status, canManage, clientEmail, today, emailEnabled, invoiceNumber }: { id: string; status: string; canManage: boolean; clientEmail: string | null; today: string; emailEnabled: boolean; invoiceNumber: string | null }) {
  const router = useRouter();
  const dialog = useRef<HTMLDialogElement>(null);
  const [kind, setKind] = useState<Kind>(null);
  const [to, setTo] = useState(clientEmail ?? "");
  const [message, setMessage] = useState("");
  const [paidOn, setPaidOn] = useState(today);
  const [ref, setRef] = useState("");
  const [reason, setReason] = useState("");
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, start] = useTransition();

  const open = (k: Kind) => {
    setKind(k);
    setMsg(null);
    dialog.current?.showModal();
  };
  const run = (fn: () => Promise<{ ok: boolean; error?: string; message?: string }>, after?: () => void) =>
    start(async () => {
      const r = await fn();
      if (r.ok) {
        dialog.current?.close();
        setMsg({ ok: true, text: r.message ?? "Done" });
        after?.();
        router.refresh();
      } else setMsg({ ok: false, text: r.error ?? "Something went wrong" });
    });

  const pdf = `/api/invoices/${id}/pdf`;
  const isOpen = status === "ISSUED" || status === "OVERDUE";

  return (
    <>
      <div className="no-print flex flex-wrap gap-2">
        {canManage && status === "DRAFT" && (
          <>
            <Button onClick={() => run(() => issueInvoiceAction(id))} disabled={pending}>
              {pending && kind === null ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />} Issue invoice
            </Button>
            <Link href={`/invoices/${id}/edit`} className={buttonClass("secondary")}>
              <Pencil className="h-4 w-4" /> Edit
            </Link>
            <Button variant="ghost" onClick={() => open("delete")}>
              <Trash2 className="h-4 w-4" /> Delete draft
            </Button>
          </>
        )}
        {canManage && status !== "DRAFT" && status !== "VOID" && (
          <Button onClick={() => open("send")} disabled={!emailEnabled} title={emailEnabled ? undefined : "Email is not configured"}>
            <Mail className="h-4 w-4" /> Send to client
          </Button>
        )}
        {canManage && isOpen && (
          <Button variant="success" onClick={() => open("paid")}>
            <CheckCircle2 className="h-4 w-4" /> Mark as paid
          </Button>
        )}
        <a href={`${pdf}?download=1`} className={buttonClass("secondary")}>
          <Download className="h-4 w-4" /> Download PDF
        </a>
        <a href={pdf} target="_blank" rel="noopener" className={buttonClass("secondary")}>
          <Printer className="h-4 w-4" /> Print
        </a>
        {canManage && isOpen && (
          <Button variant="ghost" onClick={() => open("void")}>
            <Ban className="h-4 w-4" /> Void
          </Button>
        )}
      </div>
      {msg?.ok && <Alert tone="green" className="no-print mt-3">{msg.text}</Alert>}
      {msg && !msg.ok && !kind && <Alert tone="red" className="no-print mt-3">{msg.text}</Alert>}

      <dialog ref={dialog} onClose={() => setKind(null)} className="m-auto w-[min(94vw,480px)] rounded-lg p-0 shadow-xl">
        <form
          className="space-y-4 p-5"
          onSubmit={(e) => {
            e.preventDefault();
            if (kind === "send") run(() => sendInvoiceAction(id, to, message));
            if (kind === "paid") run(() => markInvoicePaidAction(id, paidOn, ref));
            if (kind === "void") run(() => voidInvoiceAction(id, reason));
            if (kind === "delete") run(() => deleteInvoiceDraftAction(id), () => router.push("/invoices"));
          }}
        >
          <h3 className="font-semibold text-slate-900">
            {kind === "send" && `Email ${invoiceNumber} to the client`}
            {kind === "paid" && `Record payment for ${invoiceNumber}`}
            {kind === "void" && `Void ${invoiceNumber}`}
            {kind === "delete" && "Delete this draft?"}
          </h3>
          {kind === "send" && (
            <>
              <Field label="Send to" required>
                <Input type="email" value={to} onChange={(e) => setTo(e.target.value)} required autoFocus />
              </Field>
              <Field label="Message (optional)" hint="Leave blank for a standard message. The invoice PDF is attached.">
                <Textarea rows={4} value={message} onChange={(e) => setMessage(e.target.value)} maxLength={2000} />
              </Field>
            </>
          )}
          {kind === "paid" && (
            <>
              <Field label="Date paid" required>
                <Input type="date" value={paidOn} max={today} onChange={(e) => setPaidOn(e.target.value)} required />
              </Field>
              <Field label="Payment reference (optional)" hint="e.g. bank transfer reference">
                <Input value={ref} onChange={(e) => setRef(e.target.value)} maxLength={120} />
              </Field>
            </>
          )}
          {kind === "void" && (
            <>
              <p className="text-sm text-slate-600">The invoice keeps its number but is marked void and no longer counts as outstanding. This can&apos;t be undone.</p>
              <Field label="Reason" required>
                <Textarea rows={3} value={reason} onChange={(e) => setReason(e.target.value)} maxLength={500} required autoFocus />
              </Field>
            </>
          )}
          {kind === "delete" && <p className="text-sm text-slate-600">The draft has no invoice number yet, so it will be removed completely.</p>}
          {msg && !msg.ok && <Alert tone="red">{msg.text}</Alert>}
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => dialog.current?.close()}>
              Cancel
            </Button>
            <Button type="submit" variant={kind === "void" || kind === "delete" ? "danger" : kind === "paid" ? "success" : "primary"} disabled={pending}>
              {pending && <Loader2 className="h-4 w-4 animate-spin" />}
              {kind === "send" ? "Send email" : kind === "paid" ? "Record payment" : kind === "void" ? "Void invoice" : "Delete draft"}
            </Button>
          </div>
        </form>
      </dialog>
    </>
  );
}
