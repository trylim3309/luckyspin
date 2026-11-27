// URL paths that always belong to the app — a game's vanity slug may not use them.
// Vanity game URLs live at the root (/<slug>), e.g. /newyear-gift.

const RESERVED = new Set([
  // app routes
  "admin", "admin-login", "api", "login", "games", "spin", "promo", "telegram", "settings",
  "realtime", "auth", "prizes", "promotions",
  // team shortcut URLs (/king88, /sky24, /b88 → team login or that team's game)
  "king88", "sky24", "b88",
  // root-level pages & files
  "favicon.ico", "robots.txt", "sitemap.xml", "manifest.json", "logo.png", "login.png",
  // misc
  "_next", "vercel", "public", "static",
]);

export function isReservedSlug(slug: string): boolean {
  const clean = slug.trim().toLowerCase();
  return RESERVED.has(clean) || clean.includes(".");
}
