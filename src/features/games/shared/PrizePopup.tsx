"use client";

import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";

interface PrizePopupProps {
  isOpen: boolean;
  onClose: () => void;
  prize: {
    name: string;
    type: string;
    value?: number;
    color?: string;
    message?: string;
    imageUrl?: string | null;
  } | null;
  isWin: boolean;
}

export function PrizePopup({ isOpen, onClose, prize, isWin }: PrizePopupProps) {
  if (!prize) return null;

  const getMessage = () => {
    if (prize.message) return prize.message;

    if (isWin) {
      if (prize.type === "MONEY" && prize.value) {
        return `អ្នកទទួលបាន $${prize.value}!`;
      }
      return `អ្នកទទួលបាន ${prize.name}!`;
    }

    return "Better luck next time!";
  };

  const now = new Date();
  const dateStr = now.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
  const timeStr = now.toLocaleTimeString("en-US", { hour: "2-digit", minute: "2-digit" });

  return (
    <Dialog open={isOpen} onOpenChange={onClose}>
      <DialogContent
        className="w-[92vw] max-w-sm sm:max-w-md overflow-visible border-0 bg-transparent shadow-none p-0"
      >
        {/* Backdrop card */}
        <div
          className="relative rounded-[2rem] overflow-hidden border-4 anim-pop"
          style={{
            borderColor: isWin ? "rgba(253,224,71,0.9)" : "rgba(255,255,255,0.18)",
            background: isWin
              ? "linear-gradient(170deg, #2B1A6E 0%, #43189B 55%, #1E0F4E 100%)"
              : "linear-gradient(170deg, #22124A 0%, #31175F 55%, #16102F 100%)",
            boxShadow: isWin
              ? "0 0 70px -10px rgba(253,224,71,0.55), 0 30px 60px -20px rgba(0,0,0,0.7)"
              : "0 30px 60px -20px rgba(0,0,0,0.65)",
          }}
        >
          {/* confetti dots corner */}
          <span aria-hidden className="anim-burst absolute left-4 top-4 text-lg">🎊</span>
          <span aria-hidden className="anim-burst2 absolute right-5 top-6 text-base">✨</span>
          <span aria-hidden className="anim-burst2 absolute left-8 bottom-4 text-sm">🌟</span>

          {/* date row */}
          <div className="absolute top-3 left-4 text-[10.5px] text-white/40">
            {dateStr} · {timeStr}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="absolute top-3 right-3 grid h-8 w-8 place-items-center rounded-full border border-white/15 bg-black/25 text-white/70 backdrop-blur transition hover:bg-black/50 hover:text-white"
          >
            ✕
          </button>

          <DialogHeader className="px-6 pt-10 pb-7 text-center">
            {/* prize art medallion */}
            <div
              className="anim-medal relative mx-auto mb-4 grid h-28 w-28 sm:h-32 sm:w-32 place-items-center rounded-full border-4"
              style={{
                borderColor: isWin ? "rgba(253,224,71,0.95)" : "rgba(255,255,255,0.3)",
                background: isWin
                  ? "radial-gradient(circle at 50% 32%, #FFE9A8 0%, #F5B719 60%, #8A5A0B 100%)"
                  : "rgba(255,255,255,0.12)",
                boxShadow: isWin
                  ? "0 0 40px rgba(251,191,36,0.55), inset 0 2px 10px rgba(255,255,255,0.35)"
                  : "inset 0 2px 10px rgba(0,0,0,0.35)",
              }}
            >
              {prize.imageUrl ? (
                <img
                  src={prize.imageUrl}
                  alt={prize.name}
                  className="h-[78%] w-[78%] object-contain drop-shadow-[0_4px_10px_rgba(0,0,0,0.4)] anim-medal-img"
                />
              ) : (
                <span className="text-5xl sm:text-6xl anim-medal-img" style={{ animation: isWin ? "medalbob 1.6s ease-in-out infinite" : undefined }}>
                  {isWin ? "🎉" : "🍀"}
                </span>
              )}
            </div>

            <DialogTitle className="px-4 text-2xl sm:text-3xl font-black text-white drop-shadow">
              {isWin ? (
                <>អបអរសាទរ! <span className="inline-block animate-pulse">🏆</span></>
              ) : (
                <>ល្អចាំ! <span className="inline-block">🍀</span></>
              )}
            </DialogTitle>

            <DialogDescription
              className="mt-2 inline-block mx-auto rounded-full px-5 py-2 text-base sm:text-lg font-bold"
              style={{
                background: isWin ? "rgba(253,224,71,0.16)" : "rgba(255,255,255,0.1)",
                border: isWin ? "1.5px solid rgba(253,224,71,0.4)" : "1.5px solid rgba(255,255,255,0.14)",
              }}
            >
              {getMessage()}
            </DialogDescription>

            {/* happy footer hint */}
            <p className="mt-4 text-[12px] text-white/45">
              {isWin ? "Prize will be handed over to you soon 🥳" : "Your next spin might be the one! 🎰"}
            </p>
          </DialogHeader>
        </div>
      </DialogContent>
    </Dialog>
  );
}
