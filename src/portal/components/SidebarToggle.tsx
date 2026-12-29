"use client";
import { useState } from "react";
import { Icon } from "./icons";

/** Collapses the desktop sidebar to an icon rail and back. Remembered in a plain preference cookie. */
export function SidebarToggle({ initial }: { initial: boolean }) {
  const [collapsed, setCollapsed] = useState(initial);
  const toggle = () => {
    const next = !collapsed;
    setCollapsed(next);
    document.querySelector(".admin-shell")?.setAttribute("data-collapsed", String(next));
    document.cookie = `wb_sidebar=${next ? "collapsed" : "open"}; path=/admin; max-age=31536000; samesite=lax${location.protocol === "https:" ? "; secure" : ""}`;
  };
  return (
    <button type="button" onClick={toggle} aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"} title={collapsed ? "Expand sidebar" : "Collapse sidebar"} aria-expanded={!collapsed}
      className="hidden h-8 w-8 flex-none place-items-center rounded-lg text-mist ring-1 ring-white/10 transition-colors hover:bg-white/10 hover:text-white lg:grid">
      <Icon name={collapsed ? "expand" : "collapse"} className="h-4 w-4" />
    </button>
  );
}
