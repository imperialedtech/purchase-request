"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { CheckCircle2, Loader2, MessageSquareWarning, XCircle, Ban, UserCog, Trash2, Undo2, Copy } from "lucide-react";
import { Alert, Button, Field, Select, Textarea, buttonClass } from "@/components/ui";
import { cancelAction, decideAction, deleteDraftAction, duplicateAction, reassignAction, recallAction } from "@/app/actions/requests";

type Decision = "APPROVED" | "REJECTED" | "CLARIFICATION_REQUESTED";

export function ApprovalPanel({ requestId, stageName, requireComment, quickApprove }: { requestId: string; stageName: string; requireComment: boolean; quickApprove?: boolean }) {
  const router = useRouter();
  const [comment, setComment] = useState("");
  const [decision, setDecision] = useState<Decision | null>(quickApprove ? "APPROVED" : null);
  const [result, setResult] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, start] = useTransition();
  const dialog = useRef<HTMLDialogElement>(null);

  // Arriving from the "Review & approve" email button: open the Approve confirmation straight away.
  // The approver still confirms here, signed in, so a link scanner opening the email can't approve.
  useEffect(() => {
    if (quickApprove && dialog.current && !dialog.current.open) dialog.current.showModal();
  }, [quickApprove]);

  const needsComment = decision === "REJECTED" || decision === "CLARIFICATION_REQUESTED" || (decision === "APPROVED" && requireComment);
  const labels: Record<Decision, string> = { APPROVED: "Approve", REJECTED: "Reject", CLARIFICATION_REQUESTED: "Request clarification" };

  function open(d: Decision) {
    setDecision(d);
    setResult(null);
    dialog.current?.showModal();
  }

  function confirm() {
    if (!decision) return;
    if (needsComment && comment.trim().length < 3) {
      setResult({ ok: false, text: decision === "REJECTED" ? "Enter the reason for rejection" : decision === "APPROVED" ? "A comment is required at this stage" : "Explain what clarification is needed" });
      return;
    }
    start(async () => {
      const r = await decideAction(requestId, decision, comment);
      if (r.ok) {
        dialog.current?.close();
        setResult({ ok: true, text: r.message ?? "Done" });
        setComment("");
        router.refresh();
      } else setResult({ ok: false, text: r.error });
    });
  }

  return (
    <div id="approve" className="scroll-mt-24 rounded-lg border border-brand-200 bg-brand-50/60 p-4">
      <p className="text-sm font-semibold text-slate-900">Your decision is required</p>
      <p className="mt-0.5 text-xs text-slate-600">You are the {stageName} approver for this request.</p>
      {result?.ok && <Alert tone="green" className="mt-3">{result.text}</Alert>}
      <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-3">
        <Button variant="success" onClick={() => open("APPROVED")}>
          <CheckCircle2 className="h-4 w-4" /> Approve
        </Button>
        <Button variant="secondary" onClick={() => open("CLARIFICATION_REQUESTED")}>
          <MessageSquareWarning className="h-4 w-4 text-amber-600" /> Clarify
        </Button>
        <Button variant="danger" onClick={() => open("REJECTED")}>
          <XCircle className="h-4 w-4" /> Reject
        </Button>
      </div>
      <dialog ref={dialog} className="m-auto w-[min(94vw,480px)] rounded-lg p-0 shadow-xl">
        <div className="space-y-3 p-5">
          <h3 className="font-semibold text-slate-900">{decision ? labels[decision] : ""} — {stageName}</h3>
          <p className="text-sm text-slate-600">
            {decision === "APPROVED" && "Your approval will be recorded with your name, role, date and time, and the request will move to the next stage."}
            {decision === "REJECTED" && "The request will be closed as rejected. The requestor will be notified with your reason."}
            {decision === "CLARIFICATION_REQUESTED" && "The request will be returned to the requestor to update and resubmit."}
          </p>
          {result && !result.ok && <Alert tone="red">{result.text}</Alert>}
          <Field label={needsComment ? (decision === "REJECTED" ? "Reason for rejection" : decision === "APPROVED" ? "Comment" : "Clarification needed") : "Comment (optional)"} required={needsComment}>
            <Textarea rows={4} value={comment} onChange={(e) => setComment(e.target.value)} maxLength={4000} autoFocus />
          </Field>
        </div>
        <div className="flex justify-end gap-2 border-t border-slate-100 bg-slate-50 px-5 py-3">
          <button type="button" className={buttonClass("secondary")} onClick={() => dialog.current?.close()}>
            Cancel
          </button>
          <Button variant={decision === "REJECTED" ? "danger" : decision === "APPROVED" ? "success" : "warning"} onClick={confirm} disabled={pending}>
            {pending && <Loader2 className="h-4 w-4 animate-spin" />} Confirm {decision ? labels[decision].toLowerCase() : ""}
          </Button>
        </div>
      </dialog>
    </div>
  );
}

