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
    <div className="min-h-dvh overflow-hidden text-white" style={{ background: "linear-gradient(180deg, #052036 0%, #0A4A73 55%, #04182B 100%)" }}>
      {/* ── Lucky-gaming animated backdrop ───────────────────────────── */}
      {/* Rotating ray wheel behind the fortune wheel */}
      <div
        aria-hidden
        className="pointer-events-none absolute left-1/2 top-[38%] h-[150vmax] w-[150vmax] -translate-x-1/2 -translate-y-1/2 opacity-30"
        style={{
          background:
            "conic-gradient(from 0deg, transparent 0deg 8deg, rgba(125,211,252,0.20) 8deg 14deg, transparent 14deg 30deg, rgba(250,204,21,0.18) 30deg 36deg, transparent 36deg 60deg, rgba(125,211,252,0.20) 60deg 66deg, transparent 66deg 90deg, rgba(250,204,21,0.18) 90deg 96deg, transparent 96deg 120deg, rgba(125,211,252,0.20) 120deg 126deg, transparent 126deg 150deg, rgba(250,204,21,0.18) 150deg 156deg, transparent 156deg 180deg, rgba(125,211,252,0.20) 180deg 186deg, transparent 186deg 210deg, rgba(250,204,21,0.18) 210deg 216deg, transparent 216deg 240deg, rgba(125,211,252,0.20) 240deg 246deg, transparent 246deg 270deg, rgba(250,204,21,0.18) 270deg 276deg, transparent 276deg 300deg, rgba(125,211,252,0.20) 300deg 306deg, transparent 306deg 330deg, rgba(250,204,21,0.18) 330deg 336deg, transparent 336deg 360deg)",
          maskImage: "radial-gradient(circle at center, black 0%, transparent 60%)",
          WebkitMaskImage: "radial-gradient(circle at center, black 0%, transparent 60%)",
          animation: "rayspin 70s linear infinite",
        }}
      />
      {/* Aurora glows */}
      <div
        aria-hidden
        className="pointer-events-none absolute -top-28 left-1/2 h-96 w-[40rem] -translate-x-1/2 rounded-full blur-3xl"
        style={{ background: "radial-gradient(ellipse, rgba(56,189,248,0.35) 0%, rgba(250,204,21,0.12) 55%, transparent 75%)" }}
      />
      <div
        aria-hidden
        className="pointer-events-none absolute right-[-6rem] top-[32%] h-80 w-80 rounded-full blur-3xl"
        style={{ background: "radial-gradient(circle, rgba(125,211,252,0.28) 0%, transparent 65%)" }}
      />
      <div
        aria-hidden
        className="pointer-events-none absolute left-[-6rem] top-[46%] h-72 w-72 rounded-full blur-3xl"
        style={{ background: "radial-gradient(circle, rgba(59,130,246,0.3) 0%, transparent 65%)" }}
      />
      {/* Drifting lucky orbs — gold coins + gem glints */}
      <span aria-hidden className="pointer-events-none absolute rounded-full" style={{ left: "10%", top: "24%", width: 42, height: 42, background: "radial-gradient(circle at 32% 30%, #FDE047 0%, #D97706 55%, transparent 78%)", opacity: 0.5, filter: "blur(4px)", animation: "bokeh 6s ease-in-out infinite" }} />
      <span aria-hidden className="pointer-events-none absolute rounded-full" style={{ right: "9%", top: "16%", width: 28, height: 28, background: "radial-gradient(circle at 32% 30%, #FDBA74 0%, #C2410C 55%, transparent 78%)", opacity: 0.45, filter: "blur(4px)", animation: "bokeh 7s 0.7s ease-in-out infinite" }} />
      <span aria-hidden className="pointer-events-none absolute rounded-full" style={{ left: "19%", bottom: "15%", width: 24, height: 24, background: "radial-gradient(circle at 32% 30%, #BAE6FD 0%, #0284C7 55%, transparent 78%)", opacity: 0.45, filter: "blur(4px)", animation: "bokeh 7.5s 1.4s ease-in-out infinite" }} />
      <span aria-hidden className="pointer-events-none absolute rounded-full" style={{ right: "20%", bottom: "10%", width: 38, height: 38, background: "radial-gradient(circle at 32% 30%, #FDE047 0%, #F59E0B 55%, transparent 78%)", opacity: 0.42, filter: "blur(5px)", animation: "bokeh 6.5s 2s ease-in-out infinite" }} />
      <span aria-hidden className="pointer-events-none absolute rounded-full" style={{ left: "44%", top: "7%", width: 18, height: 18, background: "radial-gradient(circle at 32% 30%, #E0F2FE 0%, #38BDF8 55%, transparent 78%)", opacity: 0.5, filter: "blur(3px)", animation: "bokeh 7.2s 1s ease-in-out infinite" }} />
      <span aria-hidden className="pointer-events-none absolute rounded-full" style={{ right: "34%", top: "30%", width: 16, height: 16, background: "radial-gradient(circle at 32% 30%, #FEF3C7 0%, #F59E0B 55%, transparent 78%)", opacity: 0.42, filter: "blur(3px)", animation: "bokeh 8s 2.6s ease-in-out infinite" }} />
      {/* Twinkle stars */}
      <span aria-hidden className="absolute rounded-full bg-sky-100" style={{ left: "6%", top: "12%", width: 3, height: 3, opacity: 0.8, animation: "tw 2.8s ease-in-out infinite" }} />
      <span aria-hidden className="absolute rounded-full bg-white" style={{ left: "90%", top: "52%", width: 3, height: 3, opacity: 0.7, animation: "tw 3.3s 0.5s ease-in-out infinite" }} />
      <span aria-hidden className="absolute rounded-full bg-cyan-100" style={{ left: "5%", bottom: "20%", width: 3, height: 3, opacity: 0.7, animation: "tw 3s 1s ease-in-out infinite" }} />
      <span aria-hidden className="absolute rounded-full bg-white" style={{ right: "4%", bottom: "34%", width: 2, height: 2, opacity: 0.6, animation: "tw 2.4s 1.4s ease-in-out infinite" }} />
      {/* Stage floor */}
      <div
        aria-hidden
        className="pointer-events-none absolute bottom-[-12rem] left-1/2 h-72 w-[44rem] -translate-x-1/2 rounded-full blur-3xl"
        style={{ background: "radial-gradient(ellipse, rgba(56,189,248,0.25) 0%, rgba(250,204,21,0.08) 55%, transparent 75%)" }}
      />
      {/* Vignette */}
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0"
        style={{ background: "radial-gradient(ellipse at center, transparent 42%, rgba(2,10,20,0.8) 100%)" }}
      />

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
          {error && (
            <div role="alert" className="mt-4 rounded-xl border border-rose-300/25 bg-rose-400/15 px-3.5 py-2.5 text-[12.5px] font-medium text-rose-100">
              {error}
            </div>
          )}

          <input
            type="text"
            aria-label="Username"
            value={username}
            onChange={(e) => setUsername(e.target.value)}
            required
            autoComplete="username"
            placeholder="e.g. sky_fan88"
            className="mt-1.5 h-12 w-full rounded-2xl border border-white/15 bg-white/10 px-4 text-[14px] font-medium text-white outline-none transition backdrop-blur-sm placeholder:text-white/35 focus:border-sky-300/60 focus:ring-2 focus:ring-sky-300/25"
          />

          <input
            type="password"
            aria-label="Password"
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
            className="relative mt-6 flex h-12 w-full overflow-hidden items-center justify-center gap-2.5 rounded-2xl text-[15.5px] font-black text-slate-950 transition-all hover:scale-[1.03] active:scale-[0.97] disabled:opacity-60"
            style={{
              background: "linear-gradient(135deg, #E0F2FE 0%, #38BDF8 45%, #0369A1 135%)",
              boxShadow: "0 5px 0 #075985, 0 0 24px rgba(56,189,248,0.55)",
              animation: "btnglow 2.4s ease-in-out infinite",
            }}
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
        @keyframes rayspin {
          from { transform: translate(-50%, -50%) rotate(0deg); }
          to   { transform: translate(-50%, -50%) rotate(360deg); }
        }
        @keyframes bokeh {
          0%, 100% { opacity: 0.25; transform: scale(0.9) translateY(0); }
          50%      { opacity: 0.55; transform: scale(1.08) translateY(-8px); }
        }
        @keyframes btnglow {
          0%, 100% {
            box-shadow: 0 5px 0 #075985, 0 0 18px rgba(56,189,248,0.45);
          }
          50% {
            box-shadow: 0 5px 0 #075985, 0 0 42px rgba(56,189,248,0.8), 0 0 90px rgba(250,204,21,0.25);
          }
        }
        @media (prefers-reduced-motion: reduce) {
          [style*="wheelspin"], [style*="shimmer"], [style*="tw"], [style*="rayspin"], [style*="bokeh"], [style*="btnglow"] { animation: none !important; }
        }
      `}</style>
    </div>
  );
}
