import type { Metadata } from "next";
import { pageMetadata, breadcrumbSchema } from "@/lib/seo";
import { JsonLd } from "@/components/seo/JsonLd";
import { LegalPage } from "@/components/layout/LegalPage";

export const metadata: Metadata = pageMetadata({
  title: "Terms and conditions",
  description: "The terms that apply when you use the Works Beyond website, read our content or send us a project enquiry.",
  path: "/terms",
});

export default function TermsPage() {
  return (
    <>
      <JsonLd data={breadcrumbSchema([{ name: "Terms and conditions", path: "/terms" }])} />
      <LegalPage title="Terms and conditions" path="/terms" updated="23 December 2026">
        <p>These terms apply to your use of this website. By using it, you agree to them. Project work is governed separately by the written proposal or agreement we sign with each client.</p>
        <h2>Using this website</h2>
        <p>You may browse and share links to this website for personal and business purposes. Please don&apos;t misuse it — for example by attempting to disrupt it, gain unauthorised access, or send automated or misleading enquiries.</p>
        <h2>Our content</h2>
        <p>The Works Beyond name, logo, 3D renders, films, text and design on this website belong to Works Beyond unless stated otherwise. You may not reproduce them for commercial use without our written permission.</p>
        <h2>Information on this site</h2>
        <p>We work to keep information here accurate and up to date, but it is provided for general guidance. Articles are not legal, financial or professional advice for your specific situation. Descriptions of services do not form an offer; scope, price and timelines are confirmed in a written proposal.</p>
        <h2>Links to other websites</h2>
        <p>Where we link to other websites, we aren&apos;t responsible for their content or privacy practices.</p>
        <h2>Liability</h2>
        <p>To the extent permitted by law, Works Beyond is not liable for losses arising from the use of this website or reliance on its content.</p>
        <h2>Governing law</h2>
        <p>These terms are governed by the laws of India, and the courts of Hyderabad, Telangana have jurisdiction.</p>
        <h2>Changes</h2>
        <p>We may update these terms from time to time. The date at the top of this page shows when they last changed.</p>
      </LegalPage>
    </>
  );
}
