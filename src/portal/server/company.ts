import "server-only";

/**
 * Company details printed on documents. Only details the owner has supplied: no address or
 * registration numbers are invented. Add those here (or move them to Settings) when available.
 */
export const company = {
  name: "Works Beyond",
  tagline: "From Idea to Impact",
  email: "hello@worksbeyond.com",
  phone: "+91 90146 21810",
  website: "www.worksbeyond.com",
} as const;
