"use client";

import { useState, useEffect, useCallback, useRef } from "react";
import Link from "next/link";
import { teamToBrandSlug } from "@/lib/team-brand";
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
    fetch(`/api/spin/remaining?promotion=${encodeURIComponent(slug)}`, { credentials: "include" })
      .then((res) => res.json())
      .then((data) => { if (data?.error === "Not authenticated") { window.location.href = loginPath; }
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
        setPromotion(data.promotion);
        setPrizes(data.promotion.prizes || []);
        setUser(data.user || null);
        setIsLoading(false);
        fetchRemaining();
      })
      .catch((e) => {
        if (e !== "unauthenticated") setPageError("Failed to load promotion");
        setIsLoading(false);
      });
  }, [slug, fetchRemaining, loginPath]);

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
          setLastResult({ prize: null, isWin: false, message: `🎮 This game is for ${promotion?.team} members — log in at /login/${teamToBrandSlug(promotion?.team ?? "")} to play.` });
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
    <div className="min-h-screen bg-gradient-to-br from-purple-950 via-indigo-950 to-slate-900 relative overflow-hidden flex flex-col">
      {/* Header */}
      <header className="relative z-50 py-2 px-3 sm:py-4 sm:px-4">
        <div className="flex items-center justify-between">
          <div className="flex-1 min-w-0">
            <div className="flex items-center justify-between px-3 py-1.5 sm:px-4 sm:py-2 rounded-full bg-white/10 backdrop-blur-sm border border-white/20 max-w-md">
              <div className="flex items-center gap-2 sm:gap-3 min-w-0">
                <div className="w-7 h-7 sm:w-8 sm:h-8 rounded-full bg-gradient-to-br from-yellow-400 to-amber-500 flex items-center justify-center flex-shrink-0">
                  <span className="text-xs sm:text-sm font-bold text-slate-900">
                    {user?.username?.[0]?.toUpperCase() || "U"}
                  </span>
                </div>
                <div className="flex flex-col min-w-0">
                  <span className="text-[10px] sm:text-xs text-yellow-400 font-medium truncate">
                    {promotion.team} • {lastResultDate || "Welcome back"}
                  </span>
                  <span className="text-sm sm:text-base font-bold text-white truncate">
                    {user?.username || promotion.title}
                  </span>
                </div>
              </div>
              <div className="flex items-center gap-1 sm:gap-2 px-2 sm:px-3 py-1 rounded-full bg-black/20 flex-shrink-0">
                <span className="text-[10px] sm:text-xs text-white/60">
                  {spinType === "DAILY" ? "នេះថ្ងៃ" : "នៅសល់"}
                </span>
                <span className="text-base sm:text-lg font-bold text-yellow-400">
                  {remainingSpins === null ? "..." : remainingSpins}
                </span>
              </div>
            </div>
          </div>
          <Link
            href="/games"
            className="ml-2 flex-shrink-0 px-3 sm:px-4 py-2 rounded-full bg-white/10 backdrop-blur-sm border border-white/20 text-xs sm:text-sm font-semibold text-white hover:bg-white/20 transition-colors"
          >
            ← Games
          </Link>
        </div>
      </header>

      {/* Promotion banner */}
      <div className="relative z-10 px-4 pt-1 pb-2 text-center">
        <h1 className="text-lg sm:text-2xl font-black text-transparent bg-clip-text bg-gradient-to-r from-yellow-400 via-amber-300 to-yellow-500">
          {promotion.title}
        </h1>
        {promotion.description && (
          <p className="mt-1 text-xs sm:text-sm text-white/60 max-w-md mx-auto">{promotion.description}</p>
        )}
      </div>

      {/* Main Slot Area */}
      <main className="flex-1 flex flex-col items-center justify-center px-4 py-6">
        <SlotMachine
          prizes={prizes}
          isSpinning={isSpinning}
          targetPrizeId={pending?.prizeId}
          isWin={pending?.isWin ?? false}
          onSpinEnd={handleSpinEnd}
          logoUrl={promotion.imageUrl || null}
        />

        <button
          className="mt-4 sm:mt-8 px-10 sm:px-20 py-3 sm:py-5 text-white text-lg sm:text-2xl font-bold rounded-full border-2 border-emerald-400/50 transition-all duration-200 hover:scale-105 active:scale-95 disabled:opacity-50 disabled:cursor-not-allowed"
          style={{
            background: "linear-gradient(180deg, #10b981 0%, #059669 100%)",
            boxShadow: `
              0 4px 0 #065f46,
              0 8px 25px rgba(16,185,129,0.35),
              inset 0 -3px 10px rgba(0,0,0,0.2),
              inset 0 3px 10px rgba(255,255,255,0.15)
            `,
          }}
          onClick={handleSpin}
          disabled={isSpinning || remainingSpins === 0}
        >
          {isSpinning ? (
            <span className="flex items-center gap-3">
              <span className="animate-spin text-2xl">🎰</span>
              SPINNING...
            </span>
          ) : (
            "បង្វិល"
          )}
        </button>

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
