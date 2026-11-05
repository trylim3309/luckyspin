"use client";

import { useState, useEffect } from "react";
import Link from "next/link";

interface Promotion {
  id: string;
  title: string;
  description: string | null;
  imageUrl: string | null;
  gameType: string | null;
  slug: string | null;
  team: string;
  startDate: string;
  endDate: string;
  _count: { prizes: number; spinResults: number };
}

const GAME_META: Record<string, { label: string; icon: string; gradient: string }> = {
  WHEEL: { label: "Lucky Wheel", icon: "🎰", gradient: "linear-gradient(135deg, #7C4DF1, #A78BF4)" },
};

export default function GamesPage() {
  const [promotions, setPromotions] = useState<Promotion[]>([]);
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
        // Game-bound accounts go straight to their game
        if (data.user.promotion?.slug) {
          window.location.replace(`/promo/${data.user.promotion.slug}`);
          return Promise.reject("redirected");
        }
      })
      .then(() => fetch("/api/promotions/active", { credentials: "include" }))
      .then((res) => res.json())
      .then((data) => {
        if (data.error) {
          setError(data.error);
        } else {
          setPromotions(data.promotions || []);
        }
        setIsLoading(false);
      })
      .catch((e) => {
        if (e !== "unauthenticated" && e !== "redirected") setError("Failed to load promotions");
        setIsLoading(false);
      });
  }, []);

  const fmtDate = (d: string) =>
    new Date(d).toLocaleDateString("en-US", { month: "short", day: "numeric" });

  if (isLoading) {
    return (
      <div className="min-h-screen bg-gradient-to-br from-purple-950 via-indigo-950 to-purple-950 flex items-center justify-center">
        <div className="animate-spin rounded-full h-16 w-16 border-4 border-yellow-500 border-t-transparent" />
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gradient-to-br from-purple-950 via-indigo-950 to-slate-900 flex flex-col">
      {/* Header */}
      <header className="relative z-10 py-4 px-4 flex items-center justify-between">
        <div className="flex items-center gap-3 px-4 py-2 rounded-full bg-white/10 backdrop-blur-sm border border-white/20">
          <div className="w-8 h-8 rounded-full bg-gradient-to-br from-yellow-400 to-amber-500 flex items-center justify-center">
            <span className="text-sm font-bold text-slate-900">
              {user?.username?.[0]?.toUpperCase() || "U"}
            </span>
          </div>
          <div className="flex flex-col">
            <span className="text-[11px] text-yellow-400 font-medium">{user?.team || ""}</span>
            <span className="text-sm font-bold text-white">{user?.username || user?.firstName}</span>
          </div>
        </div>
        <a
          href="/spin"
          className="px-4 py-2 rounded-full bg-white/10 backdrop-blur-sm border border-white/20 text-sm font-semibold text-white hover:bg-white/20 transition-colors"
        >
          Classic Spin →
        </a>
      </header>

      <main className="flex-1 flex flex-col items-center px-4 py-4">
        <h1 className="text-3xl sm:text-4xl font-black text-transparent bg-clip-text bg-gradient-to-r from-yellow-400 via-amber-300 to-yellow-500">
          Lucky Games
        </h1>
        <p className="mt-2 text-sm text-white/60">Games available for your team ({user?.team})</p>

        {error && (
          <div className="mt-6 px-5 py-3 rounded-xl bg-red-500/20 border border-red-400/40 text-red-200 text-sm">
            {error}
          </div>
        )}

        <div className="mt-8 w-full max-w-2xl grid grid-cols-1 sm:grid-cols-2 gap-4">
          {promotions.map((promo) => {
            const meta = GAME_META[promo.gameType || ""] || {
              label: "Lucky Game",
              icon: "🎲",
              gradient: "linear-gradient(135deg, #6B7280, #9CA3AF)",
            };
            return (
              <Link
                key={promo.id}
                href={`/promo/${promo.slug}`}
                className="group relative rounded-3xl border border-white/15 bg-white/5 backdrop-blur-sm p-5 overflow-hidden transition-all hover:border-yellow-400/50 hover:bg-white/10 hover:-translate-y-1"
              >
                {/* Game art */}
                <div
                  className="w-full h-28 rounded-2xl flex items-center justify-center text-5xl mb-4"
                  style={{
                    background: promo.imageUrl
                      ? undefined
                      : meta.gradient,
                  }}
                >
                  {promo.imageUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={promo.imageUrl}
                      alt={promo.title}
                      className="w-full h-full object-cover rounded-2xl"
                    />
                  ) : (
                    <span>{meta.icon}</span>
                  )}
                </div>

                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <h2 className="text-lg font-bold text-white truncate">{promo.title}</h2>
                    <p className="mt-0.5 text-[12px] text-white/50 line-clamp-2">
                      {promo.description || meta.label}
                    </p>
                  </div>
                  <span className="px-2.5 py-1 rounded-full text-[10.5px] font-bold bg-yellow-400/15 text-yellow-400 border border-yellow-400/30 flex-shrink-0">
                    {meta.label}
                  </span>
                </div>

                <div className="mt-4 flex items-center justify-between">
                  <span className="text-[11px] text-white/40">
                    {fmtDate(promo.startDate)} – {fmtDate(promo.endDate)}
                  </span>
                  <span className="px-4 py-1.5 rounded-full text-[12.5px] font-bold text-slate-900 bg-gradient-to-r from-yellow-400 to-amber-500 transition-transform group-hover:scale-105">
                    Play
                  </span>
                </div>
              </Link>
            );
          })}
        </div>

        {promotions.length === 0 && !error && (
          <div className="mt-12 text-center">
            <span className="text-5xl">🎲</span>
            <p className="mt-4 text-white/70 font-semibold">No games running for your team right now</p>
            <p className="mt-1 text-sm text-white/40">Check back soon — new lucky promotions are coming!</p>
          </div>
        )}
      </main>
    </div>
  );
}
