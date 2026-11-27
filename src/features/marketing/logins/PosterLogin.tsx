"use client";

import { ArrowUpRight, Play } from "lucide-react";
import type { TeamBrand } from "@/lib/team-brand";
import { useLoginSubmit } from "./useLoginSubmit";

/**
 * B88 design system — "poster": a full-bleed poster page. No card, no panel —
 * oversized display type on a deep emerald field, outline-only inputs, dark
 * pill button. Deliberately the boldest and flattest of the three systems.
 */
export default function PosterLogin({
  brand,
  fallbackLogo = "/logo.png",
}: {
  brand: TeamBrand;
  fallbackLogo?: string;
}) {
  const { username, setUsername, password, setPassword, isLoading, error, submit } = useLoginSubmit(brand.slug ? brand.team : null);
  const logoSrc = brand.logo || fallbackLogo;

  return (
    <div
      className="min-h-dvh text-white"
      style={{ background: "linear-gradient(160deg, #022C22 0%, #065F46 55%, #064E3B 100%)" }}
    >
      {/* giant watermark brand initial */}
      <span
        aria-hidden
        className="pointer-events-none fixed right-[-6rem] top-1/2 -translate-y-1/2 select-none font-black text-emerald-400/10"
        style={{ fontSize: "22rem", lineHeight: 1 }}
      >
        {brand.slug.replace(/[^a-z0-9]/g, "").slice(0, 2).toUpperCase()}8
      </span>

      <div className="relative z-10 mx-auto flex min-h-dvh max-w-md flex-col px-6 py-10">
        {/* top row */}
        <div className="flex items-center justify-between">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={logoSrc} alt={brand.name} className="h-14 w-14 rounded-2xl border border-white/15 bg-white/5 object-contain p-1.5" />
          <span className="rounded-full border border-emerald-300/30 bg-emerald-300/10 px-3 py-1 text-[10.5px] font-bold tracking-[0.18em] text-emerald-200">
            ● LIVE
          </span>
        </div>

        {/* display type */}
        <div className="mt-14">
          <p className="text-[12px] font-bold uppercase tracking-[0.4em] text-emerald-300/80">
            {brand.tagline}
          </p>
          <h1 className="mt-3 leading-[0.95]" style={{ fontSize: "clamp(3rem, 12vw, 4.5rem)" }}>
            PLAY
            <br />
            <span className="text-emerald-300">&amp; WIN</span>
          </h1>
          <p className="mt-4 max-w-xs text-[13.5px] leading-relaxed text-white/55">
            One spin is all it takes. Sign in with your Member ID and try tonight&apos;s draw.
          </p>
        </div>

        {/* panel-less form, pinned toward the bottom like a poster footer */}
        <form onSubmit={submit} className="mt-auto pt-12">
          {error && (
            <div role="alert" className="mb-3 rounded-xl border border-orange-300/25 bg-orange-300/10 px-3.5 py-2.5 text-[12.5px] font-medium text-orange-100">
              {error}
            </div>
          )}

          <input
            type="text"
            value={username}
            onChange={(e) => setUsername(e.target.value)}
            required
            autoComplete="username"
            placeholder="MEMBER ID"
            aria-label="Member ID"
            className="flex h-12 w-full border-0 border-b-2 border-white/25 bg-transparent px-0 pb-2 font-mono text-[15px] font-semibold uppercase tracking-widest text-white caret-emerald-300 outline-none transition placeholder:text-white/25 focus:border-emerald-300"
          />
          <input
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            required
            autoComplete="current-password"
            placeholder="PASSWORD"
            aria-label="Password"
            className="mt-7 h-12 w-full border-0 border-b-2 border-white/25 bg-transparent px-0 pb-2 font-mono text-[15px] font-semibold uppercase tracking-widest text-white caret-emerald-300 outline-none transition placeholder:text-white/25 focus:border-emerald-300"
          />

          <button
            type="submit"
            disabled={isLoading}
            className="mt-9 flex h-14 w-full items-center justify-center gap-3 rounded-full bg-slate-950 text-[15px] font-black tracking-wide text-emerald-300 shadow-[0_15px_40px_-12px_rgba(0,0,0,0.6)] transition-all hover:bg-slate-900 active:scale-[0.99] disabled:opacity-60"
          >
            {isLoading ? (
              <>
                <span className="h-4 w-4 animate-spin rounded-full border-2 border-emerald-300/30 border-t-emerald-300" />
                STARTING…
              </>
            ) : (
              <>
                <Play className="h-5 w-5 fill-emerald-300" />
                START PLAYING
                <ArrowUpRight className="h-4 w-4 text-emerald-300/70" />
              </>
            )}
          </button>

          <div className="mt-6 flex items-center justify-between text-[12px] text-white/40">
            <a href="#" className="underline-offset-2 hover:text-white/70 hover:underline">Reset password</a>
            <a href={brand.signupUrl} target="_blank" rel="noopener noreferrer" className="font-semibold text-emerald-200 underline-offset-2 hover:underline">
              Join {brand.name} →
            </a>
          </div>
        </form>
      </div>
    </div>
  );
}
