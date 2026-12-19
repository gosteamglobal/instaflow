import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";

// Everything is password-protected except what Meta must reach without a login:
// the webhook, the health check, and the public privacy policy.
const PUBLIC_PATHS = ["/api/webhooks/instagram", "/api/health", "/privacy"];

function isPublic(pathname: string) {
  return PUBLIC_PATHS.some((p) => pathname === p || pathname.startsWith(p + "/"));
}

function safeEqual(a: string, b: string) {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

function challenge() {
  return new NextResponse("Login required", {
    status: 401,
    headers: { "WWW-Authenticate": 'Basic realm="InstaFlow", charset="UTF-8"' },
  });
}

export function proxy(request: NextRequest) {
  if (isPublic(request.nextUrl.pathname)) return NextResponse.next();

  const password = process.env.ADMIN_PASSWORD;
  // Fail closed: no password configured means nobody gets in.
  if (!password) return new NextResponse("ADMIN_PASSWORD is not set", { status: 503 });

  const header = request.headers.get("authorization") ?? "";
  if (!header.startsWith("Basic ")) return challenge();

  let decoded = "";
  try {
    decoded = atob(header.slice(6));
  } catch {
    return challenge();
  }
  const given = decoded.slice(decoded.indexOf(":") + 1);
  return safeEqual(given, password) ? NextResponse.next() : challenge();
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"],
};
