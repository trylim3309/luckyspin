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
  const [user, setUser] = useState<{ username?: string; firstName?: string } | null>(null);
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
      .then((data) => {
        if (data.remaining !== undefined) {
          setRemainingSpins(typeof data.remaining === "number" ? data.remaining : null);
          setSpinType(data.spinType || "FIXED");
        }
      })
      .catch(() => {});
  }, [slug]);

  useEffect(() => {
    if (!slug) return;

    fetch("/api/auth/me")
      .then((res) => res.json())
      .then((data) => {
        if (data.user) {
          setUser(data.user);
        } else {
          window.location.href = loginPath;
          return Promise.reject("unauthenticated");
        }
      })
      .then(() => fetch(`/api/promotions/${encodeURIComponent(slug)}`, { credentials: "include" }))
      .then((res) => res.json())
      .then((data) => {
        if (data.error) {
          setPageError(data.error);
          setIsLoading(false);
          return;
        }
        setPromotion(data.promotion);
        setPrizes(data.promotion.prizes || []);
        setIsLoading(false);
        fetchRemaining();
      })
      .catch((e) => {
        if (e !== "unauthenticated") setPageError("Failed to load promotion");
        setIsLoading(false);
      });

  }, [slug, fetchRemaining]);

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
            href="/games"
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
        @keyframes btnglow  { 0%,100% { box-shadow: 0 6px 0 #92400E, 0 0 22px rgba(250,204,21,0.45); } 50% { box-shadow: 0 6px 0 #92400E, 0 0 46px rgba(250,204,21,0.85), 0 0 100px rgba(236,72,153,0.28); } }
        @keyframes shimmer  { 0% { transform: translateX(-130%); } 55%,100% { transform: translateX(360%); } }
        @keyframes popin    { 0% { transform: scale(0.6); opacity: 0; } 70% { transform: scale(1.08); } 100% { transform: scale(1); opacity: 1; } }
        @media (prefers-reduced-motion: reduce) { [style*="rayspin"], [style*="bokeh"], [style*="tw"], [style*="btnglow"], [style*="shimmer"] { animation: none !important; } }
      `}</style>

      {/* ── Festive stage backdrop ──────────────────────────────────── */}
      <div aria-hidden className="pointer-events-none absolute left-1/2 top-1/2 h-[150vmax] w-[150vmax] opacity-35 -translate-x-1/2 -translate-y-1/2"
        style={{
          background: "conic-gradient(from 0deg, transparent 0deg 8deg, rgba(250,204,21,0.18) 8deg 14deg, transparent 14deg 30deg, rgba(236,72,153,0.12) 30deg 36deg, transparent 36deg 60deg, rgba(250,204,21,0.18) 60deg 66deg, transparent 66deg 90deg, rgba(139,92,246,0.15) 90deg 96deg, transparent 96deg 120deg, rgba(250,204,21,0.18) 120deg 126deg, transparent 126deg 150deg, rgba(236,72,153,0.12) 150deg 156deg, transparent 156deg 180deg, rgba(250,204,21,0.18) 180deg 186deg, transparent 186deg 210deg, rgba(139,92,246,0.15) 210deg 216deg, transparent 216deg 240deg, rgba(250,204,21,0.18) 240deg 246deg, transparent 246deg 270deg, rgba(236,72,153,0.12) 270deg 276deg, transparent 276deg 300deg, rgba(250,204,21,0.18) 300deg 306deg, transparent 306deg 330deg, rgba(139,92,246,0.15) 330deg 336deg, transparent 336deg 360deg)",
          maskImage: "radial-gradient(circle at center, black 0%, transparent 60%)",
          WebkitMaskImage: "radial-gradient(circle at center, black 0%, transparent 60%)",
          animation: "rayspin 80s linear infinite",
        }}
      />
      <div aria-hidden className="pointer-events-none absolute -top-24 left-1/2 h-80 w-[40rem] -translate-x-1/2 rounded-full blur-3xl"
        style={{ background: "radial-gradient(ellipse, rgba(250,204,21,0.30) 0%, rgba(236,72,153,0.12) 55%, transparent 75%)" }}
      />
      <span aria-hidden className="pointer-events-none absolute rounded-full" style={{ left: "8%", top: "18%", width: 40, height: 40, background: "radial-gradient(circle at 32% 30%, #FDE047 0%, #D97706 55%, transparent 78%)", opacity: 0.5, filter: "blur(4px)", animation: "bokeh 6s ease-in-out infinite" }} />
      <span aria-hidden className="pointer-events-none absolute rounded-full" style={{ right: "9%", top: "30%", width: 30, height: 30, background: "radial-gradient(circle at 32% 30%, #F9A8D4 0%, #DB2777 55%, transparent 78%)", opacity: 0.45, filter: "blur(4px)", animation: "bokeh 7s 0.7s ease-in-out infinite" }} />
      <span aria-hidden className="pointer-events-none absolute rounded-full" style={{ left: "16%", bottom: "12%", width: 26, height: 26, background: "radial-gradient(circle at 32% 30%, #C4B5FD 0%, #7C3AED 55%, transparent 78%)", opacity: 0.45, filter: "blur(4px)", animation: "bokeh 7.5s 1.3s ease-in-out infinite" }} />
      <span aria-hidden className="pointer-events-none absolute rounded-full" style={{ right: "18%", bottom: "7%", width: 34, height: 34, background: "radial-gradient(circle at 32% 30%, #FDE047 0%, #F59E0B 55%, transparent 78%)", opacity: 0.45, filter: "blur(5px)", animation: "bokeh 6.8s 2s ease-in-out infinite" }} />
      <span aria-hidden className="absolute rounded-full bg-amber-100" style={{ left: "6%", top: "55%", width: 3, height: 3, opacity: 0.8, animation: "tw 2.8s ease-in-out infinite" }} />
      <span aria-hidden className="absolute rounded-full bg-white" style={{ right: "6%", top: "12%", width: 3, height: 3, opacity: 0.7, animation: "tw 3.3s 0.5s ease-in-out infinite" }} />
      <span aria-hidden className="absolute rounded-full bg-fuchsia-200" style={{ right: "22%", bottom: "30%", width: 3, height: 3, opacity: 0.7, animation: "tw 3s 1s ease-in-out infinite" }} />
      <span aria-hidden className="absolute rounded-full bg-white" style={{ left: "30%", top: "6%", width: 2, height: 2, opacity: 0.6, animation: "tw 2.4s 1.4s ease-in-out infinite" }} />
      <div aria-hidden className="pointer-events-none absolute inset-0" style={{ background: "radial-gradient(ellipse at center, transparent 42%, rgba(6,1,16,0.8) 100%)" }} />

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
                    {promotion.team} • {lastResultDate || "Good luck today!"}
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
          <Link
            href="/games"
            className="ml-2 flex-shrink-0 px-3 sm:px-4 py-2 rounded-full bg-white/10 backdrop-blur-md border border-white/20 text-xs sm:text-sm font-semibold text-white hover:bg-white/20 transition-colors"
          >
            ← Games
          </Link>
        </div>
      </header>

      {/* Promotion banner */}
      <div className="relative z-10 px-4 pt-1 pb-2 text-center">
        <h1 className="text-lg sm:text-2xl font-black text-transparent bg-clip-text bg-gradient-to-r from-yellow-400 via-amber-300 to-yellow-500 drop-shadow-[0_2px_12px_rgba(250,204,21,0.35)]">
          🎉 {promotion.title}
        </h1>
        {promotion.description && (
          <p className="mt-1 text-xs sm:text-sm text-white/60 max-w-md mx-auto">{promotion.description}</p>
        )}
      </div>

      {/* Main Wheel Area */}
      <main className="relative z-10 flex-1 flex flex-col items-center justify-center px-4 py-6">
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

        <button
          className="relative mt-5 sm:mt-8 overflow-hidden px-12 sm:px-24 py-3.5 sm:py-5 text-white text-xl sm:text-2xl font-black rounded-full transition-all duration-200 hover:scale-[1.04] active:scale-95 disabled:opacity-50 disabled:hover:scale-100 disabled:cursor-not-allowed tracking-wide"
          style={{
            background: "linear-gradient(135deg, #FDE047 0%, #F59E0B 55%, #EC4899 135%)",
            boxShadow: "0 6px 0 #92400E, 0 14px 34px -6px rgba(245,158,11,0.55)",
            animation: isSpinning || remainingSpins === 0 ? undefined : "btnglow 2.4s ease-in-out infinite",
          }}
          onClick={handleSpin}
          disabled={isSpinning || remainingSpins === 0}
        >
          {!isSpinning && remainingSpins !== 0 && (
            <span
              aria-hidden
              className="pointer-events-none absolute inset-y-0 -left-1/3 w-1/4 bg-gradient-to-r from-transparent via-white/60 to-transparent"
              style={{ animation: "shimmer 3s ease-in-out infinite" }}
            />
          )}
          {isSpinning ? (
            <span className="flex items-center gap-3">
              <span className="text-2xl">🎰</span>
              SPINNING…
            </span>
          ) : remainingSpins === 0 ? (
            "NO SPINS LEFT 😢"
          ) : (
            "SPIN NOW! 🎰"
          )}
        </button>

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