export function CancelRequestButton({ requestId }: { requestId: string }) {
  const router = useRouter();
  const dialog = useRef<HTMLDialogElement>(null);
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  return (
    <>
      <Button variant="secondary" onClick={() => dialog.current?.showModal()}>
        <Ban className="h-4 w-4" /> Cancel request
      </Button>
      <dialog ref={dialog} className="m-auto w-[min(94vw,440px)] rounded-lg p-0 shadow-xl">
        <div className="space-y-3 p-5">
          <h3 className="font-semibold text-slate-900">Cancel this purchase request?</h3>
          <p className="text-sm text-slate-600">Cancelled requests stay in the history and reports but can no longer be approved.</p>
          {error && <Alert tone="red">{error}</Alert>}
          <Field label="Reason" required>
            <Textarea rows={3} value={reason} onChange={(e) => setReason(e.target.value)} maxLength={1000} />
          </Field>
        </div>
        <div className="flex justify-end gap-2 border-t border-slate-100 bg-slate-50 px-5 py-3">
          <button type="button" className={buttonClass("secondary")} onClick={() => dialog.current?.close()}>
            Keep request
          </button>
          <Button
            variant="danger"
            disabled={pending}
            onClick={() =>
              start(async () => {
                const r = await cancelAction(requestId, reason);
                if (r.ok) {
                  dialog.current?.close();
                  router.refresh();
                } else setError(r.error);
              })
            }
          >
            {pending && <Loader2 className="h-4 w-4 animate-spin" />} Cancel request
          </Button>
        </div>
      </dialog>
    </>
  );
}

export function ReassignForm({ requestId, stages, approvers }: { requestId: string; stages: { id: string; name: string }[]; approvers: { id: string; name: string }[] }) {
  const router = useRouter();
  const [stageId, setStageId] = useState(stages[0]?.id ?? "");
  const [userId, setUserId] = useState("");
  const [reason, setReason] = useState("");
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, start] = useTransition();
  if (!stages.length) return null;
  return (
    <form
      className="space-y-3"
      onSubmit={(e) => {
        e.preventDefault();
        start(async () => {
          const r = await reassignAction(requestId, stageId, userId, reason);
          setMsg(r.ok ? { ok: true, text: r.message ?? "Reassigned" } : { ok: false, text: r.error });
          if (r.ok) {
            setReason("");
            router.refresh();
          }
        });
      }}
    >
      {msg && <Alert tone={msg.ok ? "green" : "red"}>{msg.text}</Alert>}
      <Field label="Stage">
        <Select value={stageId} onChange={(e) => setStageId(e.target.value)}>
          {stages.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name}
            </option>
          ))}
        </Select>
      </Field>
      <Field label="New approver">
        <Select value={userId} onChange={(e) => setUserId(e.target.value)} required>
          <option value="">Select approver…</option>
          {approvers.map((a) => (
            <option key={a.id} value={a.id}>
              {a.name}
            </option>
          ))}
        </Select>
      </Field>
      <Field label="Reason">
        <Textarea rows={2} value={reason} onChange={(e) => setReason(e.target.value)} required maxLength={500} />
      </Field>
      <Button type="submit" variant="secondary" size="sm" disabled={pending || !userId || !reason.trim()}>
        <UserCog className="h-3.5 w-3.5" /> Reassign approver
      </Button>
    </form>
  );
}

