import Link from "next/link";
import { FileQuestion, LogOut } from "lucide-react";
import type { Actor } from "@/server/auth/actor";
import { db } from "@/server/db";
import { logoutAction } from "@/app/actions/auth";
import { Card, LinkButton } from "@/components/ui";

/**
 * Shown instead of a bare 404 when a request link can't be opened, with the reason and the account
 * that is signed in — the common case is clicking an approver's email while signed in as someone else.
 * It never shows the request's contents.
 */
export async function RequestUnavailable({ actor, id }: { actor: Actor; id: string }) {
  const valid = /^[0-9a-f-]{36}$/i.test(id);
  const pr = valid ? await db.purchaseRequest.findUnique({ where: { id }, select: { status: true, requesterId: true, entityId: true, entity: { select: { name: true } } } }) : null;

  let title = "This purchase request doesn't exist";
  let detail = "The link may be incomplete or the request may have been deleted. Open it from Approvals or Purchase Requests instead.";
  if (pr) {
    if (pr.status === "DRAFT") {
      title = "This request is still a draft";
      detail = "Drafts are only visible to the person writing them until they are submitted.";
    } else if (!actor.entityIds.includes(pr.entityId)) {
      title = `You don't have access to ${pr.entity.name}`;
      detail = "Your account isn't a member of the entity this request belongs to. Ask a system administrator to add it under Administration → Users.";
    } else {
      title = "This request was sent to another person";
      detail = "Your account isn't the requestor or an approver of this request. If the email was meant for a colleague who uses this computer, sign out and sign in with their account.";
    }
  }
  console.warn("[IPRAMS] request link not viewable", { requestId: id, userId: actor.id, reason: title });

  return (
    <div className="mx-auto max-w-lg py-10">
      <Card className="p-8 text-center">
        <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-brand-50 text-brand-500 ring-1 ring-brand-200 ring-inset">
          <FileQuestion className="h-6 w-6" />
        </span>
        <h1 className="mt-4 text-lg font-semibold text-slate-900">{title}</h1>
        <p className="mt-2 text-sm text-slate-600">{detail}</p>
        <div className="mt-5 rounded-lg border border-slate-200 bg-canvas/40 px-4 py-3 text-sm">
          <p className="text-xs text-slate-500">You are signed in as</p>
          <p className="font-medium text-slate-900">{actor.name}</p>
          <p className="text-xs text-slate-500">{actor.email}</p>
        </div>
        <div className="mt-6 flex flex-wrap justify-center gap-2">
          <LinkButton href="/approvals" variant="secondary">
            My approvals
          </LinkButton>
          <form action={logoutAction}>
            <input type="hidden" name="next" value={`/requests/${id}`} />
            <button type="submit" className="inline-flex h-9 items-center gap-2 rounded-md bg-[#dc2626] px-4 text-sm font-medium text-white hover:bg-[#b91c1c]">
              <LogOut className="h-4 w-4" /> Sign in as someone else
            </button>
          </form>
        </div>
        <p className="mt-4 text-xs text-slate-500">
          Still stuck? Send this reference to your administrator: <span className="font-mono text-slate-700">{id.slice(0, 8)}</span> ·{" "}
          <Link href="/" className="text-brand-700 hover:underline">
            Dashboard
          </Link>
        </p>
      </Card>
    </div>
  );
}
