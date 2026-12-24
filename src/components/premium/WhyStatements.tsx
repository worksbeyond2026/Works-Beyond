"use client";

/* eslint-disable @next/next/no-img-element -- pre-sized transparent WebP renders */
import { useEffect, useRef, useState } from "react";

export type WhyLine = { no: string; title: string; body: string; img: { src: string; w: number; h: number } };

/**
 * "Why Works Beyond" as four huge statement lines. The active line fills with
 * the brand orange from left to right and its explanation fades in.
 * Mouse: hover picks the line and a 3D render glides after the cursor.
 * Touch: the line nearest the middle of the screen becomes active as you scroll.
 */
export function WhyStatements({ lines }: { lines: WhyLine[] }) {
  const [active, setActive] = useState(-1);
  const [hovering, setHovering] = useState(false);
  const list = useRef<HTMLOListElement>(null);
  const float = useRef<HTMLDivElement>(null);
  const pos = useRef({ x: 0, y: 0, tx: 0, ty: 0, raf: 0, run: false });

  // as you scroll, the line in the middle of the screen fills (hover takes over with a mouse)
  const scrolled = useRef(-1);
  useEffect(() => {
    if (!list.current) return;
    const rows = [...list.current.querySelectorAll<HTMLElement>("[data-row]")];
    const io = new IntersectionObserver(
      (es) => es.forEach((e) => {
        if (!e.isIntersecting) return;
        scrolled.current = Number((e.target as HTMLElement).dataset.row);
        if (!pos.current.run) setActive(scrolled.current);
      }),
      { rootMargin: "-42% 0px -42% 0px" },
    );
    rows.forEach((r) => io.observe(r));
    return () => io.disconnect();
  }, []);

  // the cursor-following render (eased, one rAF loop while hovering)
  const loop = () => {
    const p = pos.current;
    p.x += (p.tx - p.x) * 0.14;
    p.y += (p.ty - p.y) * 0.14;
    if (float.current) float.current.style.transform = `translate3d(${p.x}px, ${p.y}px, 0) translate(-50%, -50%) rotate(${(p.tx - p.x) * 0.04}deg)`;
    if (p.run) p.raf = requestAnimationFrame(loop);
  };
  const onMove = (e: React.PointerEvent<HTMLOListElement>) => {
    if (e.pointerType !== "mouse" || !list.current) return;
    const r = list.current.getBoundingClientRect();
    const p = pos.current;
    p.tx = e.clientX - r.left;
    p.ty = e.clientY - r.top;
    if (!p.run) { p.x = p.tx; p.y = p.ty; p.run = true; p.raf = requestAnimationFrame(loop); }
  };
  const onLeave = () => {
    setHovering(false);
    setActive(scrolled.current);
    pos.current.run = false;
    cancelAnimationFrame(pos.current.raf);
  };

  return (
    <ol
      ref={list}
      className="ws-list relative mt-10 border-t border-line md:mt-14"
      onPointerMove={onMove}
      onPointerEnter={(e) => { if (e.pointerType === "mouse") setHovering(true); }}
      onPointerLeave={onLeave}
    >
      {lines.map((l, i) => {
        const on = i === active;
        return (
          <li
            key={l.title}
            data-row={i}
            className={`ws-line relative border-b border-line ${on ? "is-on" : ""}`}
            onPointerEnter={(e) => { if (e.pointerType === "mouse") setActive(i); }}
          >
            <span aria-hidden className="ws-rule" />
            <div className="grid items-center gap-x-8 gap-y-3 py-6 sm:py-8 md:py-10 lg:grid-cols-12">
              <span className="ws-no text-sm font-semibold tabular-nums lg:col-span-1">{l.no}</span>
              <h3 className="ws-title relative lg:col-span-7">
                <span className="ws-base">{l.title}</span>
                <span aria-hidden className="ws-fill">{l.title}</span>
              </h3>
              <p className="ws-body max-w-[40ch] leading-relaxed lg:col-span-4">{l.body}</p>
            </div>
          </li>
        );
      })}

      {/* the floating render (mouse only) */}
      <div ref={float} aria-hidden className={`ws-float pointer-events-none absolute left-0 top-0 z-10 hidden lg:block ${hovering && active >= 0 ? "is-on" : ""}`}>
        <div className="ws-float-in relative h-[15rem] w-[15rem]">
          <span className="absolute inset-[12%] rounded-full bg-[radial-gradient(closest-side,rgb(242_82_29/.45),transparent)] blur-2xl" />
          {lines.map((l, i) => (
            <img key={l.title} src={l.img.src} width={l.img.w} height={l.img.h} alt="" loading="lazy" decoding="async"
              className="absolute inset-0 m-auto w-full object-contain drop-shadow-[0_30px_30px_rgb(13_13_15/.35)] transition-[opacity,transform] duration-500 ease-[cubic-bezier(.16,1,.3,1)]"
              style={{ opacity: i === active ? 1 : 0, transform: i === active ? "scale(1)" : "scale(.8)" }} />
          ))}
        </div>
      </div>
    </ol>
  );
}
