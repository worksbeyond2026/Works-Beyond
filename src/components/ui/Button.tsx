import { TLink } from "@/components/motion/PageTransition";

/** primary = black pill, ghost = white pill, orange = signal pill (use once per view). */
type Variant = "primary" | "ghost" | "orange" | "light";
type Common = { children: React.ReactNode; variant?: Variant; className?: string; arrow?: boolean };
type AsLink = Common & { href: string; external?: boolean; type?: never; onClick?: never; disabled?: never };
type AsButton = Common & { href?: never; external?: never; type?: "button" | "submit"; onClick?: () => void; disabled?: boolean };

export function Arrow({ className = "btn-arrow" }: { className?: string }) {
  return (
    <svg viewBox="0 0 12 12" aria-hidden className={className} fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
      <path d="M3 9 9 3M4 3h5v5" />
    </svg>
  );
}

const variantClass: Record<Variant, string> = { primary: "btn-dark", ghost: "btn-light", light: "btn-light", orange: "btn-orange" };

export function Button(props: AsLink | AsButton) {
  const { children, variant = "primary", className = "", arrow = false } = props;
  const cls = `btn ${variantClass[variant]} ${className}`;
  const inner = (
    <>
      <span>{children}</span>
      {arrow ? <Arrow /> : null}
    </>
  );
  if ("href" in props && props.href) {
    if (props.external) {
      return <a href={props.href} className={cls} target="_blank" rel="noopener noreferrer">{inner}</a>;
    }
    return <TLink href={props.href} className={cls}>{inner}</TLink>;
  }
  const b = props as AsButton;
  return (
    <button type={b.type ?? "button"} onClick={b.onClick} disabled={b.disabled} className={`${cls} disabled:cursor-wait disabled:opacity-60`}>
      {inner}
    </button>
  );
}

/** Small "• Label" pill above headings. */
export function Tag({ children, className = "" }: { children: React.ReactNode; className?: string }) {
  return <span className={`tag ${className}`}>{children}</span>;
}
