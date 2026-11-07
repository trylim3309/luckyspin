"use client";

import { useState, useEffect } from "react";
import Link from "next/link";
import { Clock, ChevronRight, Sparkles, Dices } from "lucide-react";

interface GamePromotion {
  id: string;
  title: string;
  description: string | null;
  imageUrl: string | null;
  gameType: string | null;
  slug: string | null;
  team: string;
  startDate: string;
  endDate: string;
  _count?: { prizes: number; spinResults: number };
}

const GAME_META: Record<string, { label: string; icon: string; gradient: string }> = {
  WHEEL: { label: "Lucky Wheel", icon: "🎰", gradient: "linear-gradient(135deg, #7C4DF1 0%, #A78BF4 100%)" },
  SLOT: { label: "Lucky Slot", icon: "🍒", gradient: "linear-gradient(135deg, #E11D48 0%, #FB7185 100%)" },
  PUZZLE: { label: "Puzzle", icon: "🧩", gradient: "linear-gradient(135deg, #065F46 0%, #34D399 100%)" },
};

const TEAM_DOT: Record<string, string> = {
  KING88: "#FBBF24",
  SKY24: "#38BDF8",
  B88: "#34D399",
};

export default function GamesPage() {
  const [promotions, setPromotions] = useState<GamePromotion[]>([]);
  const [upcoming, setUpcoming] = useState<GamePromotion[]>([]);
  const [user, setUser] = useState<{ username?: string; firstName?: string; team?: string } | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    fetch("/api/auth/me")
      .then((res) => res.json())
      .then((data) => {
        if (!data.user) {
          window.location.href = "/login";
          return Promise.reject("unauthenticated");
        }
        setUser(data.user);
      })
      .then(() => fetch("/api/promotions/active", { credentials: "include" }))
      .then((res) => res.json())
      .then((data) => {
        if (data.error) {
          setError(data.error);
        } else {
          setPromotions(data.promotions || []);
          setUpcoming(data.upcoming || []);
        }
        setIsLoading(false);
      })
      .catch((e) => {
        if (e !== "unauthenticated") setError("Failed to load promotions");
        setIsLoading(false);
      });
  }, []);

  const fmtDate = (d: string) =>
    new Date(d).toLocaleDateString("en-US", { month: "short", day: "numeric" });

  if (isLoading) {
    return (
      <div className="min-h-dvh bg-[#0B0714] flex items-center justify-center">
        <div className="animate-spin rounded-full h-14 w-14 border-4 border-amber-400/80 border-t-transparent" />
      </div>
    );
  }

  return (
    <div className="min-h-dvh text-white antialiased" style={{ background: "#0B0714" }}>
      {/* Ambient glows */}
      <div aria-hidden className="pointer-events-none fixed inset-0 overflow-hidden">
        <div
          className="absolute -top-40 -left-32 h-96 w-96 rounded-full opacity-25 blur-3xl"
          style={{ background: "radial-gradient(circle, #FBBF24 0%, transparent 65%)" }}
        />
        <div
          className="absolute top-1/3 -right-40 h-[28rem] w-[28rem] rounded-full opacity-20 blur-3xl"
          style={{ background: "radial-gradient(circle, #7C4DF1 0%, transparent 65%)" }}
        />
        <div
          className="absolute bottom-0 left-1/3 h-80 w-80 rounded-full opacity-15 blur-3xl"
          style={{ background: "radial-gradient(circle, #EC4899 0%, transparent 65%)" }}
        />
      </div>

      {/* Top bar */}
      <header className="sticky top-0 z-20 bg-[#0B0714]/70 backdrop-blur-xl border-b border-white/10">
        <div className="mx-auto flex max-w-5xl items-center justify-between gap-3 px-4 py-3">
          <div className="flex min-w-0 items-center gap-3 px-3 py-1.5 rounded-full bg-white/[0.06] border border-white/10">
            <div
              className="grid h-8 w-8 place-items-center rounded-full text-sm font-black text-slate-900 shrink-0"
              style={{ background: "linear-gradient(135deg, #FBBF24, #D97706)" }}
            >
              {(user?.username?.[0] || "U").toUpperCase()}
            </div>
            <div className="min-w-0 leading-tight">
              <span className="block text-xs font-bold truncate">{user?.username || "Player"}</span>
              <span className="flex items-center gap-1.5 text-[10.5px] text-white/55">
                <span
                  className="inline-block h-1.5 w-1.5 rounded-full"
                  style={{ background: TEAM_DOT[user?.team || ""] || "#A1A1AA" }}
                />
                {user?.team}
              </span>
            </div>
          </div>
          <span
            className="hidden sm:inline-flex items-center gap-1.5 rounded-full bg-white/[0.06] border border-white/10 px-3 py-1.5 text-[11px] font-semibold text-amber-300/90"
          >
            <Sparkles className="h-3.5 w-3.5" /> Members only
          </span>
        </div>
      </header>

      <main className="relative z-10 mx-auto flex max-w-5xl flex-col px-4 pb-16 pt-8 sm:pt-10">
        {/* Hero */}
        <section aria-labelledby="games-heading" className="text-center">
          <p className="text-sm text-white/55">
            Hello, <span className="font-semibold text-white">{user?.firstName || user?.username}</span> 👋
          </p>
          <h1
            id="games-heading"
            className="mt-2 bg-clip-text text-3xl font-black tracking-tight text-transparent sm:text-5xl"
            style={{ backgroundImage: "linear-gradient(135deg, #FDE68A 0%, #FBBF24 45%, #B45309 100%)" }}
          >
            Lucky Games
          </h1>
          <p className="mx-auto mt-3 max-w-md text-sm text-white/55 sm:text-[15px]">
            Exclusively for{" "}
            <span className="font-semibold" style={{ color: TEAM_DOT[user?.team || ""] || "#A1A1AA" }}>
              {user?.team}
            </span>{" "}
            members — win real rewards, instantly.
          </p>
        </section>

        {error && (
          <div className="mx-auto mt-8 max-w-md rounded-2xl border border-red-400/30 bg-red-500/15 px-5 py-3 text-center text-sm text-red-200">
            {error}
          </div>
        )}

        {/* Live games */}
        <section aria-label="Live games" className="mt-10 flex flex-wrap justify-center gap-5">
          {promotions.map((promo) => {
            const meta = GAME_META[promo.gameType || ""] || {
              label: "Lucky Game",
              icon: "🎲",
              gradient: "linear-gradient(135deg, #52525B 0%, #A1A1AA 100%)",
            };
            return (
              <Link
                key={promo.id}
                href={`/${promo.slug}`}
                className="group relative flex w-full flex-col overflow-hidden rounded-3xl border border-white/10 bg-white/[0.05] sm:w-[calc(50%-0.625rem)] lg:w-[356px] shadow-[0_10px_40px_-15px_rgba(0,0,0,0.7)] outline-none backdrop-blur-md transition-all duration-300 hover:-translate-y-1 hover:border-amber-300/40 hover:shadow-[0_20px_50px_-20px_rgba(251,191,36,0.35)] focus-visible:ring-2 focus-visible:ring-amber-300/60 active:translate-y-0"
              >
                {/* Art */}
                <div className="relative flex h-36 items-center justify-center overflow-hidden" style={{ background: meta.gradient }}>
                  {promo.imageUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={promo.imageUrl}
                      alt={`${promo.title} logo`}
                      className="h-full w-full object-contain p-3 drop-shadow-[0_6px_18px_rgba(0,0,0,0.45)] transition-transform duration-300 group-hover:scale-105"
                    />
                  ) : (
                    <span className="text-6xl drop-shadow-lg transition-transform duration-300 group-hover:scale-110">{meta.icon}</span>
                  )}
                  <span
                    className="absolute left-3 top-3 inline-flex items-center gap-1.5 rounded-full bg-black/45 px-2.5 py-1 text-[10px] font-bold tracking-wide text-emerald-300 backdrop-blur-sm border border-emerald-300/25"
                  >
                    <span className="relative flex h-1.5 w-1.5">
                      <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-75 motion-reduce:animate-none" />
                      <span className="relative inline-flex h-1.5 w-1.5 rounded-full bg-emerald-400" />
                    </span>
                    LIVE NOW
                  </span>
                  <span className="absolute right-3 top-3 rounded-full bg-black/45 px-2.5 py-1 text-[10px] font-bold tracking-wide text-white/85 backdrop-blur-sm border border-white/15">
                    {meta.label}
                  </span>
                </div>

                {/* Body */}
                <div className="flex flex-1 flex-col p-5">
                  <h2 className="text-lg font-bold leading-snug">{promo.title}</h2>
                  <p className="mt-1 line-clamp-2 min-h-[2.2em] text-[12.5px] leading-relaxed text-white/50">
                    {promo.description || meta.label}
                  </p>

                  <div className="mt-4 flex items-center justify-between text-[11px] text-white/40">
                    <span>
                      {fmtDate(promo.startDate)} – {fmtDate(promo.endDate)}
                    </span>
                    <span className="inline-flex items-center gap-0.5 font-semibold text-amber-300/90 transition-transform duration-300 group-hover:translate-x-0.5">
                      Play <ChevronRight className="h-3.5 w-3.5" />
                    </span>
                  </div>

                  <span
                    className="mt-3 grid h-11 place-items-center rounded-xl text-[15px] font-extrabold text-slate-950 shadow-lg transition-transform duration-300 group-hover:scale-[1.02] active:scale-[0.98]"
                    style={{ background: "linear-gradient(135deg, #FDE68A 0%, #F59E0B 100%)" }}
                  >
                    Play now
                  </span>
                </div>
              </Link>
            );
          })}
        </section>

        {/* Coming soon teasers (non-playable) */}
        {upcoming.length > 0 && (
          <section aria-label="Coming soon" className="mt-8">
            <h3 className="px-1 text-xs font-bold uppercase tracking-[0.2em] text-white/40">Coming soon</h3>
            <div className="mt-3 grid grid-cols-1 gap-4 sm:grid-cols-2">
              {upcoming.map((promo) => {
                const meta = GAME_META[promo.gameType || ""] || {
                  label: "Lucky Game",
                  icon: "🎲",
                  gradient: "linear-gradient(135deg, #3F3F46 0%, #71717A 100%)",
                };
                return (
                  <div
                    key={promo.id}
                    className="relative flex items-center gap-3 overflow-hidden rounded-2xl border border-white/10 bg-white/[0.04] p-3.5 backdrop-blur-md"
                    aria-label={`${promo.title} opens ${fmtDate(promo.startDate)}`}
                  >
                    <div
                      className="grid h-12 w-12 shrink-0 place-items-center rounded-xl text-2xl"
                      style={{ background: meta.gradient }}
                    >
                      {promo.imageUrl ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={promo.imageUrl} alt="" className="h-full w-full rounded-xl object-contain p-1" />
                      ) : (
                        meta.icon
                      )}
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-bold text-white/80">{promo.title}</p>
                      <p className="mt-0.5 inline-flex items-center gap-1 text-[11px] text-amber-300/80">
                        <Clock className="h-3 w-3" />
                        Opens {fmtDate(promo.startDate)}
                      </p>
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        )}

        {/* Empty state */}
        {promotions.length === 0 && upcoming.length === 0 && !error && (
          <div className="mx-auto mt-14 max-w-sm text-center">
            <div
              className="mx-auto grid h-20 w-20 place-items-center rounded-3xl border border-white/10 bg-white/[0.05]"
            >
              <Dices className="h-9 w-9 text-amber-300/80" />
            </div>
            <p className="mt-5 font-semibold text-white/75">No games running for {user?.team} right now</p>
            <p className="mt-1.5 text-sm text-white/40">Check back soon — new promotions are on the way.</p>
          </div>
        )}

        <p className="mt-16 text-center text-[10.5px] tracking-wide text-white/25">
          {user?.team ? `${user.team} · ` : ""}Lucky Games
        </p>
      </main>
    </div>
  );
}
