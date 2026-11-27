"use client";

import { Gem, Sparkles } from "lucide-react";
import type { TeamBrand } from "@/lib/team-brand";
import { useLoginSubmit } from "./useLoginSubmit";

/**
 * SKY24 design system — "scene": a full-viewport immersive sky (light beams,
 * bokeh, drifting glow) with a single floating glass card. Wording and rhythm
 * deliberately differ from the other teams' logins.
 */
export default function SceneLogin({
  brand,
  fallbackLogo = "/logo.png",
}: {
  brand: TeamBrand;
  fallbackLogo?: string;
}) {
  const { username, setUsername, password, setPassword, isLoading, error, submit } = useLoginSubmit(brand.slug ? brand.team : null);
  const logoSrc = brand.logo || fallbackLogo;

  return (
    <div className="relative min-h-dvh overflow-hidden" style={{ background: "linear-gradient(180deg, #071B33 0%, #0B2A4A 45%, #04101F 100%)" }}>
      {/* light beams */}
      <div
        aria-hidden className="pointer-events-none absolute inset-0 opacity-70"
        style={{
          background:
            `conic-gradient(from 180deg at 50% -10%, transparent 40deg, ${brand.glowA} 70deg, transparent 100deg, ${brand.glowB} 150deg, transparent 190deg, ${brand.glowA} 250deg, transparent 290deg)`,
          filter: "blur(2px)",
        }}
      />
      {/* bokeh */}
      <div aria-hidden className="pointer-events-none absolute -left-16 top-1/4 h-64 w-64 rounded-full blur-3xl opacity-40" style={{ background: brand.glowA }} />
      <div aria-hidden className="pointer-events-none absolute -right-20 top-1/2 h-80 w-80 rounded-full blur-3xl opacity-30" style={{ background: brand.glowB }} />
      <span aria-hidden className="absolute left-10 top-16 text-white/25">✧</span>
      <span aria-hidden className="absolute right-12 top-24 text-white/20">✦</span>
      <span aria-hidden className="absolute bottom-24 left-1/4 text-white/15">✧</span>

      <div className="relative z-10 mx-auto flex min-h-dvh max-w-md flex-col items-center justify-center px-5 py-12">
        {/* floating logo chip */}
        <div className="grid h-24 w-24 place-items-center rounded-3xl border border-white/15 bg-white/10 shadow-2xl backdrop-blur-xl">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={logoSrc} alt={brand.name} className="h-20 w-20 object-contain" />
        </div>
        <p className="mt-5 text-center text-[11px] font-semibold uppercase tracking-[0.35em] text-sky-200/80">
          {brand.tagline}
        </p>

        {/* glass card */}
        <form
          onSubmit={submit}
          className="mt-7 w-full rounded-[1.75rem] border border-white/15 bg-white/[0.08] p-6 sm:p-7 shadow-[0_25px_80px_-20px_rgba(2,132,199,0.45)] backdrop-blur-2xl"
        >
          <h1 className="flex items-center gap-2 text-xl font-bold tracking-tight text-white">
            <Gem className="h-5 w-5 text-sky-300" />
            Enter the game
          </h1>
          <p className="mt-1 text-[12.5px] text-white/55">Members only — good luck tonight.</p>

          {error && (
            <div role="alert" className="mt-4 rounded-xl border border-rose-300/25 bg-rose-400/15 px-3.5 py-2.5 text-[12.5px] font-medium text-rose-100">
              {error}
            </div>
          )}

          <label className="mt-5 block text-[12.5px] font-semibold text-white/70">
            Player ID
          </label>
          <input
            type="text"
            value={username}
            onChange={(e) => setUsername(e.target.value)}
            required
            autoComplete="username"
            placeholder="Your player ID"
            className="mt-1.5 h-12 w-full rounded-2xl border border-white/15 bg-white/10 px-4 text-[14px] font-medium text-white outline-none backdrop-blur-sm transition placeholder:text-white/35 focus:border-sky-300/50 focus:ring-2 focus:ring-sky-300/25"
          />

          <label className="mt-4 block text-[12.5px] font-semibold text-white/70">
            Passphrase
          </label>
          <input
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            required
            autoComplete="current-password"
            placeholder="••••••••"
            className="mt-1.5 h-12 w-full rounded-2xl border border-white/15 bg-white/10 px-4 text-[14px] font-medium text-white outline-none backdrop-blur-sm transition placeholder:text-white/35 focus:border-sky-300/50 focus:ring-2 focus:ring-sky-300/25"
          />

          <div className="mt-5 flex items-center justify-between text-[12px] text-white/45">
            <span className="inline-flex items-center gap-1.5">
              <Sparkles className="h-3.5 w-3.5 text-sky-300/80" /> Draws every night
            </span>
            <a href="#" className="font-medium text-white/60 underline-offset-2 hover:underline">Lost passphrase?</a>
          </div>

          <button
            type="submit"
            disabled={isLoading}
            className="mt-5 flex h-12 w-full items-center justify-center gap-2 rounded-2xl bg-white text-[15px] font-black text-slate-900 shadow-lg transition-all hover:bg-sky-50 active:scale-[0.99] disabled:opacity-60"
          >
            {isLoading ? (
              <>
                <span className="h-4 w-4 animate-spin rounded-full border-2 border-slate-900/25 border-t-slate-900" />
                Entering…
              </>
            ) : (
              "Enter now"
            )}
          </button>
        </form>

        <p className="mt-6 text-center text-[12px] text-white/40">
          First time?{" "}
          <a href={brand.signupUrl} target="_blank" rel="noopener noreferrer" className="font-semibold text-sky-200 underline-offset-2 hover:underline">
            Register here
          </a>
        </p>
      </div>
    </div>
  );
}
