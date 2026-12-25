"use client";
import { useEffect, useState } from "react";

/** Polls the unread count every 60 seconds while the tab is visible. Free and simple; no websockets. */
export function UnreadBadge({ initial }: { initial: number }) {
  const [n, setN] = useState(initial);
  useEffect(() => {
    let stopped = false;
    const tick = async () => {
      if (document.hidden) return;
      try {
        const r = await fetch("/api/notifications/unread", { cache: "no-store" });
        if (r.ok && !stopped) setN((await r.json()).unread);
      } catch {}
    };
    const id = setInterval(tick, 60_000);
    document.addEventListener("visibilitychange", tick);
    return () => { stopped = true; clearInterval(id); document.removeEventListener("visibilitychange", tick); };
  }, []);
  if (!n) return null;
  return <span className="grid h-5 min-w-5 place-items-center rounded-full bg-orange px-1.5 text-[.7rem] font-bold text-white" aria-label={`${n} unread`}>{n > 99 ? "99+" : n}</span>;
}
