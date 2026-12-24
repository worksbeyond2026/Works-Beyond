import type { Metadata } from "next";
import { LogoMark } from "@/components/brand/LogoMark";
import { Button } from "@/components/ui/Button";

export const metadata: Metadata = { title: "Page not found", robots: { index: false } };

/** 404: the orange dot went beyond — so far this page doesn't exist. */
export default function NotFound() {
  return (
    <section className="panel relative mt-3 flex min-h-[calc(100svh-1.5rem)] items-center overflow-hidden pb-16 pt-[calc(var(--header-h)+2rem)] md:mt-4">
      <div className="wrap grid items-center gap-14 lg:grid-cols-12">
        <div className="lg:col-span-7">
          <p className="tag">Error 404</p>
          <h1 className="t-1 grad mt-6">This one went a little too far.</h1>
          <p className="lead mt-8 text-slate">The page you&apos;re looking for has moved or never existed. Let&apos;s get you back on the grid.</p>
          <div className="mt-10 flex flex-wrap gap-3">
            <Button href="/">Back to home</Button>
            <Button href="/contact" variant="ghost">Contact us</Button>
          </div>
        </div>
        <div className="relative lg:col-span-5" aria-hidden>
          <LogoMark tone="ink" className="mx-auto w-[min(60vw,22rem)] [&_[data-dot='14']]:opacity-0" />
          <span className="absolute right-[6%] top-[-14%] h-5 w-5 animate-pulse rounded-full bg-orange" />
        </div>
      </div>
    </section>
  );
}
