import { notFound, redirect } from "next/navigation";
import { cookies } from "next/headers";
import { prisma } from "@/lib/prisma";
import { readPlayerIdForTeam } from "@/lib/player-session";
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
 *
 * Friendly redirect: a signed-in player opening ANOTHER team's game URL is
 * bounced straight to their own live game (old shared links never error).
 */
export default async function GameDispatcher({ slug }: { slug: string }) {
  let gameType: string | null = null;
  let team: string | null = null;
  let isActive = true;
  let inWindow = true;
  try {
    const promotion = await prisma.promotion.findUnique({
      where: { slug },
      select: { gameType: true, team: true, isActive: true, startDate: true, endDate: true },
    });
    gameType = promotion?.gameType ?? null;
    team = promotion?.team ?? null;
    isActive = promotion?.isActive ?? false;
    if (promotion) {
      const now = Date.now();
      inWindow =
        new Date(promotion.startDate).getTime() <= now &&
        new Date(promotion.endDate).getTime() >= now;
    }
  } catch {
    // DB hiccup: nulls below make this URL 404, the game pages' client code
    // also surfaces errors on the API round-trip
  }

  // Unknown slug, non-game promotion, or an inactive game (e.g. "coming
  // soon") → real 404. (Deliberately outside the try/catch: notFound() throws.)
  if (!gameType || !isActive || !inWindow) notFound();

  const loginPath = (team ? teamToBrandSlug(team) : null) ?? undefined;

  // ── Friendly cross-team redirect ───────────────────────────────────
  // Only for signed-in players whose team doesn't own THIS promotion.
  try {
    const userId = readPlayerIdForTeam(await cookies(), team);
    if (userId && team) {
      const player = await prisma.user.findUnique({
        where: { id: userId },
        select: { team: true, isBlocked: true },
      });
      if (player && !player.isBlocked && player.team !== team) {
        const now = new Date();
        const ownGame = await prisma.promotion.findFirst({
          where: {
            gameType: { not: null },
            team: player.team,
            isActive: true,
            isClosed: false,
            startDate: { lte: now },
            endDate: { gte: now },
          },
          orderBy: { createdAt: "desc" },
          select: { slug: true },
        });
        redirect(ownGame ? `/${ownGame.slug}` : "/games");
      }
    }
  } catch (e) {
    if (e instanceof Error && (e as Error & { digest?: string }).digest?.includes("NEXT_REDIRECT")) throw e;
    // DB hiccup → fall through and render the page; the spin API remains
    // the final team-guard anyway.
  }

  if (gameType === "SLOT") {
    return <SlotPromotionPage slug={slug} loginPath={loginPath} />;
  }
  return <PromotionWheelPage loginPath={loginPath} />;
}
