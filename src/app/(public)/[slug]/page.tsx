import { notFound, redirect } from "next/navigation";
import { cookies } from "next/headers";
import GameDispatcher from "@/features/games/GameDispatcher";
import { TEAM_BRANDS } from "@/lib/team-brand";

// Live per-player view: never prerender (also keeps the build off the DB)
export const dynamic = "force-dynamic";

/**
 * Root-level fall-through for shareable URLs.
 *
 * Two kinds of vanity URLs live here, decided by what the name means:
 *  1. A TEAM name (king88, sky24, b88) → team shortcut: lands on the member
 *     login when signed out, or /games when already signed in.
 *  2. Everything else → a game's vanity slug (e.g. /newyear-gift).
 * Static routes (login, games, spin, admin, api, …) always win first.
 */
export default async function VanityGamePage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;

  const brand = TEAM_BRANDS[slug.toLowerCase()];
  if (brand) {
    const hasPlayerSession = Boolean((await cookies()).get(`spin_session_token_${slug.toLowerCase()}`)?.value);
    // Signed in to this team → land directly on its game (root routes the
    // signed-in player to their team's live game); signed out → its login.
    redirect(hasPlayerSession ? "/" : `/login/${brand.slug}`);
  }

  return <GameDispatcher slug={slug} />;
}
