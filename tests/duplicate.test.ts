import { describe, expect, it } from "vitest";
import { db, decide, draft, item, submitted, world } from "./helpers";
import { duplicateRequestTx } from "@/server/services/workflow";
import { visibleRequestsWhere } from "@/server/services/visibility";
import type { Actor } from "@/server/auth/actor";

const dup = (actor: Actor, id: string) => db.$transaction((tx) => duplicateRequestTx(tx, actor, id, visibleRequestsWhere(actor)));

describe("duplicate a purchase request", () => {
  it("copies a draft into a new draft with the same items", async () => {
    const w = await world();
    const d = await draft(w.actors.employee, { title: "Office chairs", items: [item("Chair", "4", "35000.00"), item("Mat", "2", "8000.50")], paymentDetails: "Vendor acct 0123" });
    const r = await dup(w.actors.employee, d.id);
    const copy = await db.purchaseRequest.findUniqueOrThrow({ where: { id: r.id }, include: { items: { orderBy: { lineNo: "asc" } } } });
    expect(copy.id).not.toBe(d.id);
    expect(copy.status).toBe("DRAFT");
    expect(copy.prNumber).toBeNull();
    expect(copy.title).toBe("Office chairs (copy)");
    expect(copy.categoryId).toBe(w.category.id);
    expect(copy.paymentDetails).toBe("Vendor acct 0123");
    expect(copy.items.map((i) => [i.description, i.quantity.toString(), i.unitPrice.toFixed(2)])).toEqual([
      ["Chair", "4", "35000.00"],
      ["Mat", "2", "8000.50"],
    ]);
    // copying a copy does not stack "(copy) (copy)"
    const again = await dup(w.actors.employee, copy.id);
    expect((await db.purchaseRequest.findUniqueOrThrow({ where: { id: again.id } })).title).toBe("Office chairs (copy)");
  });

  it("copies an approved request without its number, approvals or discussion", async () => {
    const w = await world();
    const id = await submitted();
    await decide(w.actors.l1, id, "APPROVED");
    await decide(w.actors.finance, id, "APPROVED");
    await decide(w.actors.cos, id, "APPROVED");
    const r = await dup(w.actors.employee, id);
    const copy = await db.purchaseRequest.findUniqueOrThrow({ where: { id: r.id }, include: { approvals: true, stages: true, comments_: true, attachments: true } });
    expect([copy.status, copy.prNumber, copy.approvals.length, copy.stages.length, copy.comments_.length, copy.attachments.length]).toEqual(["DRAFT", null, 0, 0, 0, 0]);
    expect(copy.requesterId).toBe(w.ids.employee);
    expect(await db.auditLog.count({ where: { requestId: copy.id, action: "PR_DUPLICATED" } })).toBe(1);
  });

  it("makes the copy the duplicator's own draft and does not copy someone else's payment details", async () => {
    const w = await world();
    const id = await submitted(w.actors.employee, { paymentDetails: "Secret vendor account" });
    const r = await dup(w.actors.l1, id); // approver who can see it and may raise requests
    const copy = await db.purchaseRequest.findUniqueOrThrow({ where: { id: r.id } });
    expect(copy.requesterId).toBe(w.ids.l1);
    expect(copy.paymentDetails).toBeNull();
  });

  it("refuses people who cannot see the request or cannot raise requests", async () => {
    const w = await world();
    const d = await draft(w.actors.employee);
    await expect(dup(w.actors.employee2, d.id)).rejects.toThrow(); // other people's drafts are private
    const id = await submitted();
    await expect(dup(w.actors.viewer, id)).rejects.toThrow(/cannot create/); // can see it, but no pr.create
  });

  it("leaves the category empty if it has been switched off", async () => {
    const w = await world();
    const cat = await db.category.create({ data: { entityId: w.ietId, name: `Temp ${Date.now()}`, level1ApproverId: w.ids.l1 } });
    const d = await draft(w.actors.employee, { categoryId: cat.id });
    await db.category.update({ where: { id: cat.id }, data: { isActive: false } });
    const r = await dup(w.actors.employee, d.id);
    expect(r.categoryDropped).toBe(true);
    expect((await db.purchaseRequest.findUniqueOrThrow({ where: { id: r.id } })).categoryId).toBeNull();
  });
});
