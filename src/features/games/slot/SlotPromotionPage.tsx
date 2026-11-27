"use client";

import { useState, useEffect, useCallback, useRef } from "react";
import Link from "next/link";
import { SlotMachine } from "@/features/games/slot/SlotMachine";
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

interface PendingSpin {
  prizeId: string | undefined;
  isWin: boolean;
}

export default function SlotPromotionPage({
  slug,
  loginPath = "/login",
}: {
  slug: string;
  /** Team-branded login the unauthenticated visitor is sent to */
  loginPath?: string;
}) {
  const [promotion, setPromotion] = useState<PromotionData | null>(null);
  const [prizes, setPrizes] = useState<Prize[]>([]);
  const [pageError, setPageError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isSpinning, setIsSpinning] = useState(false);
  const [remainingSpins, setRemainingSpins] = useState<number | null>(null);
  const [spinType, setSpinType] = useState<string>("FIXED");
  const [pending, setPending] = useState<PendingSpin | null>(null);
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
    fetch(`/api/spin/remaining?promotion=${encodeURIComponent(slug)}`, { credentials: "include" })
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
  }, [fetchRemaining, slug]);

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
  }, [slug, fetchRemaining, loginPath]);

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

      setPending({ prizeId: data.result?.prizeId, isWin: result.isWin });
      setIsSpinning(true);
    } catch (error) {
      setIsSpinning(false);
      console.error("Spin error:", error);
    }
  }, [isSpinning, remainingSpins, prizes, slug, loginPath]);

  const handleSpinEnd = useCallback(() => {
    setIsSpinning(false);
    setPending(null);
    const result = lastResultRef.current;
    if (result) {
      if (result.isWin) setShowConfetti(true);
      setShowPopup(true);
    }
    fetchRemaining();
  }, [fetchRemaining]);

  if (isLoading) {
    return (
      <div className="min-h-screen bg-gradient-to-br from-purple-950 via-indigo-950 to-purple-950 flex items-center justify-center">
        <div className="text-center">
          <div className="animate-spin rounded-full h-16 w-16 border-4 border-yellow-500 border-t-transparent mx-auto" />
          <p className="mt-4 text-yellow-400 font-bold">Loading...</p>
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
    <div className="min-h-screen relative overflow-hidden flex flex-col text-white" style={{ background: "linear-gradient(180deg, #241606 0%, #4A2E08 34%, #6B3A08 58%, #2A1804 100%)" }}>
      <style>{`
        @keyframes rayspin { from { transform: translate(-50%, -50%) rotate(0deg); } to { transform: translate(-50%, -50%) rotate(360deg); } }
        @keyframes bokeh { 0%,100% { opacity: 0.25; transform: scale(0.9) translateY(0); } 50% { opacity: 0.55; transform: scale(1.08) translateY(-8px); } }
        @keyframes tw { 0%,100% { opacity: 0.15; transform: scale(0.8); } 50% { opacity: 0.9; transform: scale(1.15); } }
        @media (prefers-reduced-motion: reduce) { [style*="rayspin"], [style*="bokeh"], [style*="tw"] { animation: none !important; } }
      `}</style>
      {/* Golden casino stage */}
      <div aria-hidden className="pointer-events-none absolute left-1/2 top-[30%] h-[60vh] w-[100vw] -translate-x-1/2 rounded-full blur-3xl"
        style={{ background: "radial-gradient(ellipse, rgba(255,208,100,0.4) 0%, rgba(245,194,66,0.18) 45%, transparent 70%)" }} />
      <div aria-hidden className="pointer-events-none absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 rounded-full"
        style={{ width: "150vmax", height: "150vmax", border: "3px solid rgba(255,244,205,0.3)", borderColor: "rgba(255,244,205,0.35) transparent transparent rgba(255,244,205,0.2)", transform: "translate(-50%, -50%) rotate(20deg)", animation: "rayspin 100s linear infinite reverse", WebkitMaskImage: "radial-gradient(circle, black 28%, transparent 58%)", maskImage: "radial-gradient(circle, black 28%, transparent 58%)" }} />
      <div aria-hidden className="pointer-events-none absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 rounded-full"
        style={{ width: "115vmax", height: "115vmax", border: "2px solid rgba(253,224,71,0.3)", borderColor: "transparent rgba(253,224,71,0.35) transparent transparent", transform: "translate(-50%, -50%) rotate(130deg)", animation: "rayspin 130s linear infinite", WebkitMaskImage: "radial-gradient(circle, black 25%, transparent 55%)", maskImage: "radial-gradient(circle, black 25%, transparent 55%)" }} />
      <span aria-hidden className="pointer-events-none absolute rounded-full" style={{ left: "10%", top: "20%", width: 42, height: 42, background: "radial-gradient(circle at 32% 30%, #FFE9A8 0%, #B45309 60%, transparent 80%)", opacity: 0.5, filter: "blur(4px)", animation: "bokeh 6s ease-in-out infinite" }} />
      <span aria-hidden className="pointer-events-none absolute rounded-full" style={{ right: "9%", top: "28%", width: 30, height: 30, background: "radial-gradient(circle at 32% 30%, #FFF3B0 0%, #D89A1E 60%, transparent 80%)", opacity: 0.45, filter: "blur(4px)", animation: "bokeh 7s 0.7s ease-in-out infinite" }} />
      <span aria-hidden className="pointer-events-none absolute rounded-full" style={{ left: "18%", bottom: "14%", width: 28, height: 28, background: "radial-gradient(circle at 32% 30%, #FFD87A 0%, #C2410C 60%, transparent 80%)", opacity: 0.45, filter: "blur(4px)", animation: "bokeh 7.5s 1.3s ease-in-out infinite" }} />
      <span aria-hidden className="pointer-events-none absolute rounded-full" style={{ right: "17%", bottom: "8%", width: 36, height: 36, background: "radial-gradient(circle at 32% 30%, #FFE9A8 0%, #F59E0B 60%, transparent 80%)", opacity: 0.42, filter: "blur(5px)", animation: "bokeh 6.8s 2s ease-in-out infinite" }} />
      <span aria-hidden className="absolute rounded-full bg-amber-100" style={{ left: "6%", top: "58%", width: 3, height: 3, opacity: 0.8, animation: "tw 2.8s ease-in-out infinite" }} />
      <span aria-hidden className="absolute rounded-full bg-amber-200" style={{ right: "6%", top: "14%", width: 3, height: 3, opacity: 0.7, animation: "tw 3.3s 0.5s ease-in-out infinite" }} />
      <span aria-hidden className="absolute rounded-full bg-white" style={{ right: "25%", bottom: "32%", width: 2, height: 2, opacity: 0.6, animation: "tw 3s 1s ease-in-out infinite" }} />
      <span aria-hidden className="absolute rounded-full bg-amber-50" style={{ left: "34%", top: "5%", width: 2, height: 2, opacity: 0.6, animation: "tw 2.4s 1.4s ease-in-out infinite" }} />
      <div aria-hidden className="pointer-events-none absolute left-1/2 bottom-[4%] h-44 w-[130vw] max-w-none -translate-x-1/2 rounded-full blur-3xl"
        style={{ background: "radial-gradient(ellipse, rgba(253,224,71,0.3) 0%, rgba(196,30,60,0.12) 48%, transparent 72%)" }} />
      <div aria-hidden className="pointer-events-none absolute inset-0" style={{ background: "radial-gradient(ellipse at center, transparent 40%, rgba(24,12,2,0.82) 100%)" }} />

      {/* Header — Games button left, player pill right */}
      <header className="relative z-50 py-2.5 px-3 sm:py-3 sm:px-4">
        <div className="mx-auto flex max-w-lg items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-2.5 rounded-full border border-white/20 bg-black/25 px-2 py-1.5 sm:px-3 sm:py-2 backdrop-blur-md">
            <div className="grid h-7 w-7 sm:h-8 sm:w-8 place-items-center rounded-full flex-shrink-0 text-xs sm:text-sm font-black text-white"
              style={{ background: "linear-gradient(135deg, #4D94FF, #0f5cec)", boxShadow: "0 2px 8px rgba(15,92,236,0.5)" }}>
              {(user?.username?.[0] || "U").toUpperCase()}
            </div>
            <span className="min-w-0 truncate text-xs sm:text-sm font-bold text-white">
              {user?.username || promotion.title}
            </span>
            <div className="flex shrink-0 items-center gap-1 rounded-full px-2 py-0.5" style={{ background: "rgba(15,92,236,0.35)" }}>
              <span className="text-[9px] sm:text-[10px] text-white/70">
                {spinType === "DAILY" ? "នេះថ្ងៃ" : "នៅសល់"}
              </span>
              <span className="text-sm sm:text-base font-black" style={{ color: "#8FB8FF" }}>
                {remainingSpins === null ? "…" : remainingSpins}
              </span>
            </div>
          </div>
          <button
            onClick={handleLogout}
            aria-label="Log out"
            title="Log out"
            className="flex-shrink-0 grid h-8 w-8 sm:h-9 sm:w-9 place-items-center rounded-full bg-white/10 border border-white/20 text-white/80 hover:bg-white/20 hover:text-white transition-colors"
          >
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="h-4 w-4">
              <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
              <polyline points="16 17 21 12 16 7" />
              <line x1="21" x2="9" y1="12" y2="12" />
            </svg>
          </button>
        </div>
      </header>

      {/* Main Slot Area */}
      <main className="flex-1 flex flex-col items-center justify-center px-4 py-6">
        <SlotMachine
          prizes={prizes}
          isSpinning={isSpinning}
          targetPrizeId={pending?.prizeId}
          isWin={pending?.isWin ?? false}
          onSpinEnd={handleSpinEnd}
          logoUrl={promotion.imageUrl || null}
          spinsLeft={remainingSpins}
          onSpinTrigger={handleSpin}
        />



        {lastResult && !showPopup && !isSpinning && (
          <div
            className="mt-6 px-8 py-4 rounded-2xl border-2"
            style={{
              background: lastResult.isWin
                ? "rgba(34, 197, 94, 0.3)"
                : "rgba(255, 255, 255, 0.1)",
              borderColor: lastResult.isWin ? "rgba(34, 197, 94, 0.6)" : "rgba(255, 255, 255, 0.2)",
            }}
          >
            <p className={`text-xl font-bold text-center ${lastResult.isWin ? "text-green-400" : "text-white"}`}>
              {lastResult.message}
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
