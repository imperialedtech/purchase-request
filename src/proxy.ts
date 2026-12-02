import { NextResponse, type NextRequest } from "next/server";

// Optimistic check only: redirects visitors without a session cookie to the login page.
// Real authentication and authorization happen server-side on every page, action and route.
const PUBLIC = ["/login", "/invite", "/setup"];

// Old production address → current one, so links in earlier emails keep working.
const LEGACY_HOSTS = ["purchase-request-imperial-ed-tech.vercel.app"];
const CANONICAL = "https://iet-pr.vercel.app";

export function proxy(req: NextRequest) {
  const { pathname, search } = req.nextUrl;
  const host = (req.headers.get("x-forwarded-host") ?? req.headers.get("host") ?? "").toLowerCase();
  if (LEGACY_HOSTS.includes(host)) return NextResponse.redirect(`${CANONICAL}${pathname}${search}`, 308);
  if (PUBLIC.some((p) => pathname === p || pathname.startsWith(`${p}/`))) return NextResponse.next();
  if (req.cookies.has("iprams_session")) return NextResponse.next();
  if (pathname.startsWith("/api/")) return NextResponse.json({ error: "Unauthenticated" }, { status: 401 });
  const url = req.nextUrl.clone();
  url.pathname = "/login";
  url.search = pathname === "/" ? "" : `?next=${encodeURIComponent(pathname + search)}`;
  return NextResponse.redirect(url);
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|brand/).*)"],
};
