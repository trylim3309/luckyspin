import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  compress: true,
  poweredByHeader: false,
  reactStrictMode: true,
  // The live-presence readers run as a separate Python function project
  // (luckyspin-presence-fn). Unmatched /api paths route there after the app's
  // own routes.
  rewrites: async () => [
    {
      source: "/api/presence-refresh",
      destination: "https://luckyspin-presence-fn.vercel.app/api/presence-refresh",
    },
  ],
  // Project root must stay scoped to the app dir: the stray lockfile in the
  // parent folder otherwise makes Turbopack watch the whole parent workspace
  // (promo/, duplicate node_modules), causing sustained idle CPU burn.
  turbopack: {
    root: __dirname,
  },
  experimental: {
    optimizeCss: false,
  },
  headers: async () => [
    {
      source: "/:path*",
      headers: [
        {
          key: "X-DNS-Prefetch-Control",
          value: "on",
        },
        {
          key: "Cache-Control",
          value: "public, max-age=0, must-revalidate",
        },
      ],
    },
    {
      source: "/podium/:path*",
      headers: [
        {
          key: "Cache-Control",
          value: "no-store, must-revalidate",
        },
      ],
    },
    {
      // Safari aggressively caches font files; keep them fresh while iterating
      source: "/_next/static/media/:path*",
      headers: [
        {
          key: "Cache-Control",
          value: "no-store, must-revalidate",
        },
      ],
    },
    {
      source: "/api/:path*",
      headers: [
        {
          key: "Cache-Control",
          value: "no-cache, no-store, must-revalidate",
        },
      ],
    },
  ],
};

export default nextConfig;