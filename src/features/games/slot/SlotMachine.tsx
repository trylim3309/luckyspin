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
  /** Per-game logo (the promotion's own image) */
  logoUrl?: string | null;
  /** Remaining spins for the button state (the machine hosts the trigger) */
  spinsLeft?: number | null;
  /** Spin trigger (the machine hosts the red button) */
  onSpinTrigger?: () => void;
}

const ROWS = 3;
const COLS = 5;
const PAYLINE_ROW = 1; // middle row wins

export function SlotMachine({ prizes, isSpinning, targetPrizeId, isWin, onSpinEnd, logoUrl, spinsLeft, onSpinTrigger }: SlotMachineProps) {
  // responsive machine size (like the wheel)
  const [machineW, setMachineW] = useState(520);
  useEffect(() => {
    const update = () => {
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      const max = Math.min(vw - 24, vh * 0.72, 560);
      setMachineW(Math.max(300, max));
    };
    update();
    window.addEventListener("resize", update);
    return () => window.removeEventListener("resize", update);
  }, []);

  const cellW = Math.floor((machineW - 96) / COLS); // inner width for 5 columns
  const cellH = Math.floor(cellW * 0.92);
  const PLATE = Math.floor(machineW * 0.13); // top plaque height

  // Each reel cycles the symbol pool, phase-shifted for variety
  const strips = useMemo<string[][]>(() => {
    const pool = prizes.length ? prizes.map((p) => slotSymbolForPrize(p.id)) : [...ALL_SLOT_SYMBOLS];
    return Array.from({ length: COLS }, (_v, reel) => {
      const strip: string[] = [];
      for (let i = 0; i < pool.length; i++) strip.push(pool[(reel * 3 + i) % pool.length]);
      return strip;
    });
  }, [prizes]);

  // offset = index of the TOP row in the rendered strip; payline = offset + 1
  const [offsets, setOffsets] = useState<number[]>(Array(COLS).fill(0));
  const [landed, setLanded] = useState<boolean[]>(Array(COLS).fill(false));
  const spinToken = useRef(0);
  const spinCount = useRef(0);
  const audioRef = useRef<AudioContext | null>(null);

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
    } catch { /* silent */ }
  };
  const winJingle = () => {
    if (!soundOn()) return;
    [660, 880, 1320].forEach((f, k) => window.setTimeout(() => tick(f, 0.07, 0.12), k * 110));
  };

  const canSpin = !isSpinning && spinsLeft !== 0 && prizes.length > 0;

  useEffect(() => {
    if (!isSpinning || targetPrizeId === undefined) return;
    const token = ++spinToken.current;
    spinCount.current += 1;
    setLanded(Array(COLS).fill(false));
    const pool = ALL_SLOT_SYMBOLS;
    const pick = () => pool[Math.floor(Math.random() * pool.length)];

    let finalRow: string[] = Array(COLS).fill("🍒");
    if (isWin && targetPrizeId) {
      const sym = slotSymbolForPrize(targetPrizeId);
      finalRow = Array(COLS).fill(sym);
    } else {
      do {
        finalRow = Array.from({ length: COLS }, pick);
      } while (finalRow.every((s) => s === finalRow[0]));
    }

    setOffsets(
      Array.from({ length: COLS }, (_v, reel): number => {
        const strip = strips[reel];
        const L = strip.length;
        const target = strip.indexOf(finalRow[reel]);
        // (base + PAYLINE_ROW) ≡ target (mod L) → the payline row lands on target
        const base = (target - PAYLINE_ROW + L) % L;
        const loops = 3 + reel * 2 + spinCount.current * 3;
        return loops * L + base;
      }),
    );

    const stopTimes = [1.7, 2.2, 2.7, 3.2, 3.7];
    const timers: number[] = [];
    stopTimes.forEach((t, reel) => {
      timers.push(
        window.setTimeout(() => {
          if (spinToken.current !== token) return;
          setLanded((prev) => {
            const next = [...prev];
            next[reel] = true;
            return next;
          });
          tick(300 + reel * 130, 0.07, 0.09);
          if (reel === COLS - 1 && isWin) winJingle();
        }, t * 1000),
      );
    });

    const endTimer = window.setTimeout(() => {
      if (spinToken.current === token) onSpinEnd();
    }, stopTimes[COLS - 1] * 1000 + 100);
    return () => {
      timers.forEach((t) => window.clearTimeout(t));
      window.clearTimeout(endTimer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isSpinning, targetPrizeId]);

  return (
    <div className="flex flex-col items-center">
      {/* ── Ruby & gold cabinet ──────────────────────────────────────── */}
      <div
        className="relative rounded-[2rem] shadow-2xl"
        style={{
          width: machineW,
          padding: 18,
          background: "linear-gradient(175deg, #C41E3C 0%, #8E1024 30%, #5C000F 70%, #3B0009 100%)",
          border: "4px solid transparent",
          borderImage: "linear-gradient(160deg, #FDE68A, #B45309 45%, #FDE68A 70%, #8A4A0B) 1",
          boxShadow:
            "0 0 70px -10px rgba(196,30,60,0.5), 0 26px 70px -18px rgba(0,0,0,0.7), inset 0 3px 12px rgba(255,200,150,0.35), inset 0 -5px 16px rgba(40,0,8,0.6)",
        }}
      >
        {/* crown + top plaque: gold marquee band with the game logo */}
        <div
          className="relative mx-auto mb-3 flex items-center justify-center rounded-full overflow-visible"
          style={{
            height: PLATE,
            width: "92%",
            background: "linear-gradient(180deg, #B91C1C 0%, #7F1D1D 100%)",
            border: "3px solid #8A4A0B",
            boxShadow: "0 10px 24px -8px rgba(0,0,0,0.6), inset 0 0 0 2px rgba(253,230,160,0.65), inset 0 2px 8px rgba(255,222,150,0.5)",
          }}
        >
          {/* ornate crown */}
          <span
            className="absolute -top-5 left-1/2 -translate-x-1/2 text-3xl sm:text-4xl"
            style={{ filter: "drop-shadow(0 3px 6px rgba(0,0,0,0.55))" }}
            aria-hidden
          >
            👑
          </span>
          {logoUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={logoUrl} alt="Game logo" className="h-[70%] object-contain mt-2" />
          ) : (
            <span className="mt-2 text-sm font-black tracking-[0.25em] text-amber-200">WIN SLOT</span>
          )}
        </div>

        {/* ── 5 × 3 ivory reels ────────────────────────────────────────── */}
        <div
          className="relative grid"
          style={{
            gridTemplateColumns: `repeat(${COLS}, ${cellW}px)`,
            padding: 8,
            gap: 3,
            background: "linear-gradient(180deg, #FFFDF5 0%, #F0E4C8 60%, #E2D2AE 100%)",
            border: "3px solid #B45309",
            boxShadow: "0 0 0 2px rgba(253,230,160,0.8), inset 0 6px 18px rgba(90,45,4,0.35)",
          }}
        >
          {Array.from({ length: COLS }, (_v, reel) => (
            <Reel
              key={reel}
              strip={strips[reel]}
              offset={offsets[reel]}
              duration={1.7 + reel * 0.5}
              cellW={cellW}
              cellH={cellH}
              rolling={isSpinning && !landed[reel]}
              landedAnim={landed[reel] && spinCount.current > 0}
            />
          ))}
          {/* payline highlight (row 2) — a subtle gold band inside the reels */}
          <div
            aria-hidden
            className="pointer-events-none absolute inset-x-2 rounded-md border-2"
            style={{
              top: 8 + PAYLINE_ROW * cellH + 2,
              height: cellH - 4,
              borderColor: "rgba(245,194,66,0.55)",
              boxShadow: "0 0 12px rgba(245,194,66,0.3), inset 0 0 10px rgba(245,194,66,0.15)",
            }}
          />
        </div>

        {/* ── control deck: oversized glossy red spin button ───────────── */}
        <div
          className="relative mx-auto mt-4 flex items-center justify-center rounded-2xl"
          style={{
            width: "94%",
            padding: "12px 0 16px",
            background: "linear-gradient(180deg, #A8102E 0%, #5C000F 100%)",
            border: "3px solid #8A4A0B",
            boxShadow: "0 0 0 2px rgba(253,230,160,0.8), inset 0 3px 10px rgba(255,180,140,0.3)",
          }}
        >
          <button
            type="button"
            onClick={canSpin ? onSpinTrigger : undefined}
            aria-disabled={!canSpin}
            aria-label="Spin"
            title="Spin"
            className="mx-auto grid place-items-center rounded-full"
            style={{
              height: 78,
              width: 78,
              background: "radial-gradient(circle at 34% 28%, #F87171 0%, #DC2626 45%, #7F1D1D 100%)",
              border: "5px solid #B45309",
              boxShadow:
                "0 0 0 2px rgba(253,230,160,0.85), 0 10px 26px -6px rgba(220,38,38,0.75), inset 0 4px 12px rgba(255,230,220,0.5), inset 0 -6px 14px rgba(90,0,10,0.7)",
              cursor: canSpin ? "pointer" : "not-allowed",
              opacity: canSpin ? 1 : 0.45,
              transition: "transform 0.16s ease, opacity 0.3s ease, filter 0.2s ease",
              transform: isSpinning ? "scale(0.94)" : "scale(1)",
            }}
          >
            <span
              style={{
                display: "inline-block",
                fontSize: 30,
                color: "#FFF7D6",
                filter: "drop-shadow(0 2px 4px rgba(0,0,0,0.5))",
                animation: isSpinning ? "iconspin 0.7s linear infinite" : undefined,
              }}
            >
              ⟳
            </span>
          </button>
          <span
            className="absolute left-1/2 -translate-x-1/2"
            style={{
              bottom: -2,
              fontSize: 10,
              fontWeight: 800,
              letterSpacing: "0.2em",
              color: "#F5C242",
              textShadow: "0 1px 3px rgba(0,0,0,0.6)",
            }}
          >
            {isSpinning ? "SPINNING" : spinsLeft === 0 ? "NO SPINS" : "PRESS"}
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
  cellW,
  cellH,
  rolling,
  landedAnim,
}: {
  strip: string[];
  offset: number;
  duration: number;
  cellW: number;
  cellH: number;
  rolling: boolean;
  landedAnim: boolean;
}) {
  const rendered = useMemo(() => {
    const repeats = Math.ceil((offset + ROWS + 1) / strip.length);
    const out: string[] = [];
    for (let r = 0; r < repeats; r++) out.push(...strip);
    return out;
  }, [strip, offset]);

  return (
    <div
      className={`bg-transparent overflow-hidden ${landedAnim ? "reel-land" : ""}`}
      style={{ height: cellH * ROWS }}
    >
      <div
        className="will-change-transform"
        style={{
          transform: `translateY(-${offset * cellH}px)`,
          transition: `transform ${duration}s cubic-bezier(0.12, 0.58, 0.14, 1), filter 0.18s linear`,
          filter: rolling ? "blur(1.6px)" : "none",
        }}
      >
        {rendered.map((sym, i) => (
          <div
            key={i}
            className="grid select-none place-items-center"
            style={{ height: cellH, fontSize: Math.floor(cellH * 0.6) }}
          >
            {sym}
          </div>
        ))}
      </div>
    </div>
  );
}
