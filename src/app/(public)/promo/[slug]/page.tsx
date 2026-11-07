import GameDispatcher from "@/features/games/GameDispatcher";

export const dynamic = "force-dynamic";

/** Legacy game URL — shares the dispatcher with vanity URLs (/<slug>). */
export default async function PromoLegacyPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  return <GameDispatcher slug={slug} />;
}
