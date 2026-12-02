"use client";

import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Loader2, UserCog } from "lucide-react";
import { Alert, Button, Field, Select, Textarea, buttonClass } from "@/components/ui";
import { reassignAction } from "@/app/actions/requests";

type Approver = { id: string; name: string; jobTitle: string | null };

/** Admin control: send the current stage of a pending request to a specific approver. */
export function AssignApproverButton({ requestId, prNumber, stageId, stageName, current, approvers }: { requestId: string; prNumber: string; stageId: string; stageName: string; current: string; approvers: Approver[] }) {
  const router = useRouter();
  const dialog = useRef<HTMLDialogElement>(null);
  const [userId, setUserId] = useState("");
  const [reason, setReason] = useState("");
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, start] = useTransition();

  return (
    <>
      <Button
        size="sm"
        variant="secondary"
        onClick={() => {
          setMsg(null);
          dialog.current?.showModal();
        }}
      >
        <UserCog className="h-3.5 w-3.5" /> Assign approver
      </Button>
      <dialog ref={dialog} className="m-auto w-[min(94vw,480px)] rounded-lg p-0 text-left shadow-xl">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            start(async () => {
              const r = await reassignAction(requestId, stageId, userId, reason);
              if (r.ok) {
                dialog.current?.close();
                setUserId("");
                setReason("");
                router.refresh();
              } else setMsg({ ok: false, text: r.error });
            });
          }}
        >
          <div className="space-y-4 p-5">
            <div>
              <h3 className="font-semibold text-slate-900">Assign approver · {prNumber}</h3>
              <p className="mt-1 text-sm text-slate-600">
                Stage: <span className="font-medium text-slate-800">{stageName}</span> · currently <span className="font-medium text-slate-800">{current}</span>
              </p>
            </div>
            {approvers.length === 0 ? (
              <Alert tone="amber">No other active users in this entity hold an approver role. Give someone an approver role under Administration → Users first.</Alert>
            ) : (
              <Field label="Send to" required>
                <Select value={userId} onChange={(e) => setUserId(e.target.value)} required>
                  <option value="">Choose an approver…</option>
                  {approvers.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.name}
                      {a.jobTitle ? ` — ${a.jobTitle}` : ""}
                    </option>
                  ))}
                </Select>
              </Field>
            )}
            <Field label="Reason" required hint="Recorded in the audit log and shown to the requestor.">
              <Textarea rows={3} value={reason} onChange={(e) => setReason(e.target.value)} maxLength={500} placeholder="e.g. Finance Manager on leave this week" required />
            </Field>
            <p className="text-xs text-slate-500">The new approver gets an email with a Review &amp; approve button. Approvals already given are not affected.</p>
            {msg && !msg.ok && <Alert tone="red">{msg.text}</Alert>}
          </div>
          <div className="flex justify-end gap-2 border-t border-slate-100 bg-slate-50 px-5 py-3">
            <button type="button" className={buttonClass("secondary")} onClick={() => dialog.current?.close()}>
              Cancel
            </button>
            <Button type="submit" disabled={pending || !userId || reason.trim().length < 3}>
              {pending && <Loader2 className="h-4 w-4 animate-spin" />} Assign
            </Button>
          </div>
        </form>
      </dialog>
    </>
  );
}
