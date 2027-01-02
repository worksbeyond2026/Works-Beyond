import type { Metadata, Viewport } from "next";
import { Urbanist } from "next/font/google";
import { IntroLoader, introScript } from "@/components/layout/IntroLoader";
import { Analytics } from "@/components/layout/Analytics";
import { gtmHeadScript, GTM_ID } from "@/lib/analytics";
import "./globals.css";
import { siteConfig } from "@/config/site";
import { DEFAULT_SHARE_IMAGE, organizationSchema } from "@/lib/seo";
import { services } from "@/content/services";
import { JsonLd } from "@/components/seo/JsonLd";
import { SmoothScroll } from "@/components/motion/SmoothScroll";
import { TransitionProvider } from "@/components/motion/PageTransition";
import { Header } from "@/components/layout/Header";
import { Footer } from "@/components/layout/Footer";
import { CookieConsent } from "@/components/layout/CookieConsent";
import { WhatsAppFloat } from "@/components/layout/WhatsAppFloat";

// One geometric family across the whole system.
const urbanist = Urbanist({ subsets: ["latin"], variable: "--font-urbanist", display: "swap" });

export const metadata: Metadata = {
  metadataBase: new URL(siteConfig.url),
  title: {
    default: `${siteConfig.name} | Creative & Digital Agency in Hyderabad`,
    template: `%s | ${siteConfig.name}`,
  },
  description: siteConfig.description,
  applicationName: siteConfig.name,
  openGraph: {
    type: "website",
    siteName: siteConfig.name,
    locale: siteConfig.locale,
    url: siteConfig.url,
    title: `${siteConfig.name} | ${siteConfig.tagline}`,
    description: siteConfig.description,
    images: [DEFAULT_SHARE_IMAGE],
  },
  twitter: { card: "summary_large_image", images: [DEFAULT_SHARE_IMAGE] },
  icons: {
    icon: [
      { url: "/favicon.ico", sizes: "48x48" },
      { url: "/favicon.svg", type: "image/svg+xml" },
    ],
    apple: "/apple-touch-icon.png",
  },
  manifest: "/manifest.webmanifest",
  formatDetection: { telephone: false },
  // Google Search Console: set GOOGLE_SITE_VERIFICATION to the content value of the meta tag it gives you.
  // Bing Webmaster Tools: set BING_SITE_VERIFICATION to the content value of its msvalidate.01 meta tag.
  ...(process.env.GOOGLE_SITE_VERIFICATION || process.env.BING_SITE_VERIFICATION
    ? {
        verification: {
          ...(process.env.GOOGLE_SITE_VERIFICATION ? { google: process.env.GOOGLE_SITE_VERIFICATION } : {}),
          ...(process.env.BING_SITE_VERIFICATION ? { other: { "msvalidate.01": process.env.BING_SITE_VERIFICATION } } : {}),
        },
      }
    : {}),
};

export const viewport: Viewport = {
  themeColor: "#ECECEE",
  colorScheme: "light",
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang={siteConfig.language} className={urbanist.variable} suppressHydrationWarning>
      <head>
        {/* Before first paint: starts the brand intro (adds html.wb-intro). */}
        <script dangerouslySetInnerHTML={{ __html: introScript }} />
        {/* Google Tag Manager with Consent Mode: everything denied until the visitor allows analytics. */}
        {GTM_ID ? <script dangerouslySetInnerHTML={{ __html: gtmHeadScript() }} /> : null}
      </head>
      <body>
        <IntroLoader />
        <a href="#main" className="skip-link">Skip to content</a>
        <JsonLd data={organizationSchema(services.map((s) => ({ slug: s.slug, name: s.name, aka: s.aka })))} />
        <SmoothScroll>
          <TransitionProvider>
            <Header />
            <main id="main" tabIndex={-1} className="outline-none">
              {children}
            </main>
            <Footer />
            <WhatsAppFloat />
            <CookieConsent />
            <Analytics />
          </TransitionProvider>
        </SmoothScroll>
      </body>
    </html>
  );
}
