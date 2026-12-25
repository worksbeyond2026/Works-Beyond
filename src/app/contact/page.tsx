import type { Metadata } from "next";
import { telHref, siteConfig, socialLinks, whatsappHref } from "@/config/site";
import { pageMetadata, breadcrumbSchema, webPageSchema } from "@/lib/seo";
import { JsonLd } from "@/components/seo/JsonLd";
import { EnquiryForm } from "@/components/contact/EnquiryForm";
import { SplitReveal } from "@/components/motion/SplitReveal";
import { TLink } from "@/components/motion/PageTransition";
import { Tag } from "@/components/ui/Button";
import { Aurora } from "@/components/ui/Blocks";
import { MailIcon, PhoneIcon, PinIcon, SocialIcon, WhatsAppIcon } from "@/components/ui/Icons";

export const metadata: Metadata = pageMetadata({
  title: "Contact Us: Get a Proposal for Your Project",
  description: "Planning a website, brand, app, video or AI automation? Tell us about it on WhatsApp, phone or the form and a real person will reply with honest next steps.",
  path: "/contact",
});

export default function ContactPage() {
  const { email, phone } = siteConfig.contact;
  const wa = whatsappHref("Hi Works Beyond, I'd like to talk about a project.");
  const socials = socialLinks();

  const cards = [
    phone ? { k: "Call us", v: phone, href: telHref(phone), icon: <PhoneIcon /> } : null,
    wa ? { k: "WhatsApp", v: "Message us", href: wa, icon: <WhatsAppIcon className="h-5 w-5 text-[#25D366]" />, ext: true } : null,
    email ? { k: "Email", v: <>{email.split("@")[0]}<wbr />@{email.split("@")[1]}</>, href: `mailto:${email}`, icon: <MailIcon /> } : null,
    { k: "Studio", v: `${siteConfig.base.city}, ${siteConfig.base.region}, India`, icon: <PinIcon /> },
  ].filter((c) => c !== null);

  return (
    <>
      <JsonLd data={breadcrumbSchema([{ name: "Contact", path: "/contact" }])} />
      <JsonLd data={webPageSchema({ type: "ContactPage", name: "Contact Works Beyond", description: String(metadata.description), path: "/contact" })} />
      <section className="pt-3 md:pt-4">
        <div className="panel relative overflow-hidden pb-[clamp(1.5rem,4vw,3.5rem)] pt-[calc(var(--header-h)+clamp(1.5rem,4vw,3.5rem))]">
          <Aurora variant="side" />
          <div className="wrap relative grid gap-10 lg:grid-cols-12 lg:items-start">
            <div className="lg:col-span-5 lg:pt-6">
              <nav aria-label="Breadcrumb" className="mb-10 text-sm text-slate">
                <ol className="flex items-center gap-2">
                  <li><TLink href="/" className="link-u">Home</TLink></li>
                  <li className="flex items-center gap-2"><span aria-hidden>/</span><span aria-current="page" className="font-medium text-ink">Contact</span></li>
                </ol>
              </nav>
              <Tag>Contact</Tag>
              <SplitReveal as="h1" trigger="load" className="t-1 grad mt-6" lines={["Let’s build", "something great."]} />
              <p className="lead mt-7 text-slate">
                Three short steps. Tell us what you have in mind and we&apos;ll reply personally with honest next steps, even if that means pointing you somewhere else.
              </p>
              <p lang="te" className="mt-4 text-slate" style={{ fontFamily: "'Noto Sans Telugu','Nirmala UI',var(--font-sans)" }}>మాట్లాడుకుందాం, let&apos;s talk.</p>

              <ul className="mt-10 grid gap-3 sm:grid-cols-2 lg:grid-cols-1 xl:grid-cols-2">
                {cards.map((c) => (
                  <li key={c.k} className="flex items-center gap-4">
                    <span className="grid h-12 w-12 flex-none place-items-center rounded-[1rem] bg-white shadow-[0_1px_2px_rgb(13_13_15/.06),0_12px_24px_-14px_rgb(13_13_15/.4),inset_0_1px_0_#fff]">{c.icon}</span>
                    <div className="min-w-0">
                      <p className="text-sm text-slate">{c.k}</p>
                      <p className="font-semibold [overflow-wrap:anywhere]">
                        {c.href ? <a href={c.href} className="link-u" {...("ext" in c && c.ext ? { target: "_blank", rel: "noopener noreferrer" } : {})}>{c.v}</a> : c.v}
                      </p>
                    </div>
                  </li>
                ))}
              </ul>
              {socials.length ? (
                <ul className="mt-8 flex flex-wrap gap-2.5" aria-label="Works Beyond on social media">
                  {socials.map(([l, h]) => (
                    <li key={l}>
                      <a href={h} target="_blank" rel="noopener noreferrer" aria-label={`Works Beyond on ${l} (opens in a new tab)`} title={l} className="grid h-12 w-12 place-items-center rounded-full bg-ink text-white transition-[background-color,box-shadow,transform] duration-300 hover:-translate-y-0.5 hover:bg-orange hover:shadow-[0_10px_24px_-8px_rgb(242_82_29/.8)]">
                        <SocialIcon name={l} />
                      </a>
                    </li>
                  ))}
                </ul>
              ) : null}
            </div>

            <div className="card surface-light relative p-6 sm:p-10 lg:col-span-7">
              <h2 className="t-3 mb-8">Tell us about your project</h2>
              <EnquiryForm />
            </div>
          </div>
        </div>
      </section>
    </>
  );
}
