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

const SYMBOL_PX = 72; // one cell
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
      {/* Machine frame */}
      <div
        className="rounded-[2rem] border-4 border-amber-300/70 p-3 sm:p-4 shadow-2xl"
        style={{
          background: "linear-gradient(180deg, #4c1d95 0%, #2e1065 60%, #1e1b4b 100%)",
          boxShadow: "0 0 40px rgba(251,191,36,0.25), inset 0 2px 12px rgba(255,255,255,0.08)",
        }}
      >
        {/* Marquee — the game's own logo when set, fallback wordmark otherwise */}
        <div className="flex items-center justify-center gap-2 mb-2 sm:mb-3">
          {logoUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={logoUrl} alt="Game logo" className="h-10 sm:h-12 max-w-[240px] object-contain" />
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
          className="grid grid-cols-3 gap-2 sm:gap-3 rounded-2xl border-2 border-amber-200/40 p-2"
          style={{ background: "linear-gradient(180deg, #000 0%, #1c1917 100%)" }}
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
            borderColor: paylineFlash ? "rgba(253,224,71,0.95)" : "rgba(251,191,36,0.3)",
            background: paylineFlash ? "rgba(253,224,71,0.25)" : "rgba(0,0,0,0.3)",
            boxShadow: paylineFlash ? "0 0 24px rgba(253,224,71,0.55)" : "none",
          }}
        >
          <span className="text-[10px] sm:text-xs font-bold tracking-widest text-amber-300">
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
