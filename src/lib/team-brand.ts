// Per-team login branding. One registry, themed by CSS variables.
// Add a team here (slug = lowercase URL) and /login/<slug> goes live.

export interface TeamBrand {
  /** URL segment, lowercase, matches Team enum value; route: /login/<slug> */
  slug: string;
  /** Prisma Team enum value */
  team: "KING88" | "SKY24" | "B88";
  /**
   * Which login design system this team renders. Each theme is a complete
   * visual system (layout, background, typography, button, wording), so
   * teams do not share a recognisable look.
   *  - "hero"   split-screen brand panel + clean light form
   *  - "scene"  immersive cinematic background + floating glass card
   *  - "poster" full-bleed poster: giant type, panel-less form, dark button
   *  - "slot"   slot-machine cabinet with spinning reels (arcade-fun)
   *  - "wheel"  spinning fortune-wheel hero + glass form panel
   */
  theme: "hero" | "scene" | "poster" | "slot" | "wheel";
  /** Display name (buttons, alt text, page title) */
  name: string;
  /** Card eyebrow label above the form */
  tagline: string;
  /** Sign-in button gradient (CSS colors) */
  accent: string;
  accent2: string;
  /** Background glow tints */
  glowA: string;
  glowB: string;
  /** Logo: public/ path override, or null → fallback /logo.png */
  logo: string | null;
  /** "Create an account" support link */
  signupUrl: string;
}

export const TEAM_BRANDS: Record<string, TeamBrand> = {
  king88: {
    slug: "king88",
    team: "KING88",
    name: "KING88",
    theme: "slot",
    tagline: "KING88 MEMBER LOGIN",
    accent: "#fbbf24",
    accent2: "#f59e0b",
    glowA: "rgba(251, 191, 36, 0.25)",
    glowB: "rgba(245, 158, 11, 0.2)",
    logo: null,
    signupUrl: "https://t.me/sky88kh",
  },
  sky24: {
    slug: "sky24",
    team: "SKY24",
    name: "SKY24",
    theme: "wheel",
    tagline: "SPIN THE SKY24 WHEEL",
    accent: "#38bdf8",
    accent2: "#0284c7",
    glowA: "rgba(56, 189, 248, 0.28)",
    glowB: "rgba(99, 102, 241, 0.22)",
    logo: null,
    signupUrl: "https://t.me/sky88kh",
  },
  b88: {
    slug: "b88",
    team: "B88",
    name: "B88",
    theme: "poster",
    tagline: "B88 OFFICIAL",
    accent: "#34d399",
    accent2: "#059669",
    glowA: "rgba(52, 211, 153, 0.25)",
    glowB: "rgba(16, 185, 129, 0.2)",
    logo: null,
    signupUrl: "https://t.me/sky88kh",
  },
};

/** Generic (team-agnostic) branding for the shared /login */
export const GENERIC_BRAND: TeamBrand = {
  ...TEAM_BRANDS.king88,
  slug: "",
  name: "Lucky Spin",
  team: "KING88",
  tagline: "LUCKY SPIN LOGIN",
  // Generic /login is the Lucky Spin wheel game's front door, so it wears the
  // wheel design system — not king88's slot theme inherited by the spread.
  theme: "wheel",
};

export function resolveTeamBrand(slug: string): TeamBrand | null {
  return TEAM_BRANDS[slug.toLowerCase()] ?? null;
}

/** URL slug for a Prisma Team enum value */
export function teamToBrandSlug(team: string): string | null {
  const found = Object.values(TEAM_BRANDS).find((b) => b.team === team);
  return found?.slug ?? null;
}
