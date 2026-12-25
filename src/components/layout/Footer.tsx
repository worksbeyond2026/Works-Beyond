import { Logo } from "@/components/brand/Logo";
import { telHref, siteConfig, socialLinks, whatsappHref } from "@/config/site";
import { services } from "@/content/services";
import { TLink } from "@/components/motion/PageTransition";
import { Button, Tag } from "@/components/ui/Button";
import { SplitReveal } from "@/components/motion/SplitReveal";
import { FooterWordmark } from "@/components/layout/FooterWordmark";
import { CookieSettingsButton } from "@/components/layout/CookieConsent";
import { SocialIcon, WhatsAppIcon } from "@/components/ui/Icons";

export function Footer() {
  const { email, phone } = siteConfig.contact;
  const wa = whatsappHref("Hi Works Beyond, I'd like to talk about a project.");
  const socials = socialLinks();
  const year = 2026;

  return (
    <footer className="site-footer px-0 pb-3 pt-[var(--stack)] md:pb-4" aria-labelledby="footer-cta">
      <div className="panel-dark relative overflow-hidden">
        {/* glow */}
        <div aria-hidden className="pointer-events-none absolute -top-40 left-1/2 h-80 w-[70%] -translate-x-1/2 rounded-[50%] bg-[radial-gradient(closest-side,rgb(242_82_29/.45),transparent)] blur-3xl" />

        <div className="wrap relative pb-9 pt-[clamp(2.5rem,5vw,4.25rem)] md:pb-11 text-center">
          <Tag>Your next chapter</Tag>
          <SplitReveal as="h2" id="footer-cta" className="t-1 grad mx-auto mt-7 max-w-[16ch]" lines={["Got an idea?", "Let’s take it beyond."]} />
          <p className="mx-auto mt-7 max-w-[46ch] text-[1.1rem] text-mist">Tell us where you want to go. We reply personally, with honest next steps, usually within one working day.</p>
          <div className="mt-10 flex flex-wrap justify-center gap-3">
            <Button href="/contact" variant="orange" arrow>Start a project</Button>
            {wa ? <a href={wa} target="_blank" rel="noopener noreferrer" className="btn btn-light"><WhatsAppIcon className="h-5 w-5 text-[#25D366]" />WhatsApp us</a> : null}
          </div>
        </div>

        <div className="wrap relative grid grid-cols-2 gap-x-6 gap-y-10 border-t border-line pb-10 pt-10 md:grid-cols-12 md:gap-12 md:pt-14">
          <div className="col-span-2 md:col-span-4">
            <Logo tone="dark" className="h-12 w-auto" />
            <p className="mt-6 max-w-[34ch] text-mist">{siteConfig.description.split(". ")[0]}.</p>
            {socials.length ? (
              <ul className="mt-6 flex flex-wrap gap-2.5" aria-label="Works Beyond on social media">
                {socials.map(([label, href]) => (
                  <li key={href}>
                    <a href={href} target="_blank" rel="noopener noreferrer" aria-label={`Works Beyond on ${label} (opens in a new tab)`} title={label} className="grid h-11 w-11 place-items-center rounded-full bg-white/[.07] text-white ring-1 ring-white/10 transition-[background-color,box-shadow,transform] duration-300 hover:-translate-y-0.5 hover:bg-orange hover:shadow-[0_10px_24px_-8px_rgb(242_82_29/.8)] hover:ring-orange">
                      <SocialIcon name={label} />
                    </a>
                  </li>
                ))}
              </ul>
            ) : null}
          </div>
          <nav aria-label="Footer" className="col-span-1 md:col-span-2">
            <h2 className="mb-5 text-sm font-semibold text-mist">Explore</h2>
            <ul className="grid gap-3">
              {[{ href: "/", label: "Home" }, ...siteConfig.nav, { href: "/contact", label: "Contact" }].map((n) => (
                <li key={n.href}><TLink href={n.href} className="link-u">{n.label}</TLink></li>
              ))}
            </ul>
          </nav>
          <nav aria-label="Services" className="col-span-1 md:col-span-3">
            <h2 className="mb-5 text-sm font-semibold text-mist">Services</h2>
            <ul className="grid gap-3">
              {services.map((s) => (
                <li key={s.slug}><TLink href={`/services/${s.slug}`} className="link-u">{s.name}</TLink></li>
              ))}
            </ul>
          </nav>
          <div className="col-span-2 md:col-span-3">
            <h2 className="mb-5 text-sm font-semibold text-mist">Contact</h2>
            <ul className="grid gap-3">
              {phone ? <li><a href={telHref(phone)} className="link-u">{phone}</a></li> : null}
              {email ? <li><a href={`mailto:${email}`} className="link-u">{email}</a></li> : null}
              {wa ? <li><a href={wa} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-2.5"><WhatsAppIcon className="h-5 w-5 text-[#25D366]" /><span className="link-u">WhatsApp</span></a></li> : null}
              <li className="text-mist">{siteConfig.base.city}, {siteConfig.base.region}, India</li>
            </ul>
          </div>
        </div>

        <div className="wrap relative flex flex-col gap-3 border-t border-line pb-6 pt-7 text-sm md:pb-7 text-mist md:flex-row md:items-center md:justify-between">
          <p>© {year} {siteConfig.legalName}. All rights reserved.</p>
          <p className="flex flex-wrap gap-x-6 gap-y-2">
            <TLink href="/privacy" className="link-u">Privacy</TLink>
            <TLink href="/terms" className="link-u">Terms</TLink>
            {process.env.NEXT_PUBLIC_CLIENT_LOGIN === "1" ? <a href="/sign-in" className="link-u">Client login</a> : null}
            <CookieSettingsButton className="link-u" />
          </p>
        </div>

        <FooterWordmark />
      </div>
    </footer>
  );
}
