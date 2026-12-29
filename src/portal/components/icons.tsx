/**
 * The admin panel's icons: one consistent line set (24 grid, 1.7 stroke), drawn here so no icon
 * library is needed. Decorative by default; pass a label when an icon stands alone.
 */
import type { ReactNode } from "react";

const PATHS: Record<string, ReactNode> = {
  overview: <><rect x="3.5" y="3.5" width="7" height="8" rx="2" /><rect x="13.5" y="3.5" width="7" height="5" rx="2" /><rect x="13.5" y="11.5" width="7" height="9" rx="2" /><rect x="3.5" y="14.5" width="7" height="6" rx="2" /></>,
  clients: <><circle cx="9" cy="8" r="3.5" /><path d="M2.5 19.5c.8-3.4 3.4-5.5 6.5-5.5s5.7 2.1 6.5 5.5" /><path d="M16 4.8a3.3 3.3 0 0 1 0 6.4M18 14.4c1.9.7 3.1 2.5 3.5 5.1" /></>,
  projects: <><path d="M3.5 7.5a2 2 0 0 1 2-2h4l2 2.5h7a2 2 0 0 1 2 2v8.5a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2z" /></>,
  proposals: <><path d="M6.5 3.5h7l4 4v13h-11z" /><path d="M13.5 3.5v4h4M9 12.5h6M9 16h4" /></>,
  meetings: <><rect x="3.5" y="5" width="17" height="15.5" rx="3" /><path d="M3.5 10h17M8 3v4M16 3v4" /><circle cx="12" cy="15" r="1.6" /></>,
  documents: <><path d="M7 3.5h6.5l4.5 4.5v12.5H7z" /><path d="M13.5 3.5V8H18" /><path d="M4.5 7v14h10" /></>,
  signatures: <><path d="M4 17.5c2.2-.2 3.4-6.5 5.5-6.5 1.6 0 .4 5 2 5 1.3 0 1.8-2.4 3-2.4.9 0 1 1.4 2 1.4h3" /><path d="M4 20.5h16" /></>,
  deliverables: <><path d="M12 3.5 20 8v8l-8 4.5L4 16V8z" /><path d="M4 8l8 4.5L20 8M12 12.5v8" /></>,
  support: <><path d="M4.5 6.5a3 3 0 0 1 3-3h9a3 3 0 0 1 3 3v7a3 3 0 0 1-3 3H11l-4.5 4v-4h0a2 2 0 0 1-2-2z" /><path d="M9 9.5h6M9 12.5h3.5" /></>,
  invoices: <><path d="M6 3.5h12v17l-3-1.8-3 1.8-3-1.8-3 1.8z" /><path d="M9 8.5h6M9 12h6M9 15.5h3" /></>,
  retainers: <><path d="M20 12a8 8 0 1 1-2.3-5.6" /><path d="M20 4.5V9h-4.5" /><path d="M12 8v4.5l3 1.8" /></>,
  care: <><path d="M12 20.5s-7.5-4.4-7.5-10.2A4.3 4.3 0 0 1 12 7.6a4.3 4.3 0 0 1 7.5 2.7c0 5.8-7.5 10.2-7.5 10.2z" /><path d="M7.5 12.5h2.5l1.2-2.5 2 4.5 1.3-2h2" /></>,
  renewals: <><path d="M4 12a8 8 0 0 1 13.6-5.7L20 8.5M20 4v4.5h-4.5" /><path d="M20 12a8 8 0 0 1-13.6 5.7L4 15.5M4 20v-4.5h4.5" /></>,
  services: <><path d="M12 3.5l2.3 4.7 5.2.8-3.8 3.6.9 5.2L12 15.4l-4.6 2.4.9-5.2L4.5 9l5.2-.8z" /></>,
  notifications: <><path d="M6 10a6 6 0 1 1 12 0c0 4.5 2 6 2 6H4s2-1.5 2-6" /><path d="M10 19.5a2.2 2.2 0 0 0 4 0" /></>,
  settings: <><circle cx="12" cy="12" r="3" /><path d="M12 2.8v2.4M12 18.8v2.4M21.2 12h-2.4M5.2 12H2.8M18.5 5.5l-1.7 1.7M7.2 16.8l-1.7 1.7M18.5 18.5l-1.7-1.7M7.2 7.2 5.5 5.5" /></>,
  security: <><path d="M12 3.5 19 6v5.5c0 4.4-3 7.8-7 9-4-1.2-7-4.6-7-9V6z" /><path d="m9 12 2.2 2.2L15.5 10" /></>,
  activity: <><path d="M3.5 12h4l2.5-6.5 4 13 2.5-6.5h4" /></>,
  system: <><rect x="3.5" y="4.5" width="17" height="11.5" rx="2.5" /><path d="M9 20h6M12 16v4" /></>,
  signout: <><path d="M14 4.5h3.5a2 2 0 0 1 2 2v11a2 2 0 0 1-2 2H14" /><path d="M10 8l-4 4 4 4M6 12h10" /></>,
  menu: <><path d="M4 7h16M4 12h16M4 17h10" /></>,
  close: <><path d="M6 6l12 12M18 6 6 18" /></>,
  mail: <><rect x="3.5" y="5.5" width="17" height="13" rx="2.5" /><path d="m4.5 7 7.5 6 7.5-6" /></>,
  lock: <><rect x="4.5" y="10.5" width="15" height="10" rx="2.5" /><path d="M8 10.5V8a4 4 0 0 1 8 0v2.5" /></>,
  key: <><circle cx="8" cy="15" r="3.8" /><path d="m10.8 12.3 8.2-8.3M16 7l2.5 2.5M13.5 9.5 16 12" /></>,
  arrow: <><path d="M5 12h14M13 6l6 6-6 6" /></>,
  collapse: <><rect x="3.5" y="4" width="17" height="16" rx="3" /><path d="M9 4v16M15.5 9.5 13 12l2.5 2.5" /></>,
  expand: <><rect x="3.5" y="4" width="17" height="16" rx="3" /><path d="M9 4v16M13 9.5l2.5 2.5-2.5 2.5" /></>,
  plus: <><path d="M12 5v14M5 12h14" /></>,
  check: <><path d="m5 12.5 4.5 4.5L19 7.5" /></>,
};

export type IconName = keyof typeof PATHS;

export function Icon({ name, className = "h-5 w-5", label }: { name: IconName; className?: string; label?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.7} strokeLinecap="round" strokeLinejoin="round"
      className={className} aria-hidden={label ? undefined : true} role={label ? "img" : undefined} aria-label={label}>
      {PATHS[name]}
    </svg>
  );
}
