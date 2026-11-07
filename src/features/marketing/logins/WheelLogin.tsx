"use client";

import { Ticket, Trophy } from "lucide-react";
import type { TeamBrand } from "@/lib/team-brand";
import { useLoginSubmit } from "./useLoginSubmit";

/**
 * SKY24 design system — "wheel": a login built around a spinning fortune
 * wheel (the Lucky Spin game itself). Sky-fresh background, playful copy,
 * big SPIN & GO button. Distinct layout/vocabulary from every other team.
 */
export default function WheelLogin({
  brand,
  fallbackLogo = "/logo.png",
}: {
  brand: TeamBrand;
  fallbackLogo?: string;
}) {
  const { username, setUsername, password, setPassword, isLoading, error, submit } = useLoginSubmit();
  const logoSrc = brand.logo || fallbackLogo;

  return (
    <div className="min-h-dvh overflow-hidden text-white" style={{ background: "linear-gradient(180deg, #06263F 0%, #0A4A73 50%, #06304D 100%)" }}>
      {/* Sky scene: sun glow + clouds + sparkle dust */}
      <div
        aria-hidden
        className="pointer-events-none absolute left-1/2 top-[38%] h-[34rem] w-[34rem] -translate-x-1/2 -translate-y-1/2 rounded-full blur-3xl opacity-60"
        style={{ background: "radial-gradient(circle, rgba(56,189,248,0.35) 0%, rgba(125,211,252,0.12) 45%, transparent 70%)" }}
      />
      <div aria-hidden className="pointer-events-none absolute -left-10 top-16 h-24 w-40 rounded-full bg-white/10 blur-2xl" />
      <div aria-hidden className="pointer-events-none absolute right-0 top-1/4 h-20 w-32 rounded-full bg-white/[0.07] blur-2xl" />
      <div aria-hidden className="pointer-events-none absolute -left-6 bottom-24 h-16 w-28 rounded-full bg-white/[0.06] blur-2xl" />
      <span aria-hidden className="absolute rounded-full bg-sky-200" style={{ left: "10%", top: "20%", width: 4, height: 4, opacity: 0.8, animation: "tw 2.8s ease-in-out infinite" }} />
      <span aria-hidden className="absolute rounded-full bg-white" style={{ right: "14%", top: "16%", width: 3, height: 3, opacity: 0.7, animation: "tw 3.3s 0.5s ease-in-out infinite" }} />
      <span aria-hidden className="absolute rounded-full bg-cyan-200" style={{ left: "84%", bottom: "22%", width: 4, height: 4, opacity: 0.7, animation: "tw 3s 1s ease-in-out infinite" }} />
      <span aria-hidden className="absolute rounded-full bg-white" style={{ left: "8%", bottom: "12%", width: 2, height: 2, opacity: 0.6, animation: "tw 2.4s 1.4s ease-in-out infinite" }} />

      <div className="relative z-10 mx-auto flex min-h-dvh max-w-md flex-col items-center justify-center px-5 py-10">
        {/* ── The wheel ─────────────────────────────────────────────── */}
        <div className="relative" style={{ width: 230, height: 230 }}>
          {/* pointer */}
          <span
            aria-hidden
            className="absolute left-1/2 top-[-6px] z-20 -translate-x-1/2"
            style={{
              width: 0, height: 0,
              borderLeft: "11px solid transparent",
              borderRight: "11px solid transparent",
              borderTop: "20px solid #FDE047",
              filter: "drop-shadow(0 2px 4px rgba(0,0,0,0.5))",
            }}
          />
          {/* wheel disc */}
          <div
            aria-hidden
            className="absolute inset-0 rounded-full border-[6px] border-white/25 shadow-[0_20px_60px_-15px_rgba(56,189,248,0.5),inset_0_0_30px_rgba(255,255,255,0.08)]"
            style={{
              background:
                "conic-gradient(#FDE047 0deg 45deg, #38BDF8 45deg 90deg, #F472B6 90deg 135deg, #34D399 135deg 180deg, #A78BFA 180deg 225deg, #FDE047 225deg 270deg, #38BDF8 270deg 315deg, #F472B6 315deg 360deg)",
              animation: "wheelspin 22s linear infinite",
            }}
          >
            {/* segment separators */}
            <div
              className="absolute inset-0 rounded-full"
              style={{
                background:
                  "repeating-conic-gradient(from 0deg, transparent 0deg 43.5deg, rgba(255,255,255,0.55) 43.5deg 45deg)",
              }}
            />
            {/* inner ring */}
            <div className="absolute inset-3 rounded-full border-2 border-white/15" />
          </div>
          {/* hub = the game logo, static while the wheel spins */}
          <div
            className="absolute left-1/2 top-1/2 z-10 grid h-[104px] w-[104px] -translate-x-1/2 -translate-y-1/2 place-items-center overflow-hidden rounded-full border-4 border-white/30 bg-slate-950 shadow-2xl"
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={logoSrc} alt={brand.name} className="h-full w-full object-contain p-2" />
          </div>
        </div>
        <span aria-hidden className="mt-2 rounded-full bg-black/30 border border-white/10 px-3 py-1 text-[10px] font-bold tracking-[0.25em] text-sky-200/90">
          SPINNING DAILY · WINNERS EVERY HOUR
        </span>

        {/* ── Form panel ────────────────────────────────────────────── */}
        <form
          onSubmit={submit}
          className="mt-6 w-full rounded-[1.8rem] border border-white/15 bg-white/[0.07] p-6 shadow-[0_25px_70px_-25px_rgba(2,132,199,0.6)] backdrop-blur-xl"
        >
          <h1 className="text-center text-[23px] font-black tracking-tight">
            Feeling lucky today? 🎯
          </h1>
          <p className="mt-1.5 text-center text-[12.5px] text-white/55">
            Sign in, take a spin and grab your prize — winners are announced every hour!
          </p>

          {error && (
            <div role="alert" className="mt-4 rounded-xl border border-rose-300/25 bg-rose-400/15 px-3.5 py-2.5 text-[12.5px] font-medium text-rose-100">
              {error}
            </div>
          )}

          <label className="mt-5 block text-[12.5px] font-semibold text-white/70">
            Your player ID
          </label>
          <input
            type="text"
            value={username}
            onChange={(e) => setUsername(e.target.value)}
            required
            autoComplete="username"
            placeholder="e.g. sky_fan88"
            className="mt-1.5 h-12 w-full rounded-2xl border border-white/15 bg-white/10 px-4 text-[14px] font-medium text-white outline-none transition backdrop-blur-sm placeholder:text-white/35 focus:border-sky-300/60 focus:ring-2 focus:ring-sky-300/25"
          />

          <label className="mt-4 block text-[12.5px] font-semibold text-white/70">
            Your password
          </label>
          <input
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            required
            autoComplete="current-password"
            placeholder="••••••••"
            className="mt-1.5 h-12 w-full rounded-2xl border border-white/15 bg-white/10 px-4 text-[14px] font-medium text-white outline-none transition backdrop-blur-sm placeholder:text-white/35 focus:border-sky-300/60 focus:ring-2 focus:ring-sky-300/25"
          />

          <button
            type="submit"
            disabled={isLoading}
            className="relative mt-6 flex h-12 w-full items-center justify-center gap-2.5 rounded-2xl text-[15.5px] font-black text-slate-950 shadow-lg transition-all hover:brightness-105 hover:scale-[1.015] active:scale-[0.98] disabled:opacity-60"
            style={{ background: "linear-gradient(135deg, #7DD3FC 0%, #0EA5E9 60%, #0284C7 130%)" }}
          >
            <span
              aria-hidden
              className="pointer-events-none absolute inset-y-0 -left-1/2 w-1/2 bg-gradient-to-r from-transparent via-white/50 to-transparent"
              style={{ animation: "shimmer 3.2s ease-in-out infinite" }}
            />
            {isLoading ? (
              <>
                <span className="h-5 w-5 animate-spin rounded-full border-2 border-slate-900/25 border-t-slate-900" />
                Spinning the wheel…
              </>
            ) : (
              <>
                SPIN &amp; GO
              </>
            )}
          </button>

          <div className="mt-4 flex items-center justify-between text-[12px] text-white/45">
            <span className="inline-flex items-center gap-1.5">
              <Trophy className="h-3.5 w-3.5 text-amber-300" /> Winner every hour!
            </span>
            <a href="#" className="font-medium text-white/60 underline-offset-2 hover:underline">
              Forgot password?
            </a>
          </div>
        </form>

        <p className="mt-6 inline-flex items-center gap-1.5 text-center text-[12px] text-white/40">
          <Ticket className="h-3.5 w-3.5 text-sky-300" />
          No ticket yet?{" "}
          <a href={brand.signupUrl} target="_blank" rel="noopener noreferrer" className="font-semibold text-sky-200 underline-offset-2 hover:underline">
            Get one free →
          </a>
        </p>
      </div>

      <style>{`
        @keyframes wheelspin {
          from { transform: rotate(0deg); }
          to   { transform: rotate(360deg); }
        }
        @keyframes shimmer {
          0%   { transform: translateX(-120%); }
          60%  { transform: translateX(340%); }
          100% { transform: translateX(340%); }
        }
        @keyframes tw {
          0%, 100% { opacity: 0.15; transform: scale(0.8); }
          50%      { opacity: 0.9; transform: scale(1.15); }
        }
        @media (prefers-reduced-motion: reduce) {
          [style*="wheelspin"], [style*="shimmer"], [style*="tw"] { animation: none !important; }
        }
      `}</style>
    </div>
  );
}
