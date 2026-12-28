import type { MetadataRoute } from "next";
import { absoluteUrl } from "@/config/site";

/**
 * Crawler policy.
 *
 * - Everyone may crawl the public site; /api/ is never crawled (it is also noindex by header,
 *   and robots.txt is not a security control: the API validates every request itself).
 * - AI *search* and *user-triggered* agents are named explicitly so the intent is clear: they fetch
 *   pages to cite and link them in answers (ChatGPT Search, Perplexity, Claude, Copilot via Bing).
 * - AI *training* crawlers are governed by AI_TRAINING_CRAWLERS: "allow" (default) or "block".
 *   Blocking them does not affect Google Search, Bing or the search agents above.
 */
const SEARCH_AGENTS = ["Googlebot", "Bingbot", "OAI-SearchBot", "ChatGPT-User", "PerplexityBot", "Perplexity-User", "Claude-SearchBot", "Claude-User", "DuckAssistBot", "Applebot"];
const TRAINING_CRAWLERS = ["GPTBot", "ClaudeBot", "Google-Extended", "Applebot-Extended", "CCBot", "Bytespider", "meta-externalagent"];

/** The API and the private client portal (served on this domain) are never crawled. */
const PRIVATE = ["/api/", "/admin", "/portal", "/sign-in", "/invite", "/verify", "/l/"];

export default function robots(): MetadataRoute.Robots {
  const blockTraining = process.env.AI_TRAINING_CRAWLERS === "block";
  return {
    rules: [
      { userAgent: "*", allow: "/", disallow: PRIVATE },
      { userAgent: SEARCH_AGENTS, allow: "/", disallow: PRIVATE },
      blockTraining ? { userAgent: TRAINING_CRAWLERS, disallow: "/" } : { userAgent: TRAINING_CRAWLERS, allow: "/", disallow: PRIVATE },
    ],
    sitemap: absoluteUrl("/sitemap.xml"),
  };
}
