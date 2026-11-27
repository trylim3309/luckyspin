import { notFound, redirect } from "next/navigation";
import { cookies } from "next/headers";
import { prisma } from "@/lib/prisma";
import { readPlayerSession, verifyEpoch } from "@/lib/player-session";
import { teamToBrandSlug } from "@/lib/team-brand";
import PromotionWheelPage from "@/features/games/wheel/PromotionWheelPage";
import SlotPromotionPage from "@/features/games/slot/SlotPromotionPage";

/**
 * Resolves a shareable game URL to its engine. Used by BOTH vanity URLs
 * (/<slug>) and the legacy /promo/[slug] path.
 *
 * The promotion decides which game renders AND which team's branded login
 * unauthenticated visitors are redirected to. Members-only: the game only
 * opens for a player whose server-verified session belongs to the game's
 * team (checked here, before any client JS — the client gating in the game
 * pages is only a backstop).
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

  const loginSlug = team ? teamToBrandSlug(team) : null;
  const loginPath = loginSlug ? `/login/${loginSlug}` : "/login";

  // Members only — verified BEFORE rendering (redirect must stay outside the
  // catch above; it throws and must not be swallowed)
  if (team) {
    const session = readPlayerSession(await cookies(), team);
    const user = session
      ? await prisma.user
          .findUnique({
            where: { id: session.userId },
            select: { team: true, isBlocked: true, sessionEpoch: true },
          })
          .catch(() => null)
      : null;
    const seated =
      !!user && !user.isBlocked && user.team === team && verifyEpoch(session?.tokenEpoch ?? null, user.sessionEpoch);
    if (!seated) redirect(loginPath);
  }

  if (gameType === "SLOT") {
    return <SlotPromotionPage slug={slug} loginPath={loginPath} />;
  }
  return <PromotionWheelPage loginPath={loginPath} />;
}
