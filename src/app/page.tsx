import { redirect } from "next/navigation";
import { cookies } from "next/headers";
import { readAllPlayerIds } from "@/lib/player-session";
import { prisma } from "@/lib/prisma";

// resolve the signed-in player's team -> live game
export const dynamic = "force-dynamic";

export default async function HomePage() {
  const userId = readAllPlayerIds(await cookies())[0]?.userId ?? null;
  if (userId) {
    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: { team: true },
    });
    if (user) {
      const now = new Date();
      const game = await prisma.promotion.findFirst({
        where: {
          gameType: { not: null },
          team: user.team,
          isActive: true,
          isClosed: false,
          startDate: { lte: now },
          endDate: { gte: now },
        },
        orderBy: { createdAt: "desc" },
        select: { slug: true },
      });
      if (game) redirect(`/${game.slug}`);
    }
  }
  redirect("/games");
}
