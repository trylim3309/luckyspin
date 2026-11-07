"use client";

import { Coins, PartyPopper } from "lucide-react";
import type { TeamBrand } from "@/lib/team-brand";
import { useLoginSubmit } from "./useLoginSubmit";

/**
 * Win Slot design system — "slot": the sign-in card IS a slot-machine cabinet.
 * Three endlessly spinning reels sit above the form; playful casino wording;
 * big glowing SPIN button. Fun, modern, but the same auth flow underneath.
 */
export default function SlotLogin({
  brand,
  fallbackLogo = "/logo.png",
}: {
  brand: TeamBrand;
  fallbackLogo?: string;
}) {
  const { username, setUsername, password, setPassword, isLoading, error, submit } = useLoginSubmit();
  const logoSrc = brand.logo || fallbackLogo;

  const reels: string[][] = [
    ["🍒", "🍋", "💎", "🔔"],
    ["7️⃣", "💎", "🍀", "🔔"],
    ["🔔", "🍒", "7️⃣", "💎"],
  ];

  return (
    <div className="min-h-dvh overflow-hidden text-white" style={{ background: "linear-gradient(180deg, #1B0F38 0%, #150A2E 55%, #0B0518 100%)" }}>
      {/* ── Arcade backdrop ──────────────────────────────────────────── */}
      {/* Aurora glows behind everything */}
      <div
        aria-hidden
        className="pointer-events-none absolute -top-32 left-1/2 h-96 w-[42rem] -translate-x-1/2 rounded-full blur-3xl"
        style={{ background: "radial-gradient(ellipse, rgba(250,204,21,0.30) 0%, rgba(236,72,153,0.14) 55%, transparent 75%)" }}
      />
      <div
        aria-hidden
        className="pointer-events-none absolute right-[-6rem] top-[30%] h-80 w-80 rounded-full blur-3xl"
        style={{ background: "radial-gradient(circle, rgba(139,92,246,0.35) 0%, transparent 65%)" }}
      />
      <div
        aria-hidden
        className="pointer-events-none absolute left-[-6rem] top-[42%] h-72 w-72 rounded-full blur-3xl"
        style={{ background: "radial-gradient(circle, rgba(236,72,153,0.28) 0%, transparent 65%)" }}
      />
      {/* Dotted casino texture across the whole page */}
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0"
        style={{
          backgroundImage: "radial-gradient(rgba(255,255,255,0.07) 1px, transparent 1.5px)",
          backgroundSize: "26px 26px",
          maskImage: "radial-gradient(ellipse at center, black 35%, transparent 85%)",
          WebkitMaskImage: "radial-gradient(ellipse at center, black 35%, transparent 85%)",
        }}
      />
      {/* Glowing coin bokeh — warm orbs of varied size */}
      <span
        aria-hidden
        className="pointer-events-none absolute rounded-full"
        style={{ left: "9%", top: "22%", width: 46, height: 46, background: "radial-gradient(circle at 32% 30%, #FDE047 0%, #D97706 55%, transparent 78%)", opacity: 0.5, filter: "blur(5px)", animation: "bokeh 6s ease-in-out infinite" }}
      />
      <span
        aria-hidden
        className="pointer-events-none absolute rounded-full"
        style={{ right: "10%", top: "14%", width: 30, height: 30, background: "radial-gradient(circle at 32% 30%, #FDBA74 0%, #C2410C 55%, transparent 78%)", opacity: 0.45, filter: "blur(4px)", animation: "bokeh 7s 0.8s ease-in-out infinite" }}
      />
      <span
        aria-hidden
        className="pointer-events-none absolute rounded-full"
        style={{ left: "20%", bottom: "16%", width: 24, height: 24, background: "radial-gradient(circle at 32% 30%, #FBCFE8 0%, #DB2777 55%, transparent 78%)", opacity: 0.4, filter: "blur(4px)", animation: "bokeh 8s 1.6s ease-in-out infinite" }}
      />
      <span
        aria-hidden
        className="pointer-events-none absolute rounded-full"
        style={{ right: "22%", bottom: "9%", width: 40, height: 40, background: "radial-gradient(circle at 32% 30%, #C4B5FD 0%, #7C3AED 55%, transparent 78%)", opacity: 0.42, filter: "blur(5px)", animation: "bokeh 6.5s 2.2s ease-in-out infinite" }}
      />
      <span
        aria-hidden
        className="pointer-events-none absolute rounded-full"
        style={{ left: "42%", top: "8%", width: 18, height: 18, background: "radial-gradient(circle at 32% 30%, #FDE047 0%, #F59E0B 55%, transparent 78%)", opacity: 0.5, filter: "blur(3px)", animation: "bokeh 7.5s 1.1s ease-in-out infinite" }}
      />
      {/* Stage-floor light under the cabinet */}
      <div
        aria-hidden
        className="pointer-events-none absolute bottom-[-14rem] left-1/2 h-80 w-[46rem] -translate-x-1/2 rounded-full blur-3xl"
        style={{ background: "radial-gradient(ellipse, rgba(250,204,21,0.22) 0%, rgba(236,72,153,0.10) 55%, transparent 75%)" }}
      />
      {/* Vignette */}
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0"
        style={{ background: "radial-gradient(ellipse at center, transparent 40%, rgba(4,1,10,0.8) 100%)" }}
      />

      <div className="relative z-10 mx-auto flex min-h-dvh max-w-md flex-col items-center justify-center px-4 py-10">
        {/* logo plate */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={logoSrc} alt={brand.name} className="h-20 w-40 object-contain drop-shadow-[0_8px_24px_rgba(250,204,21,0.35)]" />
        <p className="mt-2.5 text-center text-[11px] font-bold uppercase tracking-[0.32em] text-amber-300">
          {brand.tagline}
        </p>

        {/* ── Slot cabinet ──────────────────────────────────────────── */}
        <form
          onSubmit={submit}
          className="mt-6 w-full rounded-[2.2rem] border-4 border-amber-300/80 bg-gradient-to-b from-[#241040] via-[#1B0C33] to-[#160B2E] p-5 sm:p-6 shadow-[0_0_60px_-10px_rgba(250,204,21,0.35),inset_0_2px_10px_rgba(255,255,255,0.08)]"
        >
          {/* Marquee bulbs */}
          <div className="mb-4 grid grid-cols-8 gap-2" aria-hidden>
            {Array.from({ length: 8 }).map((_, i) => (
              <span
                key={i}
                className="h-2 w-2 rounded-full bg-amber-300"
                style={{
                  boxShadow: "0 0 8px rgba(250,204,21,0.9)",
                  animation: `bulb 1.4s ${i * 0.175}s ease-in-out infinite alternate`,
                }}
              />
            ))}
          </div>

          {/* Jackpot reels (pure decoration) */}
          <div className="grid grid-cols-3 gap-2.5 rounded-2xl border-2 border-amber-200/50 bg-black/60 p-2.5">
            {reels.map((strip, i) => (
              <div
                key={i}
                className="relative h-16 sm:h-20 overflow-hidden rounded-xl border border-white/10 bg-white/[0.06]"
              >
                <div
                  className="flex flex-col items-center will-change-transform"
                  style={{
                    animation: `reelspin ${1.1 + i * 0.25}s linear infinite`,
                  }}
                >
                  {[...strip, ...strip].map((s, j) => (
                    <span key={j} className="grid h-16 sm:h-20 w-full place-items-center text-3xl sm:text-4xl">
                      {s}
                    </span>
                  ))}
                </div>
                {/* center highlight */}
                <span
                  aria-hidden
                  className="pointer-events-none absolute inset-x-0 bottom-[28%] h-[44%] rounded-lg border-2 border-amber-300/60"
                />
              </div>
            ))}
          </div>
          <p className="mt-2 text-center text-[10.5px] font-bold tracking-[0.3em] text-amber-300/90" aria-hidden>
            7 7 7 JACKPOT ZONE · 777
          </p>

          {/* Title */}
          <h1 className="mt-5 text-center text-[22px] font-black leading-tight">
            Ready to win, <span className="text-amber-300">{brand.name}</span> player?
          </h1>
          <p className="mt-1 text-center text-[12.5px] text-white/55">
            Sign in to pull the virtual lever 🍀 Free coins every day!
          </p>

          {error && (
            <div
              role="alert"
              className="mt-4 rounded-xl border border-rose-400/30 bg-rose-500/15 px-3.5 py-2.5 text-[12.5px] font-medium text-rose-100"
            >
              🎈 {error}
            </div>
          )}

          {/* Inputs */}
          <label className="mt-5 block text-[12.5px] font-semibold text-white/75">
            Your player name
          </label>
          <input
            type="text"
            value={username}
            onChange={(e) => setUsername(e.target.value)}
            required
            autoComplete="username"
            placeholder="e.g. lucky_player99"
            className="mt-1.5 h-12 w-full rounded-2xl border-2 border-white/15 bg-black/30 px-4 text-[14px] font-semibold text-white outline-none transition placeholder:font-normal placeholder:text-white/30 focus:border-amber-300/70 focus:ring-2 focus:ring-amber-300/20"
          />

          <label className="mt-4 block text-[12.5px] font-semibold text-white/75">
            Secret code
          </label>
          <input
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            required
            autoComplete="current-password"
            placeholder="••••••••"
            className="mt-1.5 h-12 w-full rounded-2xl border-2 border-white/15 bg-black/30 px-4 text-[14px] font-semibold text-white outline-none transition placeholder:text-white/30 focus:border-amber-300/70 focus:ring-2 focus:ring-amber-300/20"
          />

          {/* SPIN button */}
          <button
            type="submit"
            disabled={isLoading}
            className="mt-6 flex h-14 w-full items-center justify-center gap-2.5 rounded-2xl text-[16.5px] font-black text-slate-950 transition-all hover:brightness-105 hover:scale-[1.015] active:scale-[0.98] disabled:opacity-60"
            style={{
              background: "linear-gradient(135deg, #FDE047 0%, #F59E0B 55%, #FB7185 130%)",
              boxShadow: "0 6px 0 #92610a, 0 14px 30px -8px rgba(245,158,11,0.55)",
            }}
          >
            {isLoading ? (
              <>
                <span className="h-5 w-5 animate-spin rounded-full border-3 border-slate-900/30 border-t-slate-900" />
                SPINNING…
              </>
            ) : (
              <>
                <Coins className="h-5 w-5" />
                SPIN &amp; SIGN IN
              </>
            )}
          </button>

          <div className="mt-4 flex items-center justify-between text-[12px] text-white/45">
            <span className="inline-flex items-center gap-1.5">
              <PartyPopper className="h-3.5 w-3.5 text-amber-300" /> Daily bonus for members
            </span>
            <a href="#" className="font-medium text-white/60 underline-offset-2 hover:underline">
              Lost code?
            </a>
          </div>
        </form>

        <p className="mt-6 text-center text-[12px] text-white/40">
          New player?{" "}
          <a href={brand.signupUrl} target="_blank" rel="noopener noreferrer" className="font-semibold text-amber-300 underline-offset-2 hover:underline">
            Join the fun →
          </a>
        </p>
      </div>

      {/* Self-contained keyframes */}
      <style>{`
        @keyframes reelspin {
          from { transform: translateY(0); }
          to   { transform: translateY(-50%); }
        }
        @keyframes bulb {
          from { opacity: 0.25; }
          to   { opacity: 1; }
        }
        @keyframes bokeh {
          0%, 100% { opacity: 0.22; transform: scale(0.9) translateY(0); }
          50%      { opacity: 0.55; transform: scale(1.08) translateY(-8px); }
        }
        @media (prefers-reduced-motion: reduce) {
          [style*="reelspin"], [style*="bulb"], [style*="bokeh"] { animation: none !important; }
        }
      `}</style>
    </div>
  );
}
