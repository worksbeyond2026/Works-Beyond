"use client";
import { useEffect } from "react";

/**
 * The owner's hidden way into the admin panel: Ctrl+Shift+E (Cmd+Shift+E on a Mac) anywhere on the site,
 * or three quick clicks on the logo (see Header). It only opens the sign-in page; the panel itself still
 * needs the password and two-factor code. Off where the admin panel is not configured.
 */
export const ADMIN_LOGIN = process.env.NEXT_PUBLIC_ADMIN_LOGIN === "1";
export const openAdminSignIn = () => window.location.assign("/admin/sign-in");

export function AdminShortcut() {
  useEffect(() => {
    if (!ADMIN_LOGIN) return;
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.shiftKey && !e.altKey && e.key.toLowerCase() === "e") {
        e.preventDefault();
        openAdminSignIn();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
  return null;
}
