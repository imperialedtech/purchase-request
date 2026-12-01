import { NextResponse } from "next/server";
import { db } from "@/server/db";
import { getActor } from "@/server/auth/session";
import { getInvoice } from "@/server/services/invoices";
import { renderInvoicePdf, invoiceFileName } from "@/server/pdf/render-invoice";
import { contentDisposition, errorResponse } from "@/server/http";

export const runtime = "nodejs";

/** Invoice PDF. `?download=1` saves it; otherwise it opens in the browser (used for printing). */
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const actor = await getActor();
  if (!actor) return NextResponse.json({ error: "Unauthenticated" }, { status: 401 });
  try {
    const { id } = await params;
    const inv = await getInvoice(db, actor, id);
    const buf = await renderInvoicePdf(inv);
    const download = new URL(req.url).searchParams.get("download") === "1";
    return new NextResponse(new Uint8Array(buf), {
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": contentDisposition(download ? "attachment" : "inline", invoiceFileName(inv)),
        "Cache-Control": "private, no-store",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (e) {
    return errorResponse(e);
  }
}
