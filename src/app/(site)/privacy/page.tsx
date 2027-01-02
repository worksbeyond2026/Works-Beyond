import type { Metadata } from "next";
import { ANALYTICS_CONFIGURED } from "@/lib/analytics";
import { pageMetadata, breadcrumbSchema } from "@/lib/seo";
import { JsonLd } from "@/components/seo/JsonLd";
import { LegalPage } from "@/components/layout/LegalPage";
import { siteConfig } from "@/config/site";

export const metadata: Metadata = pageMetadata({
  title: "Privacy policy",
  description: "How Works Beyond collects, uses and protects the information you share through this website.",
  path: "/privacy",
});

export default function PrivacyPage() {
  const email = siteConfig.contact.email;
  return (
    <>
      <JsonLd data={breadcrumbSchema([{ name: "Privacy policy", path: "/privacy" }])} />
      <LegalPage title="Privacy policy" path="/privacy" updated="24 December 2026">
        <p>This policy explains what information Works Beyond (&ldquo;we&rdquo;, &ldquo;us&rdquo;) collects through this website, why we collect it and how you can control it. We aim to follow India&apos;s Digital Personal Data Protection Act, 2023 and to collect no more than we need.</p>
        <h2>What we collect</h2>
        <ul>
          <li><strong>Enquiry details</strong> you choose to send through the project form: your name, email, and optionally your phone number, business name, package, budget, timeline and message.</li>
          <li><strong>Basic technical data</strong> such as your IP address, which is used briefly to protect the form from spam and abuse.</li>
        </ul>
        <h2>Cookies and storage</h2>
        <p>This website does not set advertising cookies. It keeps one small item in your browser&apos;s local storage: your cookie choices, so we don&apos;t ask again. For the length of your visit only, it also notes in session storage how you arrived (for example a campaign tag or the website that linked to us) and the first page you opened. If you send an enquiry, that note is included with it so we know which channel reached you; otherwise it is deleted when you close the tab. Neither item contains personal data, and neither is shared with analytics or advertising services.</p>
        {ANALYTICS_CONFIGURED ? (
          <p>We use Google Tag Manager with Google&apos;s Consent Mode to run Google Analytics 4. Until you switch on <strong>Analytics</strong> in the cookie settings, analytics is set to &ldquo;denied&rdquo;: no analytics cookies are stored on your device and we send no events of our own. Google may still receive basic cookieless signals (for example that a page was loaded), which it uses only in aggregate to estimate visit numbers. If you allow analytics, Google Analytics counts visits, pages viewed and actions such as sending an enquiry or tapping our phone, email or WhatsApp links. Advertising features are disabled, and you can switch analytics off at any time from &ldquo;Cookie settings&rdquo; in the footer. We never send your name, email or message to Google Analytics.</p>
        ) : (
          <p>We do not run analytics today. If we add it, it will stay off until you allow it in the cookie settings, and this policy will be updated first.</p>
        )}
        <h2>How we use it</h2>
        <ul>
          <li>To reply to your enquiry and discuss your project.</li>
          <li>To prepare proposals and, if we work together, to deliver the project.</li>
          <li>To keep the website secure.</li>
        </ul>
        <p>We do not sell your personal data or share it with anyone for their own marketing.</p>
        <h2>Service providers</h2>
        <p>When you send the project form, WhatsApp opens with your enquiry written out, and it reaches us only when you press send in your own WhatsApp. WhatsApp is run by Meta under its own privacy policy. Where email delivery is switched on, the enquiry is also emailed to us through Brevo, a transactional email provider that processes the data on our behalf and only for that purpose. The website is hosted on Vercel.{ANALYTICS_CONFIGURED ? " If you allow analytics, Google processes anonymous usage data as described above." : ""}</p>
        <h2>How long we keep it</h2>
        <p>We keep enquiry details for as long as needed to respond and, where a project follows, for the period required by our contractual and legal obligations. You can ask us to delete them at any time.</p>
        <h2>Your rights</h2>
        <p>You can ask to access, correct or delete the personal data we hold about you, or withdraw your consent for us to contact you.{email ? <> Write to us at <a className="link-u" href={`mailto:${email}`}>{email}</a>.</> : " Use the contact page to reach us."}</p>
        <h2>Changes</h2>
        <p>If we change this policy, we will update the date at the top of this page.</p>
      </LegalPage>
    </>
  );
}
