import { NextResponse, type NextRequest } from "next/server";
import { CLIENT_IP, directIp } from "./client-ip";

/**
 * The client portal's front door, called from src/proxy.ts for portal addresses only:
 * 1. A fresh nonce and strict Content-Security-Policy for every page request.
 * 2. Optimistic redirects when there is no session cookie at all. This is only a convenience:
 *    every page and action still verifies the session and role on the server.
 * 3. The visitor's IP, settled once for every request including the API (see client-ip.ts).
 */
const SESSION_COOKIES = ["wbp.session_token", "__Secure-wbp.session_token"];

export function portalProxy(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const ip = directIp(request.headers);
  const requestHeaders = new Headers(request.headers);
  requestHeaders.delete(CLIENT_IP);
  if (ip) requestHeaders.set(CLIENT_IP, ip);

  if (pathname.startsWith("/api/")) return NextResponse.next({ request: { headers: requestHeaders } });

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
  // Razorpay Checkout loads only where an invoice can be paid: the portal invoice page and client links.
  const pay = pathname.startsWith("/portal/invoices/") || pathname.startsWith("/l/") ? razorpayOrigins() : null;
  // Uploads and previews go straight to the private R2 bucket with short lived signed links.
  const r2 = storageOrigin();
  const files = r2 ? ` ${r2}` : "";
  const csp = [
    "default-src 'self'",
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${isDev ? " 'unsafe-eval'" : ""}`,
    `style-src 'self' 'nonce-${nonce}'`,
    `img-src 'self' blob: data:${files}${pay ? ` ${pay.img}` : ""}`,
    `media-src 'self' blob:${files}`,
    "font-src 'self'",
    `connect-src 'self'${files}${pay ? ` ${pay.connect}` : ""}`,
    ...(pay ? [`frame-src ${pay.frame}`] : []),
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
    ...(isDev ? [] : ["upgrade-insecure-requests"]),
  ].join("; ");

  requestHeaders.set("x-nonce", nonce);
  const requestId = crypto.randomUUID();
  requestHeaders.set("x-request-id", requestId);
  requestHeaders.set("Content-Security-Policy", csp);
  const response = NextResponse.next({ request: { headers: requestHeaders } });
  response.headers.set("Content-Security-Policy", csp);
  // The same id is stored with audit rows, so a reported problem can be traced.
  response.headers.set("x-request-id", requestId);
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


/** The R2 endpoint origin, read from the same variables as the storage driver. */
function storageOrigin() {
  const e = process.env;
  if (!e.R2_ACCESS_KEY_ID || !e.R2_SECRET_ACCESS_KEY || !e.R2_BUCKET) return null;
  try {
    if (e.R2_ENDPOINT) { const u = new URL(e.R2_ENDPOINT); return u.protocol === "https:" ? u.origin : null; }
    return e.R2_ACCOUNT_ID && /^[a-f0-9]{32}$/i.test(e.R2_ACCOUNT_ID) ? `https://${e.R2_ACCOUNT_ID}.r2.cloudflarestorage.com` : null;
  } catch { return null; }
}
