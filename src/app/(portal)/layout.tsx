import type { Metadata, Viewport } from "next";
import { Urbanist } from "next/font/google";
import "./globals.css";

const urbanist = Urbanist({ subsets: ["latin"], variable: "--font-urbanist", display: "swap" });

export const metadata: Metadata = {
  title: { default: "Works Beyond Client Portal", template: "%s | Works Beyond Portal" },
  description: "The private Works Beyond client portal.",
  robots: { index: false, follow: false },
  icons: { icon: { url: "/portal-assets/brand/favicon.svg", type: "image/svg+xml" } },
};

/**
 * The client portal's own root layout (the website has its own in app/(site)). Every portal page renders
 * per request: the nonce-based Content-Security-Policy needs it, and nothing here is public.
 */
export const dynamic = "force-dynamic";

export const viewport: Viewport = { themeColor: "#ececee", width: "device-width", initialScale: 1 };

export default function PortalRootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en-IN" className={urbanist.variable}>
      <body>{children}</body>
    </html>
  );
}
