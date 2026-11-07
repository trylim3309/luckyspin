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
    <div className="min-h-dvh overflow-hidden text-white" style={{ background: "#100823" }}>
      {/* ── Arcade stage backdrop ─────────────────────────────────────── */}
      {/* Ray wheel behind the cabinet — slow, cinematic spin */}
      <div
        aria-hidden
        className="pointer-events-none absolute left-1/2 top-1/2 h-[160vmax] w-[160vmax] -translate-x-1/2 -translate-y-1/2 opacity-35"
        style={{
          background:
            "conic-gradient(from 0deg, transparent 0deg 6deg, rgba(250,204,21,0.16) 6deg 12deg, transparent 12deg 24deg, rgba(236,72,153,0.09) 24deg 30deg, transparent 30deg 48deg, rgba(139,92,246,0.13) 48deg 54deg, transparent 54deg 72deg, rgba(250,204,21,0.16) 72deg 78deg, transparent 78deg 96deg, rgba(236,72,153,0.09) 96deg 102deg, transparent 102deg 120deg, rgba(250,204,21,0.16) 120deg 126deg, transparent 126deg 144deg, rgba(139,92,246,0.13) 144deg 150deg, transparent 150deg 168deg, rgba(250,204,21,0.16) 168deg 174deg, transparent 174deg 192deg, rgba(236,72,153,0.09) 192deg 198deg, transparent 198deg 216deg, rgba(139,92,246,0.13) 216deg 222deg, transparent 222deg 240deg, rgba(250,204,21,0.16) 240deg 246deg, transparent 246deg 264deg, rgba(236,72,153,0.09) 264deg 270deg, transparent 270deg 288deg, rgba(250,204,21,0.16) 288deg 294deg, transparent 294deg 312deg, rgba(139,92,246,0.13) 312deg 318deg, transparent 318deg 336deg, rgba(250,204,21,0.16) 336deg 342deg, transparent 342deg 360deg)",
          maskImage: "radial-gradient(circle at center, black 0%, transparent 62%)",
          WebkitMaskImage: "radial-gradient(circle at center, black 0%, transparent 62%)",
          animation: "raywheel 90s linear infinite",
        }}
      />
      {/* Spotlight behind the cabinet */}
      <div
        aria-hidden
        className="pointer-events-none absolute left-1/2 top-[52%] h-[46rem] w-[36rem] -translate-x-1/2 -translate-y-1/2 rounded-full blur-3xl opacity-40"
        style={{ background: "radial-gradient(ellipse, rgba(250,204,21,0.28) 0%, rgba(124,58,237,0.18) 45%, transparent 70%)" }}
      />
      {/* Soft colored corner glows */}
      <div
        aria-hidden
        className="pointer-events-none absolute -right-24 -top-24 h-96 w-96 rounded-full blur-3xl opacity-50"
        style={{ background: "radial-gradient(circle, rgba(236,72,153,0.22) 0%, transparent 65%)" }}
      />
      <div
        aria-hidden
        className="pointer-events-none absolute -left-24 bottom-0 h-96 w-96 rounded-full blur-3xl opacity-50"
        style={{ background: "radial-gradient(circle, rgba(124,58,237,0.28) 0%, transparent 65%)" }}
      />
      {/* Sparkle dust — clean dots, drifting */}
      <span aria-hidden className="absolute rounded-full bg-amber-200" style={{ left: "12%", top: "18%", width: 4, height: 4, opacity: 0.8, animation: "twinkle 2.6s ease-in-out infinite" }} />
      <span aria-hidden className="absolute rounded-full bg-fuchsia-200" style={{ left: "86%", top: "24%", width: 3, height: 3, opacity: 0.7, animation: "twinkle 3.4s 0.6s ease-in-out infinite" }} />
      <span aria-hidden className="absolute rounded-full bg-violet-200" style={{ left: "78%", bottom: "18%", width: 4, height: 4, opacity: 0.7, animation: "twinkle 3s 1.2s ease-in-out infinite" }} />
      <span aria-hidden className="absolute rounded-full bg-amber-100" style={{ left: "20%", bottom: "26%", width: 3, height: 3, opacity: 0.6, animation: "twinkle 3.8s 0.3s ease-in-out infinite" }} />
      <span aria-hidden className="absolute rounded-full bg-white" style={{ left: "64%", top: "10%", width: 2, height: 2, opacity: 0.6, animation: "twinkle 2.2s 0.9s ease-in-out infinite" }} />
      <span aria-hidden className="absolute rounded-full bg-white" style={{ left: "5%", top: "58%", width: 2, height: 2, opacity: 0.5, animation: "twinkle 2.9s 1.5s ease-in-out infinite" }} />
      {/* Vignette */}
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0"
        style={{ background: "radial-gradient(ellipse at center, transparent 45%, rgba(5,2,12,0.75) 100%)" }}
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
        @keyframes raywheel {
          from { transform: translate(-50%, -50%) rotate(0deg); }
          to   { transform: translate(-50%, -50%) rotate(360deg); }
        }
        @keyframes twinkle {
          0%, 100% { opacity: 0.15; transform: scale(0.8); }
          50%      { opacity: 0.9; transform: scale(1.15); }
        }
        @media (prefers-reduced-motion: reduce) {
          [style*="reelspin"], [style*="bulb"], [style*="raywheel"], [style*="twinkle"] { animation: none !important; }
        }
      `}</style>
    </div>
  );
}
