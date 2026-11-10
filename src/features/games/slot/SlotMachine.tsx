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
const COLS = 3;
const PAYLINE_ROW = 1; // middle row wins

export function SlotMachine({ prizes, isSpinning, targetPrizeId, isWin, onSpinEnd, logoUrl, spinsLeft, onSpinTrigger }: SlotMachineProps) {
  const [machineW, setMachineW] = useState(520);
  useEffect(() => {
    const update = () => {
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      const max = Math.min(vw - 20, vh * 0.62, 470);
      setMachineW(Math.max(300, max));
    };
    update();
    window.addEventListener("resize", update);
    return () => window.removeEventListener("resize", update);
  }, []);

  const cellW = Math.floor((machineW - 76) / COLS); // cells + 2 gaps fill the window exactly
  const cellH = Math.floor(cellW * 0.95);

  const strips = useMemo<Prize[][]>(() => {
    if (prizes.length === 0) return Array.from({ length: COLS }, () => []);
    return Array.from({ length: COLS }, (_v, reel) => {
      const strip: Prize[] = [];
      for (let i = 0; i < prizes.length; i++) strip.push(prizes[(reel * 3 + i) % prizes.length]);
      return strip;
    });
  }, [prizes]);

  const [offsets, setOffsets] = useState<number[]>(Array(COLS).fill(0));
  const [landed, setLanded] = useState<boolean[]>(Array(COLS).fill(false));
  const [arts, setArts] = useState<Record<string, HTMLImageElement>>({});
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
    const pool = prizes.length ? prizes : [];

    // The winning PRIZE lands on the payline of every reel
    const targetIdx = Math.max(0, pool.findIndex((p) => p.id === targetPrizeId));

    setOffsets(
      Array.from({ length: COLS }, (_v, reel): number => {
        const strip = strips[reel];
        const L = Math.max(strip.length, 1);
        const base = (targetIdx - PAYLINE_ROW + L) % L;
        const loops = 3 + reel * 2 + spinCount.current * 3;
        return loops * L + base;
      }),
    );
    const stopTimes = [1.7, 2.2, 2.7];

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
          tick(300 + reel * 130, 0.07, 0.09);
          if (reel === 2 && isWin) winJingle();
        }, stopTimes[reel] * 1000),
      );
    });

    const endTimer = window.setTimeout(() => {
      if (spinToken.current === token) onSpinEnd();
    }, stopTimes[2] * 1000 + 100);
    return () => {
      timers.forEach((t) => window.clearTimeout(t));
      window.clearTimeout(endTimer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isSpinning, targetPrizeId]);

  const GOLD_TRIM = "linear-gradient(160deg, #FFF3C4 0%, #F5C242 22%, #B45309 52%, #F5C242 78%, #FFF3C4 100%)";

  return (
    <div className="flex flex-col items-center" style={{ filter: "drop-shadow(0 40px 50px rgba(0,0,0,0.55))" }}>
      {/* ══════ SCULPTED CABINET ══════ */}
      <div
        className="relative"
        style={{
          width: machineW,
          background: "linear-gradient(180deg, #C41E3C 0%, #9E1728 26%, #6E0A18 55%, #4A0210 100%)",
          borderRadius: `${machineW * 0.16}px ${machineW * 0.16}px ${machineW * 0.05}px ${machineW * 0.05}px`,
          padding: `0 ${machineW * 0.035}px ${machineW * 0.03}px`,
          boxShadow:
            "0 0 90px -12px rgba(196,30,60,0.55), 0 40px 80px -20px rgba(0,0,0,0.75), inset 0 4px 14px rgba(255,200,150,0.4), inset 0 -8px 22px rgba(30,0,6,0.75)",
        }}
      >
        {/* curved ornate top */}
        <div
          aria-hidden
          className="absolute left-1/2 -translate-x-1/2 rounded-[45%]"
          style={{
            top: -machineW * 0.035,
            width: machineW * 0.6,
            height: machineW * 0.1,
            background: "linear-gradient(180deg, #E14B4B 0%, #A8102E 55%, #6E0A18 100%)",
            border: "4px solid #B45309",
            borderBottomColor: "#6E0A18",
            boxShadow: "0 8px 20px -6px rgba(0,0,0,0.6), inset 0 3px 10px rgba(255,200,150,0.45)",
          }}
        />
        {/* crown ornament */}
        <span
          aria-hidden
          className="absolute left-1/2 -translate-x-1/2 text-4xl sm:text-5xl"
          style={{
            top: -machineW * 0.066,
            filter: "drop-shadow(0 4px 8px rgba(0,0,0,0.6))",
          }}
        >
          👑
        </span>

        {/* ── marquee plaque (red) with the game logo ── */}
        <div
          className="relative mx-auto flex items-center justify-center overflow-visible"
          style={{
            marginTop: machineW * 0.055,
            height: machineW * 0.16,
            width: "88%",
            borderRadius: machineW * 0.09,
            background: "linear-gradient(180deg, #E14B4B 0%, #B91C1C 38%, #7F100F 82%, #5C000F 100%)",
            boxShadow:
              "0 0 0 3px #B45309, 0 0 0 6px #F5C242, 0 12px 30px -8px rgba(0,0,0,0.65), inset 0 0 0 2px rgba(255,244,205,0.7), inset 0 4px 14px rgba(255,180,150,0.5), inset 0 -6px 14px rgba(40,0,8,0.7)",
          }}
        >
          {/* marquee bulbs down both sides + around the plaque */}
          {Array.from({ length: 14 }, (_v, i) => {
            const a = (i / 14) * Math.PI * 2;
            const rx = machineW * 0.42;
            const ry = machineW * 0.075;
            const x = Math.cos(a) * rx;
            const y = Math.sin(a) * ry;
            return (
              <span
                key={i}
                aria-hidden
                className="absolute rounded-full"
                style={{
                  left: `calc(50% + ${x}px - 3px)`,
                  top: `calc(50% + ${y}px - 3px)`,
                  width: 7,
                  height: 7,
                  background: "#FFF7D6",
                  boxShadow: "0 0 8px 2px rgba(255,244,190,0.95)",
                  animation: `reelbulb 1.4s ${(i % 7) * 0.2}s ease-in-out infinite alternate`,
                }}
              />
            );
          })}
          {logoUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={logoUrl}
              alt="Game logo"
              className="relative z-10 object-contain"
              style={{ height: "64%", maxWidth: "70%", filter: "drop-shadow(0 4px 10px rgba(0,0,0,0.55))" }}
            />
          ) : (
            <span className="relative z-10 text-sm font-black tracking-[0.25em] text-amber-200">WIN SLOT</span>
          )}
        </div>

        {/* ── reel window: ivory cylinders with glass sheen ── */}
        <div
          className="relative rounded-2xl"
          style={{
            marginTop: machineW * 0.035,
            padding: 10,
            background: "linear-gradient(180deg, #FFFDF5 0%, #F3E7CB 55%, #E2D2AE 100%)",
            boxShadow:
              "0 0 0 3px #B45309, 0 0 0 6px #F5C242, inset 0 8px 22px rgba(90,45,4,0.4), 0 6px 18px -6px rgba(0,0,0,0.5)",
          }}
        >
          {/* gold pillars between reels */}
          {(() => {
            const gap = 10;
            const pw = Math.max(7, Math.round(cellW * 0.085));
            return Array.from({ length: COLS - 1 }, (_v, i) => (
              <div
                key={i}
                aria-hidden
                className="absolute z-10 rounded-full"
                style={{
                  left: 10 + (i + 1) * cellW + i * gap + (gap - pw) / 2,
                  top: 6,
                  width: pw,
                  height: `calc(100% - 12px)`,
                  background: "linear-gradient(90deg, #8A4A0B 0%, #F5C242 22%, #FFF3C4 48%, #B45309 78%, #6B3A08 100%)",
                  boxShadow: "1px 0 5px rgba(0,0,0,0.45), -1px 0 5px rgba(0,0,0,0.45)",
                }}
              />
            ));
          })()}
          {/* payline highlight (row 2) */}
          <div
            aria-hidden
            className="pointer-events-none rounded-lg"
            style={{
              position: "absolute",
              left: 8,
              top: 10 + PAYLINE_ROW * cellH + 2,
              width: `calc(100% - 16px)`,
              height: cellH - 4,
              border: "2px solid rgba(245,194,66,0.6)",
              boxShadow: "0 0 14px rgba(245,194,66,0.35), inset 0 0 12px rgba(245,194,66,0.15)",
            }}
          />
          <div className="relative grid" style={{ gridTemplateColumns: `repeat(${COLS}, ${cellW}px)`, gap: 10 }}>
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
                arts={arts}
              />
            ))}
          </div>
          {/* glass cylinder sheen across all reels */}
          <div
            aria-hidden
            className="pointer-events-none absolute left-2 right-2 rounded-lg"
            style={{
              top: 6,
              height: `calc(100% - 12px)`,
              background:
                "linear-gradient(180deg, rgba(255,255,255,0.55) 0%, rgba(255,255,255,0.12) 18%, transparent 42%, rgba(90,45,4,0.18) 88%, rgba(60,28,2,0.4) 100%)",
            }}
          />
        </div>

        {/* ── control deck ── */}
        <div
          className="relative mx-auto mt-3"
          style={{
            width: "92%",
            borderRadius: machineW * 0.05,
            padding: `${machineW * 0.03}px ${machineW * 0.04}px`,
            background: "linear-gradient(180deg, #B91C1C 0%, #7F100F 55%, #4A0210 100%)",
            boxShadow:
              "0 0 0 3px #B45309, 0 0 0 6px #F5C242, inset 0 4px 14px rgba(255,180,140,0.35), inset 0 -6px 16px rgba(30,0,8,0.7)",
          }}
        >
          {/* decorative gold buttons, like the reference deck */}
          <div aria-hidden className="absolute left-[9%] top-1/2 -translate-y-1/2 flex items-center gap-2">
            {["⚡", "−"].map((g, k) => (
              <span
                key={k}
                className="grid place-items-center rounded-full text-xs"
                style={{
                  width: 26,
                  height: 26,
                  background: "radial-gradient(circle at 34% 28%, #FFE9A8, #B45309 70%)",
                  color: "#4A0210",
                  boxShadow: "0 4px 10px -2px rgba(0,0,0,0.55), inset 0 2px 5px rgba(255,244,205,0.7)",
                }}
              >
                {g}
              </span>
            ))}
          </div>
          <div aria-hidden className="absolute right-[9%] top-1/2 -translate-y-1/2 flex items-center gap-2">
            {["+", "🪙"].map((g, k) => (
              <span
                key={k}
                className="grid place-items-center rounded-full text-xs"
                style={{
                  width: 26,
                  height: 26,
                  background: "radial-gradient(circle at 34% 28%, #FFE9A8, #B45309 70%)",
                  color: "#4A0210",
                  boxShadow: "0 4px 10px -2px rgba(0,0,0,0.55), inset 0 2px 5px rgba(255,244,205,0.7)",
                }}
              >
                {g}
              </span>
            ))}
          </div>

          {/* oversized glossy red spin button */}
          <button
            type="button"
            onClick={canSpin ? onSpinTrigger : undefined}
            aria-disabled={!canSpin}
            aria-label="Spin"
            title="Spin"
            className="relative mx-auto my-1 grid place-items-center rounded-full"
            style={{
              height: machineW * 0.17,
              width: machineW * 0.185,
              background: "radial-gradient(circle at 36% 30%, #FF8A8A 0%, #E23B3B 38%, #B91C1C 68%, #7F100F 100%)",
              boxShadow:
                "0 0 0 5px #B45309, 0 0 0 8px #F5C242, 0 0 0 10px rgba(255,244,205,0.85), 0 14px 34px -6px rgba(220,38,38,0.8), inset 0 6px 16px rgba(255,230,220,0.55), inset 0 -10px 20px rgba(90,0,10,0.8)",
              cursor: canSpin ? "pointer" : "not-allowed",
              opacity: canSpin ? 1 : 0.5,
              transition: "transform 0.16s ease, opacity 0.3s ease, filter 0.2s ease",
              transform: isSpinning ? "scale(0.93)" : "scale(1)",
            }}
          >
            {/* gloss dome */}
            <span
              aria-hidden
              className="absolute rounded-full"
              style={{
                left: "12%",
                right: "12%",
                top: "7%",
                height: "38%",
                background: "linear-gradient(180deg, rgba(255,255,255,0.75) 0%, rgba(255,255,255,0.12) 100%)",
                borderRadius: "50% 50% 45% 45%",
              }}
            />
            <span
              className="relative text-3xl"
              style={{
                display: "inline-block",
                color: "#FFF7D6",
                filter: "drop-shadow(0 3px 5px rgba(0,0,0,0.55))",
                animation: isSpinning ? "iconspin 0.7s linear infinite" : undefined,
              }}
            >
              ⟳
            </span>
          </button>
          <span
            className="absolute left-1/2 -translate-x-1/2"
            style={{
              bottom: 4,
              fontSize: 10,
              fontWeight: 900,
              letterSpacing: "0.22em",
              color: "#F5C242",
              textShadow: "0 1px 3px rgba(0,0,0,0.6)",
            }}
          >
            {isSpinning ? "SPINNING…" : spinsLeft === 0 ? "NO SPINS" : ""}
          </span>
        </div>

        {/* coin piles at the base */}
        <div aria-hidden className="absolute -left-5 bottom-2 flex flex-col items-center" style={{ filter: "drop-shadow(0 6px 8px rgba(0,0,0,0.5))" }}>
          <span className="text-3xl">🪙</span>
          <span className="-mt-3 text-2xl">🪙</span>
        </div>
        <div aria-hidden className="absolute -right-5 bottom-2 flex flex-col items-center" style={{ filter: "drop-shadow(0 6px 8px rgba(0,0,0,0.5))" }}>
          <span className="text-3xl">🪙</span>
          <span className="-mt-3 text-2xl">🪙</span>
        </div>
      </div>

      {/* floor reflection */}
      <div
        aria-hidden
        className="pointer-events-none rounded-full blur-xl"
        style={{ width: machineW * 0.9, height: 34, marginTop: -6, background: "radial-gradient(ellipse, rgba(253,224,71,0.28) 0%, rgba(196,30,60,0.12) 50%, transparent 75%)" }}
      />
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
  arts,
}: {
  strip: Prize[];
  offset: number;
  duration: number;
  cellW: number;
  cellH: number;
  rolling: boolean;
  landedAnim: boolean;
  arts: Record<string, HTMLImageElement>;
}) {
  const rendered = useMemo(() => {
    const repeats = Math.ceil((offset + ROWS + 1) / Math.max(strip.length, 1));
    const out: Prize[] = [];
    for (let r = 0; r < repeats; r++) out.push(...strip);
    return out;
  }, [strip, offset]);

  return (
    <div
      className={`relative overflow-hidden rounded-2xl ${landedAnim ? "reel-land" : ""}`}
      style={{
        height: cellH * ROWS,
        background: "linear-gradient(180deg, #FFFDF6 0%, #F8F1E0 55%, #F1E4CB 100%)",
        boxShadow:
          "inset 0 12px 22px rgba(120,72,10,0.22), inset 0 -12px 22px rgba(120,72,10,0.26), inset 0 0 0 1px rgba(200,160,80,0.35)",
      }}
    >
      <div
        className="will-change-transform"
        style={{
          transform: `translateY(-${offset * cellH}px)`,
          transition: `transform ${duration}s cubic-bezier(0.12, 0.58, 0.14, 1), filter 0.18s linear`,
          filter: rolling ? "blur(1.6px)" : "none",
        }}
      >
        {rendered.map((prize, i) => (
          <div
            key={`${prize.id}-${i}`}
            className="grid select-none place-items-center"
            style={{ height: cellH, lineHeight: 1 }}
          >
            {arts[prize.id] ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={prize.imageUrl ?? ""}
                alt={prize.name}
                className="object-contain"
                style={{
                  width: "82%",
                  height: "auto",
                  maxHeight: "72%",
                  filter: "drop-shadow(0 4px 6px rgba(90,45,4,0.4))",
                }}
              />
            ) : (
              <span
                style={{
                  fontSize: Math.floor(cellH * 0.55),
                  filter: "drop-shadow(0 3px 4px rgba(90,45,4,0.35))",
                }}
              >
                {slotSymbolForPrize(prize.id)}
              </span>
            )}
          </div>
        ))}
      </div>
      {/* cylinder glass: curved shading + centre highlight */}
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0"
        style={{
          background:
            "linear-gradient(180deg, rgba(110,64,8,0.34) 0%, rgba(255,255,255,0.1) 14%, transparent 32%, transparent 70%, rgba(255,255,255,0.12) 86%, rgba(110,64,8,0.38) 100%), radial-gradient(ellipse 60% 90% at 30% 50%, rgba(255,255,255,0.55) 0%, transparent 62%)",
        }}
      />
    </div>
  );
}
