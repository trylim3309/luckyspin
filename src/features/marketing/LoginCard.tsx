"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowRight, Eye, EyeOff, Lock, User as UserIcon, ShieldCheck, Zap, Users } from "lucide-react";
import type { TeamBrand } from "@/lib/team-brand";

/**
 * The single login form — split-screen design.
 * Left: brand hero (game logo, tagline, glow) · Right: the form.
 * Mobile: hero stacks above the form. Themed per team brand (no global CSS needed).
 * Rendered by: /login (generic) and /login/<team-slug> (branded, with game logo).
 */
export default function LoginCard({
  brand,
  fallbackLogo = "/logo.png",
}: {
  brand: TeamBrand;
  fallbackLogo?: string;
}) {
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [rememberMe, setRememberMe] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const router = useRouter();

  const logoSrc = brand.logo || fallbackLogo;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsLoading(true);
    setError(null);

    if (!username.trim() || !password) {
      setError("Please enter both username and password");
      setIsLoading(false);
      return;
    }

    try {
      const response = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username: username.trim(), password }),
        credentials: "include",
      });

      const data = await response.json();

      if (!response.ok) {
        setError(data.error || "Login failed");
        setIsLoading(false);
        return;
      }

      // Game-bound accounts land directly on their game
      router.push(data.redirectTo || "/games");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Login failed");
      setIsLoading(false);
    }
  };

  return (
    <div className="flex min-h-dvh flex-col bg-[#0B0714] text-white lg:grid lg:grid-cols-[1.05fr_1fr]">
      {/* ── Brand hero ─────────────────────────────────────────────── */}
      <section
        className="relative flex flex-col items-center justify-center overflow-hidden border-b border-white/10 px-6 py-10 lg:min-h-dvh lg:border-b-0 lg:border-r lg:border-white/10 lg:py-0"
        aria-label={`${brand.name}`}
      >
        {/* Ambient glows in the team's accent */}
        <div
          aria-hidden
          className="pointer-events-none absolute -top-32 left-1/2 h-[26rem] w-[26rem] -translate-x-1/2 rounded-full blur-3xl lg:opacity-30"
          style={{ background: `radial-gradient(circle, ${brand.glowA} 0%, transparent 65%)` }}
        />
        <div
          aria-hidden
          className="pointer-events-none absolute bottom-0 left-10 h-80 w-80 rounded-full blur-3xl lg:opacity-25"
          style={{ background: `radial-gradient(circle, ${brand.glowB} 0%, transparent 65%)` }}
        />
        {/* Sparkle dust */}
        <span aria-hidden className="absolute left-8 top-10 text-lg opacity-40">✦</span>
        <span aria-hidden className="absolute right-10 top-1/3 text-sm opacity-30">✧</span>
        <span aria-hidden className="absolute bottom-1/4 right-6 text-xl opacity-25">✦</span>

        {/* Logo (data URIs come from the team's live game, so use a plain img) */}
        <div className="relative z-10 h-24 w-52 sm:h-28 sm:w-64 lg:h-40 lg:w-96">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={logoSrc}
            alt={brand.name}
            className="h-full w-full object-contain drop-shadow-[0_10px_35px_rgba(0,0,0,0.55)]"
          />
        </div>

        <p
          className="relative z-10 mt-6 text-[11px] sm:text-xs font-bold tracking-[0.3em] lg:tracking-[0.42em]"
          style={{ color: brand.accent }}
        >
          {brand.tagline}
        </p>
        <p className="relative z-10 mt-3 max-w-xs text-center text-sm text-white/55 lg:text-[15px]">
          Win real rewards — instant payouts, every single day.
        </p>

        <div className="relative z-10 mt-8 hidden flex-wrap items-center justify-center gap-2 lg:flex">
          {[
            { icon: Zap, label: "Instant payout" },
            { icon: ShieldCheck, label: "Secure account" },
            { icon: Users, label: "Thousands of winners" },
          ].map(({ icon: Icon, label }) => (
            <span
              key={label}
              className="inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-white/[0.05] px-3 py-1.5 text-[11.5px] font-medium text-white/70 backdrop-blur-sm"
            >
              <Icon className="h-3.5 w-3.5" style={{ color: brand.accent }} />
              {label}
            </span>
          ))}
        </div>
      </section>

      {/* ── Form panel ─────────────────────────────────────────────── */}
      <section
        className="relative flex flex-1 items-center justify-center bg-[#FAFAFC] px-5 py-10 sm:px-8 lg:min-h-dvh lg:px-12"
        aria-label="Sign in"
      >
        <div className="w-full max-w-sm">
          <p className="text-[12px] font-bold uppercase tracking-[0.18em] text-[#9CA3AF]">
            {brand.name}
          </p>
          <h1 className="mt-1.5 text-[26px] font-black tracking-tight text-[#1A1D27] sm:text-3xl">
            Member sign in
          </h1>
          <p className="mt-1.5 text-[13.5px] text-[#6B7280]">
            Sign in to enter today&apos;s game. Only {brand.slug ? brand.name : "team"} members can play.
          </p>

          {/* Error */}
          {error && (
            <div
              role="alert"
              className="mt-5 flex items-start gap-2.5 rounded-xl border border-red-200 bg-red-50 px-3.5 py-3 text-[12.5px] font-medium text-[#C43E3E]"
            >
              <span className="mt-0.5 grid h-4 w-4 shrink-0 place-items-center rounded-full bg-[#C43E3E] text-[10px] font-black text-white">
                !
              </span>
              <span>{error}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} className="mt-6 space-y-4" noValidate={false}>
            {/* Username */}
            <div className="space-y-1.5">
              <label htmlFor="login-username" className="text-[12.5px] font-semibold text-[#3A3F4E]">
                Username
              </label>
              <div className="flex h-12 items-center gap-2.5 rounded-xl border border-[#E5E7EF] bg-white px-3.5 focus-within:border-[#1A1D27]/40 focus-within:ring-2 focus-within:ring-[#1A1D27]/10 transition-shadow">
                <UserIcon className="h-5 w-5 text-[#B0B4C0]" aria-hidden />
                <input
                  id="login-username"
                  type="text"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  required
                  autoComplete="username"
                  placeholder="Enter your username"
                  className="h-full w-full border-0 bg-transparent text-[14px] font-medium text-[#1A1D27] outline-none placeholder:text-[#B0B4C0]"
                />
              </div>
            </div>

            {/* Password */}
            <div className="space-y-1.5">
              <label htmlFor="login-password" className="text-[12.5px] font-semibold text-[#3A3F4E]">
                Password
              </label>
              <div className="flex h-12 items-center gap-2.5 rounded-xl border border-[#E5E7EF] bg-white px-3.5 focus-within:border-[#1A1D27]/40 focus-within:ring-2 focus-within:ring-[#1A1D27]/10 transition-shadow">
                <Lock className="h-5 w-5 text-[#B0B4C0]" aria-hidden />
                <input
                  id="login-password"
                  type={showPassword ? "text" : "password"}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  required
                  autoComplete="current-password"
                  placeholder="Enter your password"
                  className="h-full w-full min-w-0 border-0 bg-transparent text-[14px] font-medium text-[#1A1D27] outline-none placeholder:text-[#B0B4C0]"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  aria-label={showPassword ? "Hide password" : "Show password"}
                  className="shrink-0 text-[#B0B4C0] transition-colors hover:text-[#6B7280]"
                >
                  {showPassword ? <EyeOff className="h-5 w-5" /> : <Eye className="h-5 w-5" />}
                </button>
              </div>
            </div>

            {/* Options */}
            <div className="flex items-center justify-between pt-0.5">
              <label className="inline-flex cursor-pointer select-none items-center gap-2 text-[12.5px] font-medium text-[#6B7280]">
                <input
                  type="checkbox"
                  checked={rememberMe}
                  onChange={(e) => setRememberMe(e.target.checked)}
                  className="h-4 w-4 rounded border-[#D1D5DB] accent-[#1A1D27]"
                />
                Remember me
              </label>
              <a href="#" className="text-[12.5px] font-semibold text-[#4B5563] underline-offset-2 hover:underline">
                Forgot password?
              </a>
            </div>

            {/* Submit */}
            <button
              type="submit"
              disabled={isLoading}
              className="mt-1 flex h-12 w-full items-center justify-center gap-2 rounded-xl text-[15px] font-extrabold text-slate-950 shadow-md transition-all hover:brightness-105 hover:shadow-lg active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-60"
              style={{ background: `linear-gradient(135deg, ${brand.accent} 0%, ${brand.accent2} 100%)` }}
            >
              {isLoading ? (
                <>
                  <span className="h-4 w-4 animate-spin rounded-full border-2 border-slate-900/30 border-t-slate-900" />
                  Signing in…
                </>
              ) : (
                <>
                  Sign in
                  <ArrowRight className="h-5 w-5" />
                </>
              )}
            </button>
          </form>

          <p className="mt-6 text-center text-[12.5px] text-[#6B7280]">
            New here?{" "}
            <a
              href={brand.signupUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="font-semibold text-[#1A1D27] underline-offset-2 hover:underline"
            >
              Create an account
            </a>
          </p>
        </div>
      </section>
    </div>
  );
}
