import { notFound } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { teamToBrandSlug } from "@/lib/team-brand";
import PromotionWheelPage from "@/features/games/wheel/PromotionWheelPage";
import SlotPromotionPage from "@/features/games/slot/SlotPromotionPage";

/**
 * Resolves a shareable game URL to its engine. Used by BOTH vanity URLs
 * (/<slug>) and the legacy /promo/[slug] path.
 *
 * The promotion decides which game renders AND which team's branded login
 * unauthenticated visitors are redirected to. Adding a new game type =
 * a new enum value + a branch here.
 */
export default async function GameDispatcher({ slug }: { slug: string }) {
  let gameType: string | null = null;
  let team: string | null = null;
  try {
    const promotion = await prisma.promotion.findUnique({
      where: { slug },
      select: { gameType: true, team: true },
    });
    gameType = promotion?.gameType ?? null;
    team = promotion?.team ?? null;
  } catch {
    // DB hiccup: nulls below make this URL 404, the game pages' client code
    // also surfaces errors on the API round-trip
  }

  // Unknown slug or a non-game promotion behind a vanity URL → real 404.
  // (Deliberately outside the try/catch: notFound() throws internally.)
  if (!gameType) notFound();

  const loginPath = (team ? teamToBrandSlug(team) : null) ?? undefined;

  if (gameType === "SLOT") {
    return <SlotPromotionPage slug={slug} loginPath={loginPath} />;
  }
  return <PromotionWheelPage loginPath={loginPath} />;
}
