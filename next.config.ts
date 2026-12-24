import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* config options here */
  // hide the floating Next.js badge in development (errors still open the full overlay)
  devIndicators: false,
  cacheComponents: true,
  partialPrefetching: true,
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
