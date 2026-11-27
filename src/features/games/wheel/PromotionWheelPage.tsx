"use client";

import { useState, useEffect, useCallback, useRef } from "react";
import { useParams } from "next/navigation";
import Link from "next/link";
import { Wheel3D } from "@/features/games/wheel/Wheel3D";
import { PrizePopup } from "@/features/games/shared/PrizePopup";
import { Confetti } from "@/features/games/shared/Confetti";

interface Prize {
  id: string;
  name: string;
  color: string;
  type: string;
  value?: number;
  imageUrl?: string | null;
}

interface PromotionData {
  id: string;
  title: string;
  description: string | null;
  imageUrl: string | null;
  gameType: string | null;
  slug: string;
  team: string;
  endDate: string;
}

export default function PromotionGamePage({
  loginPath = "/login",
}: {
  /** Team-branded login the unauthenticated visitor is sent to */
  loginPath?: string;
} = {}) {
  const params = useParams<{ slug: string }>();
  const slug = params?.slug;

  const [promotion, setPromotion] = useState<PromotionData | null>(null);
  const [prizes, setPrizes] = useState<Prize[]>([]);
  const [pageError, setPageError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isSpinning, setIsSpinning] = useState(false);
  const [remainingSpins, setRemainingSpins] = useState<number | null>(null);
  const [spinType, setSpinType] = useState<string>("FIXED");
  const [targetSegment, setTargetSegment] = useState<number | undefined>(undefined);
  const [targetPrizeId, setTargetPrizeId] = useState<string | undefined>(undefined);
  const [user, setUser] = useState<{ id?: string; username?: string; firstName?: string } | null>(null);
  const [showPopup, setShowPopup] = useState(false);
  const [showConfetti, setShowConfetti] = useState(false);
  const [lastResult, setLastResult] = useState<{
    prize: Prize | null;
    isWin: boolean;
    message: string;
  } | null>(null);
  const [lastResultDate, setLastResultDate] = useState<string | null>(null);
  const lastResultRef = useRef(lastResult);

  useEffect(() => {
    lastResultRef.current = lastResult;
  }, [lastResult]);

  const fetchRemaining = useCallback(() => {
    fetch(`/api/spin/remaining?promotion=${encodeURIComponent(slug || "")}`, { credentials: "include" })
      .then((res) => res.json())
      .then((data) => { if (data?.error) { setRemainingSpins(0); return data; }
        return data; })
      .then((data) => {
        if (data.remaining !== undefined) {
          setRemainingSpins(typeof data.remaining === "number" ? data.remaining : null);
          setSpinType(data.spinType || "FIXED");
        }
      })
      .catch(() => {});
  }, [slug]);
  // poll the spin counter: admin-granted spins appear without a refresh

  useEffect(() => {
    const id = window.setInterval(fetchRemaining, 20000);
    const onVisible = () => { if (!document.hidden) fetchRemaining(); };
    window.addEventListener("focus", onVisible);
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      window.clearInterval(id);
      window.removeEventListener("focus", onVisible);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [fetchRemaining]);

  useEffect(() => {
    if (!slug) return;

    fetch(`/api/promotions/${encodeURIComponent(slug)}`, { credentials: "include" })
      .then((res) => res.json())
      .then((data) => {
        if (data.error) {
          if (data.error === "Not authenticated") {
            window.location.href = loginPath;
            return Promise.reject("unauthenticated");
          }
          setPageError(data.error);
          setIsLoading(false);
          return;
        }
        if (!data.user) {
          // Members only: no session for this game's team → this game's login
          window.location.href = loginPath;
          return Promise.reject("require-login");
        }
        setPromotion(data.promotion);
        setPrizes(data.promotion.prizes || []);
        setUser(data.user);
        setIsLoading(false);
        fetchRemaining();
      })
      .catch((e) => {
        if (e !== "unauthenticated" && e !== "require-login") setPageError("Failed to load promotion");
        setIsLoading(false);
      });

  }, [slug, fetchRemaining]);

  // Game-bound logout: ends THIS game's session and returns to this game's
  // own login — other teams' games in the same browser stay signed in.
  const handleLogout = useCallback(() => {
    fetch("/api/auth/logout", {
      method: "POST",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ userId: user?.id ?? null, team: promotion?.team ?? null }),
    }).catch(() => {}).finally(() => {
      window.location.href = loginPath;
    });
  }, [user?.id, promotion?.team, loginPath]);

  const handleSpin = useCallback(async () => {
    if (isSpinning || remainingSpins === 0 || prizes.length === 0) return;

    setLastResult(null);

    try {
      const res = await fetch("/api/spin", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ promotionSlug: slug }),
      });
      const data = await res.json();

      if (data.error || !data.success) {
        setIsSpinning(false);
        if (data.error === "Not authenticated") window.location.href = loginPath;
        else if (data.error.includes("another team"))
          setLastResult({ prize: null, isWin: false, message: "🎮 You cannot play on this page. Please use the login link you were given, or contact our support." });
        else alert(data.error || "Spin failed. Please try again.");
        return;
      }

      const result = {
        prize: data.result ? {
          id: data.result.prizeId,
          name: data.result.prizeName,
          color: data.result.prizeColor,
          type: data.result.prizeType,
          value: data.result.prizeValue,
          imageUrl: data.result.prizeImageUrl,
        } : null,
        isWin: data.result?.isWin || false,
        message: data.result?.message || "",
      };
      const now = new Date();
      const dateStr = now.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
      setLastResultDate(dateStr);
      setLastResult(result);
      lastResultRef.current = result;

      setTargetSegment(data.result?.segmentIndex ?? 0);
      setTargetPrizeId(data.result?.prizeId);
      setIsSpinning(true);
    } catch (error) {
      setIsSpinning(false);
      console.error("Spin error:", error);
    }
  }, [isSpinning, remainingSpins, prizes, slug]);

  const handleSpinEnd = useCallback(() => {
    setIsSpinning(false);
    const result = lastResultRef.current;
    if (result) {
      if (result.isWin) {
        setShowConfetti(true);
      }
      setShowPopup(true);
    }
    fetchRemaining();
  }, [fetchRemaining]);

  if (isLoading) {
    return (
      <div className="min-h-screen bg-gradient-to-br from-[#1B0F38] via-[#2B1358] to-[#150A2E] flex items-center justify-center">
        <div className="text-center">
          <div className="mx-auto h-16 w-16 rounded-full border-4 border-amber-400 border-t-transparent animate-spin" />
          <p className="mt-4 text-amber-300 font-bold animate-pulse">Spinning up the wheel…</p>
        </div>
      </div>
    );
  }

  if (pageError || !promotion) {
    return (
      <div className="min-h-screen bg-gradient-to-br from-purple-950 via-indigo-950 to-slate-900 flex items-center justify-center px-4">
        <div className="text-center max-w-sm">
          <span className="text-5xl">🎰</span>
          <p className="mt-4 text-xl font-bold text-white">{pageError || "Promotion not found"}</p>
          <Link
            href="/"
            className="mt-6 inline-block px-6 py-2.5 rounded-full text-sm font-bold text-slate-900 bg-gradient-to-r from-yellow-400 to-amber-500"
          >
            Back to games
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen relative overflow-hidden flex flex-col text-white" style={{ background: "linear-gradient(180deg, #22124A 0%, #2A1360 45%, #1B0F38 100%)" }}>
      <style>{`
        @keyframes rayspin  { from { transform: translate(-50%, -50%) rotate(0deg); } to { transform: translate(-50%, -50%) rotate(360deg); } }
        @keyframes bokeh    { 0%,100% { opacity: 0.25; transform: scale(0.92); } 50% { opacity: 0.6; transform: scale(1.08); } }
        @keyframes tw       { 0%,100% { opacity: 0.15; transform: scale(0.8); } 50% { opacity: 0.95; transform: scale(1.2); } }
        @keyframes btnglow  { 0%,100% { box-shadow: 0 6px 0 #05317E, 0 0 22px rgba(15,92,236,0.5); } 50% { box-shadow: 0 6px 0 #05317E, 0 0 46px rgba(77,148,255,0.85), 0 0 100px rgba(15,92,236,0.3); } }
        @keyframes btnroll  { 0%,100% { transform: scale(0.99); } 50% { transform: scale(1.012); } }
        @keyframes shimmer  { 0% { transform: translateX(-130%); } 55%,100% { transform: translateX(360%); } }
        @keyframes popin    { 0% { transform: scale(0.6); opacity: 0; } 70% { transform: scale(1.08); } 100% { transform: scale(1); opacity: 1; } }
        @media (prefers-reduced-motion: reduce) { [style*="rayspin"], [style*="bokeh"], [style*="tw"], [style*="btnglow"], [style*="shimmer"], [style*="btnroll"] { animation: none !important; } }
      `}</style>

      {/* ── Royal-blue casino stage (reference style) ────────────────── */}
      {/* deep blue base with a spotlight rising behind the wheel */}
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0"
        style={{ background: "linear-gradient(180deg, #0a3ab0 0%, #0f5cec 32%, #072f86 58%, #041650 80%, #020A24 100%)" }}
      />
      {/* bright spotlight cone behind the wheel */}
      <div
        aria-hidden
        className="pointer-events-none absolute left-1/2 top-[8%] h-[70vh] w-[92vw] -translate-x-1/2 rounded-full blur-3xl"
        style={{ background: "radial-gradient(ellipse, rgba(15,92,236,0.55) 0%, rgba(78,138,255,0.2) 45%, transparent 70%)" }}
      />
      {/* radiating light arcs (reference's glowing curved beams) */}
      <div
        aria-hidden
        className="pointer-events-none absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 rounded-full"
        style={{
          width: "160vmax", height: "160vmax",
          border: "3px solid rgba(253,230,160,0.22)",
          borderColor: "rgba(253,230,160,0.3) transparent transparent rgba(253,230,160,0.18)",
          transform: "translate(-50%, -50%) rotate(18deg)",
          animation: "rayspin 90s linear infinite reverse",
          WebkitMaskImage: "radial-gradient(circle, black 30%, transparent 58%)",
          maskImage: "radial-gradient(circle, black 30%, transparent 58%)",
        }}
      />
      <div
        aria-hidden
        className="pointer-events-none absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 rounded-full"
        style={{
          width: "120vmax", height: "120vmax",
          border: "2px solid rgba(120,160,255,0.35)",
          borderColor: "transparent rgba(160,195,255,0.5) transparent transparent",
          transform: "translate(-50%, -50%) rotate(140deg)",
          animation: "rayspin 120s linear infinite",
          WebkitMaskImage: "radial-gradient(circle, black 25%, transparent 55%)",
          maskImage: "radial-gradient(circle, black 25%, transparent 55%)",
        }}
      />
      {/* warm accents kept for the gold cabinet */}
      <span aria-hidden className="pointer-events-none absolute rounded-full" style={{ left: "8%", top: "18%", width: 40, height: 40, background: "radial-gradient(circle at 32% 30%, #FDE047 0%, #D97706 55%, transparent 78%)", opacity: 0.45, filter: "blur(4px)", animation: "bokeh 6s ease-in-out infinite" }} />
      <span aria-hidden className="pointer-events-none absolute rounded-full" style={{ right: "9%", top: "30%", width: 30, height: 30, background: "radial-gradient(circle at 32% 30%, #FDBA74 0%, #C2410C 55%, transparent 78%)", opacity: 0.4, filter: "blur(4px)", animation: "bokeh 7s 0.7s ease-in-out infinite" }} />
      <span aria-hidden className="pointer-events-none absolute rounded-full" style={{ left: "16%", bottom: "12%", width: 26, height: 26, background: "radial-gradient(circle at 32% 30%, #BAE6FD 0%, #0284C7 55%, transparent 78%)", opacity: 0.45, filter: "blur(4px)", animation: "bokeh 7.5s 1.3s ease-in-out infinite" }} />
      <span aria-hidden className="pointer-events-none absolute rounded-full" style={{ right: "18%", bottom: "7%", width: 34, height: 34, background: "radial-gradient(circle at 32% 30%, #FDE047 0%, #F59E0B 55%, transparent 78%)", opacity: 0.4, filter: "blur(5px)", animation: "bokeh 6.8s 2s ease-in-out infinite" }} />
      {/* sparkle dust */}
      <span aria-hidden className="absolute rounded-full bg-amber-100" style={{ left: "6%", top: "55%", width: 3, height: 3, opacity: 0.8, animation: "tw 2.8s ease-in-out infinite" }} />
      <span aria-hidden className="absolute rounded-full bg-white" style={{ right: "6%", top: "12%", width: 3, height: 3, opacity: 0.7, animation: "tw 3.3s 0.5s ease-in-out infinite" }} />
      <span aria-hidden className="absolute rounded-full bg-sky-200" style={{ right: "22%", bottom: "30%", width: 3, height: 3, opacity: 0.7, animation: "tw 3s 1s ease-in-out infinite" }} />
      <span aria-hidden className="absolute rounded-full bg-white" style={{ left: "30%", top: "6%", width: 2, height: 2, opacity: 0.6, animation: "tw 2.4s 1.4s ease-in-out infinite" }} />
      {/* glowing floor under the pedestal */}
      <div
        aria-hidden
        className="pointer-events-none absolute left-1/2 bottom-[6%] h-40 w-[130vw] max-w-none -translate-x-1/2 rounded-full blur-3xl"
        style={{ background: "radial-gradient(ellipse, rgba(15,92,236,0.38) 0%, rgba(253,224,71,0.12) 45%, transparent 72%)" }}
      />
      {/* vignette */}
      <div aria-hidden className="pointer-events-none absolute inset-0" style={{ background: "radial-gradient(ellipse at center, transparent 38%, rgba(2,8,18,0.82) 100%)" }} />

      {/* Header */}
      {/* Header */}
      <header className="relative z-50 py-2 px-3 sm:py-4 sm:px-4">
        <div className="flex items-center justify-between">
          <div className="flex-1 min-w-0">
            <div className="flex items-center justify-between px-3 py-1.5 sm:px-4 sm:py-2 rounded-full bg-white/10 backdrop-blur-md border border-white/20 max-w-md shadow-lg">
              <div className="flex items-center gap-2 sm:gap-3 min-w-0">
                <div className="w-7 h-7 sm:w-8 sm:h-8 rounded-full bg-gradient-to-br from-yellow-400 to-amber-500 flex items-center justify-center flex-shrink-0">
                  <span className="text-xs sm:text-sm font-bold text-slate-900">
                    {user?.username?.[0]?.toUpperCase() || "U"}
                  </span>
                </div>
                <div className="flex flex-col min-w-0">
                  <span className="text-[10px] sm:text-xs text-yellow-300 font-medium truncate">
                    {lastResultDate || "Good luck today!"}
                  </span>
                  <span className="text-sm sm:text-base font-bold text-white truncate">
                    {user?.username || promotion.title}
                  </span>
                </div>
              </div>
              <div className="flex items-center gap-1 sm:gap-2 px-2 sm:px-3 py-1 rounded-full bg-black/25 border border-white/10 flex-shrink-0">
                <span className="text-[10px] sm:text-xs text-white/60">
                  {spinType === "DAILY" ? "នេះថ្ងៃ" : "នៅសល់"}
                </span>
                <span className="text-base sm:text-lg font-bold text-yellow-300">
                  {remainingSpins === null ? "..." : remainingSpins}
                </span>
              </div>
            </div>
          </div>
          <button
            onClick={handleLogout}
            aria-label="Log out"
            title="Log out"
            className="flex-shrink-0 grid h-8 w-8 sm:h-9 sm:w-9 place-items-center rounded-full bg-white/10 backdrop-blur-md border border-white/20 text-white/80 hover:bg-white/20 hover:text-white transition-colors"
          >
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="h-4 w-4">
              <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
              <polyline points="16 17 21 12 16 7" />
              <line x1="21" x2="9" y1="12" y2="12" />
            </svg>
          </button>
        </div>
      </header>

      {/* Main Wheel Area */}
      <main className="relative z-10 flex-1 flex flex-col items-center justify-center px-4 pt-2 pb-5">
        {/* Glow ring behind the wheel */}
        <div className="relative py-2">
          <div
            aria-hidden
            className="pointer-events-none absolute left-1/2 top-1/2 h-[130%] w-[130%] -translate-x-1/2 -translate-y-1/2 rounded-full blur-2xl"
            style={{ background: "radial-gradient(circle, rgba(250,204,21,0.30) 0%, rgba(236,72,153,0.12) 55%, transparent 70%)", animation: "bokeh 5s ease-in-out infinite" }}
          />
          <Wheel3D
            prizes={prizes}
            isSpinning={isSpinning}
            onSpinStart={() => {}}
            onSpinEnd={handleSpinEnd}
            onSpinTrigger={handleSpin}
            targetSegment={targetSegment}
            targetPrizeId={targetPrizeId}
            wheelLogoUrl={promotion.imageUrl}
          />
        </div>

        <div className="relative mt-2 sm:mt-3">
        <button
          className="relative overflow-hidden px-12 sm:px-24 py-3.5 sm:py-5 text-white text-xl sm:text-2xl font-black rounded-full transition-all duration-200 hover:scale-[1.06] active:scale-[0.92] disabled:opacity-50 disabled:hover:scale-100 disabled:cursor-not-allowed tracking-wide"
          style={{
            background: "linear-gradient(135deg, #4D94FF 0%, #0f5cec 52%, #0842A8 100%)",
            boxShadow: "0 6px 0 #05317E, 0 14px 34px -6px rgba(15,92,236,0.6)",
            animation: isSpinning ? "btnroll 0.6s ease-in-out infinite" : remainingSpins === 0 ? undefined : "btnglow 2.6s ease-in-out infinite",
          }}
          onClick={handleSpin}
          disabled={isSpinning || remainingSpins === 0}
        >
          {isSpinning ? (
            "SPINNING…"
          ) : remainingSpins === 0 ? (
            "NO SPINS LEFT 😢"
          ) : (
            "បង្វិល"
          )}
        </button>
        </div>

        {lastResult && !showPopup && !isSpinning && (
          <div
            className="mt-6 px-8 py-3.5 rounded-2xl border-2 backdrop-blur-md"
            style={{
              background: lastResult.isWin ? "rgba(34, 197, 94, 0.25)" : "rgba(255, 255, 255, 0.08)",
              borderColor: lastResult.isWin ? "rgba(52, 211, 153, 0.6)" : "rgba(255, 255, 255, 0.2)",
              animation: "popin 0.35s ease-out",
            }}
          >
            <p className={`text-lg sm:text-xl font-bold text-center ${lastResult.isWin ? "text-emerald-300" : "text-white/85"}`}>
              {lastResult.isWin ? "🎊" : "🍀"} {lastResult.message}
            </p>
          </div>
        )}
      </main>

      <PrizePopup
        isOpen={showPopup}
        onClose={() => setShowPopup(false)}
        prize={lastResult?.prize || null}
        isWin={lastResult?.isWin || false}
      />

      <Confetti isActive={showConfetti} onComplete={() => setShowConfetti(false)} />
    </div>
  );
}
