"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { slotSymbolForPrize, ALL_SLOT_SYMBOLS } from "./SlotSymbol";

interface Prize {
  id: string;
  name: string;
  color: string;
  type: string;
  value?: number;
  imageUrl?: string | null;
}

interface SlotMachineProps {
  prizes: Prize[];
  /** While true, reels are spinning toward the pending result */
  isSpinning: boolean;
  /** The spin API response that arrived while isSpinning became true */
  targetPrizeId: string | undefined;
  isWin: boolean;
  onSpinEnd: () => void;
  /** Per-game logo (the promotion's own image); text marquee when absent */
  logoUrl?: string | null;
}

const SYMBOL_PX = 96; // one cell
const VISIBLE = 3;     // cells per reel window
const SPIN_LOOPS = 5;  // extra pool loops per spin, per reel
const DURATIONS = [1.6, 2.1, 2.6]; // reel stop times (s), left to right

export function SlotMachine({ prizes, isSpinning, targetPrizeId, isWin, onSpinEnd, logoUrl }: SlotMachineProps) {
  // Each reel shows the symbol pool cyclically, offset by the reel index for variety
  const strips = useMemo<string[][]>(() => {
    if (prizes.length === 0) return [0, 1, 2].map(() => [...ALL_SLOT_SYMBOLS]);
    return [0, 1, 2].map((reel) => {
      const pool = prizes.map((p) => slotSymbolForPrize(p.id));
      const strip: string[] = [];
      for (let i = 0; i < pool.length; i++) strip.push(pool[(reel + i) % pool.length]);
      return strip;
    });
  }, [prizes]);

  // offset = index of the TOP cell in the rendered strip; payline = offset + 1
  const [offsets, setOffsets] = useState<[number, number, number]>([0, 0, 0]);
  const [landed, setLanded] = useState<[boolean, boolean, boolean]>([false, false, false]);
  const [paylineFlash, setPaylineFlash] = useState(false);
  const spinToken = useRef(0);
  const spinCount = useRef(0);
  const audioRef = useRef<AudioContext | null>(null);

  // Synthesised sounds — shared mute preference with the wheel
  const soundOn = () => {
    try { return localStorage.getItem("wheel-muted") !== "1"; } catch { return true; }
  };
  const tick = (freq: number, vol = 0.05, dur = 0.07) => {
    if (!soundOn()) return;
    try {
      if (!audioRef.current) audioRef.current = new AudioContext();
      const actx = audioRef.current;
      if (actx.state === "suspended") void actx.resume();
      const osc = actx.createOscillator();
      const gain = actx.createGain();
      osc.type = "triangle";
      osc.frequency.value = freq;
      gain.gain.setValueAtTime(vol, actx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.0001, actx.currentTime + dur);
      osc.connect(gain).connect(actx.destination);
      osc.start();
      osc.stop(actx.currentTime + dur + 0.01);
    } catch { /* audio unavailable — stay silent */ }
  };
  const winJingle = () => {
    if (!soundOn()) return;
    [660, 880, 1320].forEach((f, k) => window.setTimeout(() => tick(f, 0.07, 0.12), k * 110));
  };

  useEffect(() => {
    if (!isSpinning || targetPrizeId === undefined) return;
    const token = ++spinToken.current;
    spinCount.current += 1;
    setLanded([false, false, false]);
    const pool = ALL_SLOT_SYMBOLS;
    const pick = () => pool[Math.floor(Math.random() * pool.length)];

    let finalRow: [string, string, string] = ["🍒", "🍒", "🍒"];
    if (isWin && targetPrizeId) {
      const sym = slotSymbolForPrize(targetPrizeId);
      finalRow = [sym, sym, sym];
    } else {
      do {
        finalRow = [pick(), pick(), pick()];
      } while (finalRow[0] === finalRow[1] && finalRow[1] === finalRow[2]);
    }

    setOffsets(
      [0, 1, 2].map((reel): number => {
        const strip = strips[reel];
        const L = strip.length;
        const target = strip.indexOf(finalRow[reel]);
        // we need (base + 1) ≡ target (mod L) so the MIDDLE cell lands on target
        const base = (target - 1 + L) % L;
        const loops = SPIN_LOOPS + reel * 2 + spinCount.current * SPIN_LOOPS;
        return loops * L + base;
      }) as [number, number, number]
    );

    // per-reel stop: bounce + tick
    const timers: number[] = [];
    [0, 1, 2].forEach((reel) => {
      timers.push(
        window.setTimeout(() => {
          if (spinToken.current !== token) return;
          setLanded((prev) => {
            const next = [...prev] as [boolean, boolean, boolean];
            next[reel] = true;
            return next;
          });
          tick(320 + reel * 120, 0.07, 0.09);
          if (reel === 2) {
            // final reel — celebrate on the payline
            if (isWin) winJingle();
            setPaylineFlash(true);
            window.setTimeout(() => setPaylineFlash(false), 900);
          }
        }, DURATIONS[reel] * 1000),
      );
    });

    const endTimer = window.setTimeout(() => {
      if (spinToken.current === token) onSpinEnd();
    }, DURATIONS[2] * 1000 + 100);
    return () => {
      timers.forEach((t) => window.clearTimeout(t));
      window.clearTimeout(endTimer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isSpinning, targetPrizeId]);

  return (
    <div className="flex flex-col items-center">
      {/* Machine frame — polished GOLD cabinet with marquee bulbs */}
      <div
        className="relative rounded-[2.4rem] p-3 sm:p-5 shadow-2xl"
        style={{
          background: "linear-gradient(160deg, #FFF3B0 0%, #F5C242 14%, #D89A1E 42%, #8A4A0B 88%, #6B3A08 100%)",
          border: "4px solid #8A4A0B",
          boxShadow:
            "0 0 60px -8px rgba(245,194,66,0.65), 0 24px 60px -20px rgba(0,0,0,0.6), inset 0 3px 10px rgba(255,240,180,0.55), inset 0 -4px 12px rgba(90,45,4,0.5)",
        }}
      >
        {/* marquee bulbs across the top */}
        <div className="mb-3 flex items-center justify-between px-2" aria-hidden>
          {Array.from({ length: 9 }).map((_, i) => (
            <span
              key={i}
              className="h-2.5 w-2.5 rounded-full"
              style={{
                background: "#FFF7D6",
                boxShadow: "0 0 10px 2px rgba(255,245,190,0.95)",
                animation: `reelbulb 1.3s ${(i % 3) * 0.33}s ease-in-out infinite alternate`,
              }}
            />
          ))}
        </div>

        {/* Marquee — the game's own logo when set, fallback wordmark otherwise */}
        <div className="flex items-center justify-center gap-2 mb-2 sm:mb-3">
          {logoUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={logoUrl} alt="Game logo" className="h-14 sm:h-16 max-w-[300px] object-contain drop-shadow-[0_4px_14px_rgba(90,45,4,0.55)]" />
          ) : (
            <>
              <span className="text-lg sm:text-xl">✦</span>
              <span className="text-[11px] sm:text-sm font-bold tracking-[0.3em] text-amber-300">
                LUCKY SLOT
              </span>
              <span className="text-lg sm:text-xl">✦</span>
            </>
          )}
        </div>

        {/* Reels */}
        <div
          className="grid grid-cols-3 gap-2.5 sm:gap-4 rounded-2xl border-[3px] p-2.5 sm:p-3"
          style={{
            background: "linear-gradient(180deg, #0b0704 0%, #1c1917 60%, #241c12 100%)",
            borderColor: "#8A4A0B",
            boxShadow: "inset 0 4px 14px rgba(0,0,0,0.85)",
          }}
        >
          {[0, 1, 2].map((reel) => (
            <Reel
              key={reel}
              strip={strips[reel]}
              offset={offsets[reel]}
              duration={DURATIONS[reel]}
              rolling={isSpinning && !landed[reel]}
              landedAnim={landed[reel] && spinCount.current > 0}
            />
          ))}
        </div>

        {/* Payline — flashes when the final reel lands */}
        <div
          className="mt-2 sm:mt-3 w-full rounded-full border py-2 text-center transition-colors duration-300"
          style={{
            borderColor: paylineFlash ? "#FDE68A" : "#8A4A0B",
            background: paylineFlash
              ? "rgba(253,224,71,0.45)"
              : "linear-gradient(180deg, #FFF3B0 0%, #F5B719 100%)",
            boxShadow: paylineFlash ? "0 0 30px rgba(253,224,71,0.8)" : "inset 0 2px 5px rgba(255,244,205,0.7)",
          }}
        >
          <span className="text-[11px] sm:text-xs font-black tracking-widest" style={{ color: paylineFlash ? "#FFF7D6" : "#5A2B04" }}>
            <span className="text-emerald-400">◀</span> {paylineFlash ? "JACKPOT LINE!" : "PAYLINE"} <span className="text-emerald-400">▶</span>
          </span>
        </div>
      </div>
    </div>
  );
}

function Reel({
  strip,
  offset,
  duration,
  rolling,
  landedAnim,
}: {
  strip: string[];
  offset: number;
  duration: number;
  rolling: boolean;
  landedAnim: boolean;
}) {
  const rendered = useMemo(() => {
    const repeats = Math.ceil((offset + VISIBLE + 1) / strip.length);
    const out: string[] = [];
    for (let r = 0; r < repeats; r++) out.push(...strip);
    return out;
  }, [strip, offset]);

  return (
    <div
      className={`overflow-hidden rounded-xl border bg-white/5 ${landedAnim ? "reel-land" : ""}`}
      style={{
        height: SYMBOL_PX * VISIBLE,
        borderColor: rolling ? "rgba(253,224,71,0.5)" : "rgba(255,255,255,0.1)",
      }}
    >
      <div
        className="will-change-transform"
        style={{
          transform: `translateY(-${offset * SYMBOL_PX}px)`,
          transition: `transform ${duration}s cubic-bezier(0.12, 0.58, 0.14, 1), filter 0.18s linear`,
          filter: rolling ? "blur(1.6px)" : "none",
        }}
      >
        {rendered.map((sym, i) => (
          <div
            key={i}
            className="flex items-center justify-center select-none"
            style={{ height: SYMBOL_PX, fontSize: SYMBOL_PX * 0.42 }}
          >
            {sym}
          </div>
        ))}
      </div>
    </div>
  );
}
