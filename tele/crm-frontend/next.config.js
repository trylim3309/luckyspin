/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  // Mounted under the main app at the same domain (luckyspin rewrite):
  // everything (pages, assets) is namespaced below /admin/telegram.
  basePath: '/admin/telegram',
  output: 'standalone',
  env: {
    // "/api/crm" is proxied by the main app's rewrite to the FastAPI
    // backend; the api client appends "/api", images use "${API_URL}/api/...".
    NEXT_PUBLIC_API_URL: process.env.NEXT_PUBLIC_API_URL || 'http://localhost:8000',
  },
};

module.exports = nextConfig;
