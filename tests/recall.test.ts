import { describe, expect, it } from "vitest";
import { db, decide, draft, submit, submitted, world } from "./helpers";
import { cancelTx, deleteDraftTx, recallTx, wasRecalled } from "@/server/services/workflow";
import { getRequestForActor } from "@/server/services/requests";

describe("delete draft", () => {
  it("lets the author delete their own draft, keeps an audit entry", async () => {
    const w = await world();
    const d = await draft(w.actors.employee);
    expect((await getRequestForActor(db, w.actors.employee, d.id)).caps.canDeleteDraft).toBe(true);
    await expect(db.$transaction((tx) => deleteDraftTx(tx, w.actors.employee2, d.id))).rejects.toThrow();
    await expect(db.$transaction((tx) => deleteDraftTx(tx, w.actors.admin, d.id))).rejects.toThrow();
    await db.$transaction((tx) => deleteDraftTx(tx, w.actors.employee, d.id));
    expect(await db.purchaseRequest.findUnique({ where: { id: d.id } })).toBeNull();
    expect(await db.auditLog.count({ where: { requestId: d.id, action: "PR_DRAFT_DELETED" } })).toBe(1);
  });

  it("never deletes a submitted request (cancel keeps the record instead)", async () => {
    const w = await world();
    const id = await submitted();
    const caps = (await getRequestForActor(db, w.actors.employee, id)).caps;
    expect(caps.canDeleteDraft).toBe(false);
    expect(caps.canCancel).toBe(true);
    await expect(db.$transaction((tx) => deleteDraftTx(tx, w.actors.employee, id))).rejects.toThrow(/Only drafts/);
    await db.$transaction((tx) => cancelTx(tx, w.actors.employee, id, "Raised by mistake"));
    expect((await db.purchaseRequest.findUniqueOrThrow({ where: { id } })).status).toBe("CANCELLED");
  });
});

describe("recall to edit", () => {
  it("returns a pending request to the requestor and restarts approval at Level 1 on resubmit", async () => {
    const w = await world();
    const id = await submitted();
    await decide(w.actors.l1, id, "APPROVED");
    expect((await db.purchaseRequest.findUniqueOrThrow({ where: { id } })).status).toBe("PENDING_FINANCE");

    await expect(db.$transaction((tx) => recallTx(tx, w.actors.finance, id, "Not mine"))).rejects.toThrow();
    await expect(db.$transaction((tx) => recallTx(tx, w.actors.employee, id, ""))).rejects.toThrow();
    await db.$transaction((tx) => recallTx(tx, w.actors.employee, id, "Wrong quantity on item 1"));

    const pr = await db.purchaseRequest.findUniqueOrThrow({ where: { id }, include: { stages: true } });
    expect(pr.status).toBe("RETURNED");
    expect(wasRecalled(pr)).toBe(true);
    expect(pr.stages.some((s) => s.state === "ACTIVE")).toBe(false);
    const view = await getRequestForActor(db, w.actors.finance, id);
    expect(view.caps.canAct).toBe(false);
    expect(await db.notification.count({ where: { requestId: id, userId: w.ids.finance, type: "PR_RECALLED" } })).toBe(1);
    expect(await db.purchaseRequestComment.count({ where: { requestId: id, kind: "RECALLED" } })).toBe(1);

    await submit(w.actors.employee, id);
    const after = await db.purchaseRequest.findUniqueOrThrow({ where: { id }, include: { stages: true, approvals: true, revisions: true } });
    expect(after.status).toBe("PENDING_LEVEL1");
    expect(after.revision).toBe(2);
    expect(after.revisions.length).toBe(2); // both versions kept
    expect(after.approvals.length).toBe(1); // the earlier Level 1 approval stays in history
    expect((await getRequestForActor(db, w.actors.l1, id)).caps.canAct).toBe(true);
  });

  it("cannot recall an approved request", async () => {
    const w = await world();
    const id = await submitted();
    await decide(w.actors.l1, id, "APPROVED");
    await decide(w.actors.finance, id, "APPROVED");
    await decide(w.actors.cos, id, "APPROVED");
    expect((await getRequestForActor(db, w.actors.employee, id)).caps.canRecall).toBe(false);
    await expect(db.$transaction((tx) => recallTx(tx, w.actors.employee, id, "Change amount"))).rejects.toThrow(/locked/);
  });
});
