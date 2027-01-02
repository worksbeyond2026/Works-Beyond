import { whatsappHref } from "@/config/site";
import { WhatsAppIcon } from "@/components/ui/Icons";

/**
 * Floating "Chat on WhatsApp" button, bottom right on every page.
 * Black pill with the WhatsApp mark; on hover or focus it opens to show the label.
 * Sits under the header menu and the cookie notice. Clicks are recorded as whatsapp_click by Analytics.
 */
export function WhatsAppFloat() {
  const href = whatsappHref("Hi Works Beyond, I'd like to talk about a project.");
  if (!href) return null;
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      aria-label="Chat with Works Beyond on WhatsApp"
      className="wa-float group"
    >
      <span className="wa-float-ring" aria-hidden />
      <span className="wa-float-icon">
        <WhatsAppIcon className="h-[1.6rem] w-[1.6rem]" />
      </span>
      <span className="wa-float-label">
        <span className="block text-[0.68rem] font-medium uppercase tracking-[0.14em] text-mist">Chat with us</span>
        <span className="block text-[0.95rem] font-semibold text-white">WhatsApp</span>
      </span>
    </a>
  );
}
