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
  // Razorpay Checkout runs in its own frames, and only on a client's invoice page.
  const pay = pathname.startsWith("/portal/invoices/") ? razorpayOrigins() : null;
  const csp = [
    "default-src 'self'",
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${isDev ? " 'unsafe-eval'" : ""}`,
    `style-src 'self' 'nonce-${nonce}'`,
    `img-src 'self' blob: data:${pay ? ` ${pay.img}` : ""}`,
    "font-src 'self'",
    `connect-src 'self'${pay ? ` ${pay.connect}` : ""}`,
    ...(pay ? [`frame-src ${pay.frame}`] : []),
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

/** Razorpay's hosts, or the local test mock when one is configured for a test key on localhost. */
function razorpayOrigins() {
  const mock = process.env.RAZORPAY_CHECKOUT_URL;
  if (mock && /^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?\//.test(mock) && process.env.RAZORPAY_KEY_ID?.startsWith("rzp_test_")) {
    const o = new URL(mock).origin;
    return { frame: o, connect: o, img: o };
  }
  return {
    frame: "https://api.razorpay.com https://checkout.razorpay.com",
    connect: "https://api.razorpay.com https://checkout.razorpay.com https://lumberjack.razorpay.com",
    img: "https://cdn.razorpay.com",
  };
}

export const config = {
  matcher: [{ source: "/((?!api|_next/static|_next/image|favicon.ico).*)", missing: [{ type: "header", key: "next-router-prefetch" }] }],
};
