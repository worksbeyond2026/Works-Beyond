/* eslint-disable @next/next/no-img-element -- brand SVGs are vector and pre-optimised */

/**
 * Official primary logo from the brand kit: symbol + wordmark + "From Idea to Impact".
 * tone "dark" = for dark backgrounds (white wordmark), "light" = for light backgrounds (navy).
 */
export function Logo({ tone = "dark", className }: { tone?: "dark" | "light"; className?: string }) {
  return (
    <img
      src={tone === "dark" ? "/brand/logo-primary-dark.svg" : "/brand/logo-primary-light.svg"}
      alt="Works Beyond — From Idea to Impact"
      width={1905}
      height={520}
      className={className}
      decoding="async"
    />
  );
}
