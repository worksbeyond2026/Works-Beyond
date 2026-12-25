import { NextResponse, type NextRequest } from "next/server";

/**
 * 1. A fresh nonce and strict Content-Security-Policy for every request.
 * 2. Optimistic redirects when there is no session cookie at all. This is only a convenience:
 *    every page and action still verifies the session and role on the server.
 */
const SESSION_COOKIES = ["wbp.session_token", "__Secure-wbp.session_token"];

export function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const hasSession = SESSION_COOKIES.some((c) => request.cookies.has(c));

  if (!hasSession && pathname.startsWith("/admin") && !pathname.startsWith("/admin/sign-in") && !pathname.startsWith("/admin/reset-password") && !pathname.startsWith("/admin/forgot-password")) {
    return NextResponse.redirect(new URL("/admin/sign-in", request.url));
  }
  if (!hasSession && pathname.startsWith("/portal")) {
    return NextResponse.redirect(new URL("/sign-in", request.url));
  }

  const nonce = Buffer.from(crypto.randomUUID()).toString("base64");
  const isDev = process.env.NODE_ENV === "development";
  const csp = [
    "default-src 'self'",
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${isDev ? " 'unsafe-eval'" : ""}`,
    `style-src 'self' 'nonce-${nonce}'`,
    "img-src 'self' blob: data:",
    "font-src 'self'",
    "connect-src 'self'",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
    ...(isDev ? [] : ["upgrade-insecure-requests"]),
  ].join("; ");

  const requestHeaders = new Headers(request.headers);
  requestHeaders.set("x-nonce", nonce);
  requestHeaders.set("x-request-id", crypto.randomUUID());
  requestHeaders.set("Content-Security-Policy", csp);
  const response = NextResponse.next({ request: { headers: requestHeaders } });
  response.headers.set("Content-Security-Policy", csp);
  return response;
}

export const config = {
  matcher: [{ source: "/((?!api|_next/static|_next/image|favicon.ico).*)", missing: [{ type: "header", key: "next-router-prefetch" }] }],
};
