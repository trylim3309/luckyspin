"use client";

import type { TeamBrand } from "@/lib/team-brand";
import HeroLogin from "@/features/marketing/logins/HeroLogin";
import SceneLogin from "@/features/marketing/logins/SceneLogin";
import SlotLogin from "@/features/marketing/logins/SlotLogin";
import PosterLogin from "@/features/marketing/logins/PosterLogin";

/**
 * Dispatches the login DESIGN SYSTEM for a team.
 * Each team renders its own full visual system so no two team logins share a
 * recognisable look (see TeamBrand.theme in src/lib/team-brand.ts):
 *   hero   — split-screen brand panel + light form       (king88)
 *   scene  — immersive sky + floating glass card         (sky24)
 *   poster — flat full-bleed poster, panel-less form     (b88)
 * Adding a team with a new look = new component here + a "theme" value.
 * Rendered by: /login (generic) and /login/<team-slug> (branded).
 */
export default function LoginCard({
  brand,
  fallbackLogo = "/logo.png",
}: {
  brand: TeamBrand;
  fallbackLogo?: string;
}) {
  switch (brand.theme) {
    case "scene":
      return <SceneLogin brand={brand} fallbackLogo={fallbackLogo} />;
    case "poster":
      return <PosterLogin brand={brand} fallbackLogo={fallbackLogo} />;
    case "slot":
      return <SlotLogin brand={brand} fallbackLogo={fallbackLogo} />;
    case "hero":
    default:
      return <HeroLogin brand={brand} fallbackLogo={fallbackLogo} />;
  }
}
