"use client";
import { AuthFrame } from "@/portal/components/AuthFrame";

export default function ErrorPage({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <AuthFrame eyebrow="Something went wrong" title="We could not load this page" intro={<>Please try again. If it keeps happening, tell us at hello@worksbeyond.com{error.digest ? <> and mention reference <code className="font-mono">{error.digest}</code></> : null}.</>}>
      <button type="button" onClick={reset} className="btn btn-dark w-full">Try again</button>
    </AuthFrame>
  );
}
