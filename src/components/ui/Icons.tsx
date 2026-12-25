const P = { fill: "none", stroke: "currentColor", strokeWidth: 1.7, strokeLinecap: "round" as const, strokeLinejoin: "round" as const };

/** Discover · Define · Design & build · Launch & grow */
export function StepIcon({ i, className = "h-5 w-5" }: { i: number; className?: string }) {
  const paths = [
    <><circle cx="11" cy="11" r="6" /><path d="m20 20-4.5-4.5" /></>,
    <><path d="M4 20h4L19 9a2.8 2.8 0 0 0-4-4L4 16v4Z" /><path d="m13.5 6.5 4 4" /></>,
    <><path d="m8 8-4 4 4 4M16 8l4 4-4 4M13.5 5l-3 14" /></>,
    <><path d="M5 19c0-3 1.5-5 4-6.5L15 6c2-1.5 4-2 5-2-0 1-.5 3-2 5l-6.5 6C10 17.5 8 19 5 19Z" /><path d="M9 15l-2-2M14 9.5h.01" /></>,
  ];
  return <svg viewBox="0 0 24 24" className={className} {...P} aria-hidden>{paths[i % paths.length]}</svg>;
}

export function MailIcon({ className = "h-5 w-5" }: { className?: string }) {
  return <svg viewBox="0 0 24 24" className={className} {...P} aria-hidden><rect x="3.5" y="5.5" width="17" height="13" rx="2.5" /><path d="m4.5 7 7.5 6 7.5-6" /></svg>;
}
export function PhoneIcon({ className = "h-5 w-5" }: { className?: string }) {
  return <svg viewBox="0 0 24 24" className={className} {...P} aria-hidden><path d="M6.5 3.5h3l1.5 4-2 1.5a11 11 0 0 0 6 6l1.5-2 4 1.5v3a2 2 0 0 1-2 2A16.5 16.5 0 0 1 4.5 5.5a2 2 0 0 1 2-2Z" /></svg>;
}
export function ChatIcon({ className = "h-5 w-5" }: { className?: string }) {
  return <svg viewBox="0 0 24 24" className={className} {...P} aria-hidden><path d="M20 12a8 8 0 0 1-11.6 7.1L4 20l1-4.2A8 8 0 1 1 20 12Z" /><path d="M9 11h.01M12 11h.01M15 11h.01" /></svg>;
}
export function PinIcon({ className = "h-5 w-5" }: { className?: string }) {
  return <svg viewBox="0 0 24 24" className={className} {...P} aria-hidden><path d="M12 21s7-6.2 7-12a7 7 0 0 0-14 0c0 5.8 7 12 7 12Z" /><circle cx="12" cy="9" r="2.5" /></svg>;
}
export function CheckIcon({ className = "h-3.5 w-3.5" }: { className?: string }) {
  return <svg viewBox="0 0 24 24" className={className} {...P} strokeWidth={2.2} aria-hidden><path d="m5 12.5 4.5 4.5L19 7.5" /></svg>;
}

/** Brand marks for the studio's social profiles, drawn to sit with the rest of the icon set. */
export function SocialIcon({ name, className = "h-[1.15rem] w-[1.15rem]" }: { name: string; className?: string }) {
  switch (name) {
    case "Instagram":
      return <svg viewBox="0 0 24 24" className={className} {...P} strokeWidth={1.9} aria-hidden><rect x="3.5" y="3.5" width="17" height="17" rx="5" /><circle cx="12" cy="12" r="3.9" /><circle cx="17.2" cy="6.8" r=".6" fill="currentColor" stroke="none" /></svg>;
    case "LinkedIn":
      return <svg viewBox="0 0 24 24" className={className} fill="currentColor" aria-hidden><path d="M5.2 3.6a2.2 2.2 0 1 1 0 4.4 2.2 2.2 0 0 1 0-4.4ZM3.3 9.6h3.8v10.8H3.3V9.6Zm6.2 0h3.6v1.5h.05c.5-.95 1.75-1.8 3.6-1.8 3.85 0 4.55 2.5 4.55 5.8v5.3h-3.8v-4.7c0-1.12-.02-2.57-1.57-2.57-1.57 0-1.8 1.22-1.8 2.48v4.79H9.5V9.6Z" /></svg>;
    case "X":
      return <svg viewBox="0 0 24 24" className={className} fill="currentColor" aria-hidden><path d="M17.6 3.2h3.05l-6.66 7.6 7.83 10H15.7l-4.8-6.1-5.5 6.1H2.35l7.12-8.1L2 3.2h6.27l4.34 5.6 4.99-5.6Zm-1.07 15.8h1.69L7.32 4.9H5.5l11.03 14.1Z" /></svg>;
    case "YouTube":
      return <svg viewBox="0 0 24 24" className={className} fill="currentColor" aria-hidden><path d="M21.6 7.2a2.5 2.5 0 0 0-1.76-1.77C18.27 5 12 5 12 5s-6.27 0-7.84.43A2.5 2.5 0 0 0 2.4 7.2 26 26 0 0 0 2 12a26 26 0 0 0 .4 4.8 2.5 2.5 0 0 0 1.76 1.77C5.73 19 12 19 12 19s6.27 0 7.84-.43a2.5 2.5 0 0 0 1.76-1.77A26 26 0 0 0 22 12a26 26 0 0 0-.4-4.8ZM10 15.1V8.9l5.2 3.1-5.2 3.1Z" /></svg>;
    default:
      return null;
  }
}

/** The WhatsApp mark: speech bubble with handset. */
export function WhatsAppIcon({ className = "h-5 w-5" }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden>
      <path d="M12 2.6a9.4 9.4 0 0 0-8.1 14.15L2.6 21.4l4.78-1.25A9.4 9.4 0 1 0 12 2.6Z" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinejoin="round" />
      <path fill="currentColor" d="M8.65 7.25c.2-.42.42-.43.62-.44h.53c.18 0 .43.06.62.5.22.5.73 1.78.8 1.9.06.13.1.28.02.45-.08.17-.13.28-.25.43l-.38.44c-.12.13-.25.27-.1.53.14.25.64 1.06 1.38 1.71.95.85 1.75 1.11 2 1.24.25.12.4.1.54-.07.15-.17.62-.72.79-.97.16-.25.33-.2.55-.12.23.08 1.45.68 1.7.8.25.13.41.19.47.3.07.1.07.62-.15 1.22-.21.6-1.25 1.17-1.72 1.21-.44.05-.86.21-2.9-.6-2.46-.97-4.01-3.48-4.13-3.65-.12-.16-.98-1.31-.98-2.5 0-1.18.62-1.76.84-2"/>
    </svg>
  );
}
