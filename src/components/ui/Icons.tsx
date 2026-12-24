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
