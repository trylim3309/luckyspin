import { notFound } from "next/navigation";
import { existsSync } from "fs";
import { join } from "path";
import { prisma } from "@/lib/prisma";
import LoginCard from "@/features/marketing/LoginCard";
import { TEAM_BRANDS, resolveTeamBrand } from "@/lib/team-brand";

type Props = { params: Promise<{ team: string }> };

// Logo comes from the team's live games (DB), so the page must render fresh
export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: Props) {
  const { team: slug } = await params;
  const brand = resolveTeamBrand(slug);
  return {
    title: brand ? `${brand.name} — Sign In` : "Sign In",
    description: brand ? `${brand.name} member login` : undefined,
  };
}

/**
 * Team-branded player login: /login/king88, /login/sky24, /login/b88.
 *
 * Logo priority:
 *   1. the team's live game's own logo (as uploaded in admin → Games → logo)
 *   2. a static file drop: public/logos/<team>.png
 *   3. the site logo (/logo.png)
 */
export default async function TeamLoginPage({ params }: Props) {
  const { team: slug } = await params;
  const brand = resolveTeamBrand(slug);
  if (!brand) notFound();

  // Live games for this team — their logo is the freshest brand identity
  let gameLogo: string | null = null;
  try {
    const now = new Date();
    const games = await prisma.promotion.findMany({
      where: {
        gameType: { not: null },
        team: brand.team,
        isActive: true,
        isClosed: false,
        imageUrl: { not: null },
        startDate: { lte: now },
        endDate: { gte: now },
      },
      orderBy: { createdAt: "desc" },
      select: { imageUrl: true },
      take: 1,
    });
    gameLogo = games[0]?.imageUrl ?? null;
  } catch {
    // DB hiccup → fall through to the static fallbacks below
  }

  let logo = gameLogo ?? brand.logo;
  if (!logo) {
    const candidate = join(process.cwd(), "public", "logos", `${brand.slug}.png`);
    if (existsSync(candidate)) logo = `/logos/${brand.slug}.png`;
  }

  return <LoginCard brand={{ ...brand, logo }} />;
}