export function DeleteDraftButton({ requestId }: { requestId: string }) {
  const router = useRouter();
  const dialog = useRef<HTMLDialogElement>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  return (
    <>
      <Button variant="secondary" onClick={() => dialog.current?.showModal()}>
        <Trash2 className="h-4 w-4 text-red-600" /> Delete draft
      </Button>
      <dialog ref={dialog} className="m-auto w-[min(94vw,440px)] rounded-lg p-0 shadow-xl">
        <div className="space-y-3 p-5">
          <h3 className="font-semibold text-slate-900">Delete this draft?</h3>
          <p className="text-sm text-slate-600">The draft and its attachments will be removed permanently. It has no PR number yet, so nothing has been sent for approval. This can&apos;t be undone.</p>
          {error && <Alert tone="red">{error}</Alert>}
        </div>
        <div className="flex justify-end gap-2 border-t border-slate-100 bg-slate-50 px-5 py-3">
          <button type="button" className={buttonClass("secondary")} onClick={() => dialog.current?.close()}>
            Keep draft
          </button>
          <Button
            variant="danger"
            disabled={pending}
            onClick={() =>
              start(async () => {
                const r = await deleteDraftAction(requestId);
                if (r.ok) {
                  dialog.current?.close();
                  router.push("/my-requests?deleted=1");
                } else setError(r.error);
              })
            }
          >
            {pending && <Loader2 className="h-4 w-4 animate-spin" />} Delete draft
          </Button>
        </div>
      </dialog>
    </>
  );
}

export function RecallButton({ requestId, prNumber }: { requestId: string; prNumber: string | null }) {
  const router = useRouter();
  const dialog = useRef<HTMLDialogElement>(null);
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  return (
    <>
      <Button variant="secondary" onClick={() => dialog.current?.showModal()}>
        <Undo2 className="h-4 w-4" /> Recall to edit
      </Button>
      <dialog ref={dialog} className="m-auto w-[min(94vw,480px)] rounded-lg p-0 shadow-xl">
        <div className="space-y-3 p-5">
          <h3 className="font-semibold text-slate-900">Recall {prNumber} to correct it?</h3>
          <ul className="list-disc space-y-1 pl-5 text-sm text-slate-600">
            <li>The request comes back to you to edit. Approvers can&apos;t act on it meanwhile.</li>
            <li>When you resubmit, approval <b className="text-slate-800">restarts at Level 1</b> so every approver sees the corrected version.</li>
            <li>Approvals already given and the earlier version stay in the history.</li>
          </ul>
          {error && <Alert tone="red">{error}</Alert>}
          <Field label="What do you need to correct?" required>
            <Textarea rows={3} value={reason} onChange={(e) => setReason(e.target.value)} maxLength={1000} placeholder="e.g. Wrong quantity on item 2" />
          </Field>
        </div>
        <div className="flex justify-end gap-2 border-t border-slate-100 bg-slate-50 px-5 py-3">
          <button type="button" className={buttonClass("secondary")} onClick={() => dialog.current?.close()}>
            Keep it in approval
          </button>
          <Button
            disabled={pending || reason.trim().length < 3}
            onClick={() =>
              start(async () => {
                const r = await recallAction(requestId, reason);
                if (r.ok) {
                  dialog.current?.close();
                  router.push(`/requests/${requestId}/edit`);
                } else setError(r.error);
              })
            }
          >
            {pending && <Loader2 className="h-4 w-4 animate-spin" />} Recall and edit
          </Button>
        </div>
      </dialog>
    </>
  );
}

/** Makes a new draft from this request and opens it for editing. */
export function DuplicateButton({ requestId, compact }: { requestId: string; compact?: boolean }) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const run = () =>
    start(async () => {
      setError(null);
      const r = await duplicateAction(requestId);
      if (r.ok) router.push(`/requests/${r.data!.id}/edit?copied=1${r.data!.note ? `&note=${encodeURIComponent(r.data!.note)}` : ""}`);
      else setError(r.error);
    });
  if (compact)
    return (
      <button type="button" onClick={run} disabled={pending} title={error ?? "Duplicate as a new draft"} aria-label="Duplicate as a new draft" className="rounded-md p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900 disabled:opacity-50">
        {pending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Copy className={error ? "h-4 w-4 text-red-600" : "h-4 w-4"} />}
      </button>
    );
  return (
    <span className="inline-flex flex-col">
      <Button variant="secondary" onClick={run} disabled={pending} title="Create a new draft with the same details">
        {pending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Copy className="h-4 w-4" />} Duplicate
      </Button>
      {error && <span className="mt-1 text-xs text-red-600">{error}</span>}
    </span>
  );
}
