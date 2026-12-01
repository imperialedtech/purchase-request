import { NextResponse } from "next/server";
import { db } from "@/server/db";
import { getActor } from "@/server/auth/session";
import { setOwnAvatar } from "@/server/services/admin";
import { detectType } from "@/server/services/attachments";
import { deleteObject, getObject, putObject } from "@/server/storage";
import { errorResponse, sameOrigin } from "@/server/http";
import { forbidden, invalid, notFound } from "@/server/errors";

export const runtime = "nodejs";
const MAX_BYTES = 2 * 1024 * 1024;

const contentType = (b: Buffer) => (b[0] === 0x89 ? "image/png" : b[0] === 0xff ? "image/jpeg" : "image/webp");

/** Profile photo. Any signed-in colleague can see it (it appears next to names in chat and menus). */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const actor = await getActor();
  if (!actor) return NextResponse.json({ error: "Unauthenticated" }, { status: 401 });
  try {
    const { id } = await params;
    const u = await db.user.findUnique({ where: { id }, select: { avatarKey: true } });
    if (!u?.avatarKey) throw notFound();
    const data = await getObject(u.avatarKey);
    // the URL carries a version (?v=…) that changes with each upload, so it can be cached
    return new NextResponse(new Uint8Array(data), {
      headers: { "Content-Type": contentType(data), "X-Content-Type-Options": "nosniff", "Cache-Control": "private, max-age=86400" },
    });
  } catch (e) {
    return errorResponse(e);
  }
}

/** Upload your own photo (PNG, JPG or WebP, max 2 MB). */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const actor = await getActor();
  if (!actor) return NextResponse.json({ error: "Unauthenticated" }, { status: 401 });
  if (!sameOrigin(req)) return NextResponse.json({ error: "Invalid origin" }, { status: 403 });
  try {
    const { id } = await params;
    if (id !== actor.id) throw forbidden("You can only change your own photo");
    const file = (await req.formData()).get("file");
    if (!(file instanceof File)) throw invalid("No file provided");
    if (file.size > MAX_BYTES) throw invalid("The photo must be under 2 MB");
    const bytes = Buffer.from(await file.arrayBuffer());
    const type = detectType(file.name, bytes);
    if (type !== "image/png" && type !== "image/jpeg" && type !== "image/webp") throw invalid("Use a PNG, JPG or WebP image");
    const key = await putObject("avatars", bytes);
    const previous = await db.$transaction((tx) => setOwnAvatar(tx, actor, key));
    if (previous) await deleteObject(previous).catch(() => undefined);
    return NextResponse.json({ ok: true, url: `/api/users/${actor.id}/avatar?v=${key.slice(-8)}` });
  } catch (e) {
    return errorResponse(e);
  }
}

export async function DELETE(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const actor = await getActor();
  if (!actor) return NextResponse.json({ error: "Unauthenticated" }, { status: 401 });
  if (!sameOrigin(req)) return NextResponse.json({ error: "Invalid origin" }, { status: 403 });
  try {
    const { id } = await params;
    if (id !== actor.id) throw forbidden("You can only change your own photo");
    const previous = await db.$transaction((tx) => setOwnAvatar(tx, actor, null));
    if (previous) await deleteObject(previous).catch(() => undefined);
    return NextResponse.json({ ok: true });
  } catch (e) {
    return errorResponse(e);
  }
}
