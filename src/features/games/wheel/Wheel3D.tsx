"use client";

import React, { useState, useEffect, useRef, useMemo, useCallback } from "react";

interface Prize {
  id: string;
  name: string;
  color: string;
  type: string;
  value?: number;
  icon?: string;
  imageUrl?: string | null;
  /** loaded canvas image for this prize (client-only) */
  imgEl?: HTMLImageElement;
}

interface Wheel3DProps {
  prizes: Prize[];
  onSpinStart?: () => void;
  onSpinEnd?: (prize: Prize, segmentIndex: number) => void;
  isSpinning?: boolean;
  onSpinTrigger?: () => void;
  targetSegment?: number;
  targetPrizeId?: string;
  wheelLogoUrl?: string | null;
}

const PRIZE_ICONS: Record<string, string> = {
  MONEY: "💰",
  FREE_SPIN: "🔄",
  COUPON: "🎟️",
  PRODUCT: "🎁",
  EMPTY: "😢",
  NO_WIN: "😢",
};

/** The casino contract: exactly seven equal segments (360/7 each). */
const SEGMENTS = 7;

/** Mix a #rrggbb color toward white (pct>0) or black (pct<0). */
function shade(hex: string, pct: number): string | null {
  const m = /^#([0-9a-f]{6}|[0-9a-f]{3})$/i.exec(hex.trim());
  if (!m) return null;
  let h = m[1];
  if (h.length === 3) h = h.split("").map((c) => c + c).join("");
  const num = parseInt(h, 16);
  const r = (num >> 16) & 255, g = (num >> 8) & 255, b = num & 255;
  const mix = (v: number) => Math.round(pct >= 0 ? v + (255 - v) * pct : v * (1 + pct));
  return `rgb(${mix(r)},${mix(g)},${mix(b)})`;
}

export function Wheel3D({ prizes, onSpinStart, onSpinEnd, isSpinning = false, onSpinTrigger, targetSegment, targetPrizeId, wheelLogoUrl }: Wheel3DProps) {
  const [rotation, setRotation] = useState(0);
  const [isAnimating, setIsAnimating] = useState(false);
  const [pulse, setPulse] = useState(false);
  const [showSparkles, setShowSparkles] = useState(false);
  const [pointerKick, setPointerKick] = useState(0);
  const [muted, setMuted] = useState(false);
  const [wheelSize, setWheelSize] = useState(480);
  const [logoImage, setLogoImage] = useState<HTMLImageElement | null>(null);
  const currentRotationRef = useRef<number>(0);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const targetSegmentRef = useRef<number | undefined>(targetSegment);
  const targetPrizeIdRef = useRef<string | undefined>(targetPrizeId);
  const animRef = useRef<{ startTime: number; duration: number; totalRotation: number; startRotation: number; targetIdx: number } | null>(null);
  const rafRef = useRef<number | null>(null);
  const dividerCountRef = useRef(0);
  const audioRef = useRef<AudioContext | null>(null);
  const mutedRef = useRef(muted);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => { mutedRef.current = muted; }, [muted]);

  useEffect(() => {
    try {
      const saved = localStorage.getItem("wheel-muted");
      if (saved === "1") setMuted(true);
    } catch { /* private mode etc. */ }
  }, []);

  useEffect(() => {
    const updateSize = () => {
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      const maxSize = Math.min(vw - 40, vh * 0.52, 470);
      setWheelSize(Math.max(280, maxSize));
    };
    updateSize();
    window.addEventListener('resize', updateSize);
    return () => window.removeEventListener('resize', updateSize);
  }, []);

  useEffect(() => {
    targetSegmentRef.current = targetSegment;
    targetPrizeIdRef.current = targetPrizeId;
  }, [targetSegment, targetPrizeId]);

  useEffect(() => {
    if (!wheelLogoUrl) {
      setLogoImage(null);
      return;
    }
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => setLogoImage(img);
    img.onerror = () => setLogoImage(null);
    img.src = wheelLogoUrl;
  }, [wheelLogoUrl]);

  // Exactly seven segments — the Lucky Spin pool holds seven active prizes
  // (admin contract); extras never render so pointer↔prize math stays exact.
  const displayPrizes = useMemo(() => prizes.slice(0, SEGMENTS), [prizes]);
  const segmentAngle = displayPrizes.length > 0 ? 360 / displayPrizes.length : 360 / SEGMENTS;

  const SIZE = wheelSize;
  const CENTER = SIZE / 2;
  const OUTER_RADIUS = SIZE / 2 - 10;
  const CENTER_RADIUS = SIZE * 0.2;

  const getIcon = (prize: Prize) => prize.icon || PRIZE_ICONS[prize.type] || "🎰";

  const tick = useCallback(() => {
    if (mutedRef.current) return;
    try {
      if (!audioRef.current) audioRef.current = new AudioContext();
      const actx = audioRef.current;
      if (actx.state === "suspended") void actx.resume();
      const osc = actx.createOscillator();
      const gain = actx.createGain();
      osc.type = "triangle";
      osc.frequency.value = 1400 + Math.random() * 500;
      gain.gain.setValueAtTime(0.05, actx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.0001, actx.currentTime + 0.07);
      osc.connect(gain).connect(actx.destination);
      osc.start();
      osc.stop(actx.currentTime + 0.08);
    } catch { /* audio unavailable — stay silent */ }
  }, []);

  useEffect(() => {
    if (isSpinning) return;
    let raf = 0;
    let last = performance.now();
    const tickFn = (t: number) => {
      const dt = Math.min(t - last, 64);
      last = t;
      const delta = dt * 0.006;
      currentRotationRef.current += delta;
      setRotation(currentRotationRef.current);
      raf = requestAnimationFrame(tickFn);
    };
    raf = requestAnimationFrame(tickFn);
    return () => cancelAnimationFrame(raf);
  }, [isSpinning]);

  // ── Canvas rendering ─────────────────────────────────────────────────
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const imagePromises = displayPrizes.map((prize) => {
      if (prize.imageUrl && !prize.imgEl) {
        return new Promise<void>((resolve) => {
          const img = new Image();
          img.crossOrigin = "anonymous";
          img.onload = () => {
            prize.imgEl = img;
            resolve();
          };
          img.onerror = () => resolve();
          img.src = prize.imageUrl!;
        });
      }
      return Promise.resolve();
    });

    Promise.all(imagePromises).then(() => {
      const R = OUTER_RADIUS * 2;
      ctx.clearRect(0, 0, SIZE * 2, SIZE * 2);
      ctx.save();
      ctx.translate(CENTER * 2, CENTER * 2);
      ctx.rotate((rotation * Math.PI) / 180);
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = "high";

      // (1) GLOSSY COLOR WEDGES — saturated gradient per segment
      displayPrizes.forEach((prize, i) => {
        const startAngle = ((i * segmentAngle) - 90) * (Math.PI / 180);
        const endAngle = (((i + 1) * segmentAngle) - 90) * (Math.PI / 180);
        const midAngle = (startAngle + endAngle) / 2;

        const wedge = (pathOnly?: boolean) => {
          ctx.beginPath();
          ctx.moveTo(0, 0);
          ctx.arc(0, 0, R, startAngle, endAngle);
          ctx.closePath();
          if (!pathOnly) ctx.fill();
        };

        // saturated gradient along the radius (light at hub → deep at rim)
        const base = prize.color || "#7C4DF1";
        const g0 = shade(base, 0.34) ?? base;
        const g1 = base;
        const g2 = shade(base, -0.22) ?? base;
        wedge(true);
        const gg = ctx.createLinearGradient(
          Math.cos(midAngle) * R * 0.16, Math.sin(midAngle) * R * 0.16,
          Math.cos(midAngle) * R, Math.sin(midAngle) * R,
        );
        gg.addColorStop(0, g0);
        gg.addColorStop(0.55, g1);
        gg.addColorStop(1, g2);
        ctx.fillStyle = gg;
        ctx.fill();

        // glossy highlight spot near the outer edge of the wedge
        const gx = Math.cos(midAngle) * R * 0.74;
        const gy = Math.sin(midAngle) * R * 0.74;
        const gloss = ctx.createRadialGradient(gx, gy, 0, gx, gy, R * 0.14);
        gloss.addColorStop(0, "rgba(255,255,255,0.34)");
        gloss.addColorStop(1, "rgba(255,255,255,0)");
        wedge(true);
        ctx.fillStyle = gloss;
        ctx.fill();
      });

      // (2) facet variation between neighbours (gem feel, very subtle)
      displayPrizes.forEach((_, i) => {
        const startAngle = ((i * segmentAngle) - 90) * (Math.PI / 180);
        const endAngle = (((i + 1) * segmentAngle) - 90) * (Math.PI / 180);
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.arc(0, 0, R, startAngle, endAngle);
        ctx.closePath();
        ctx.fillStyle = i % 2 === 0 ? "rgba(255,255,255,0.035)" : "rgba(0,0,0,0.045)";
        ctx.fill();
      });

      // (3) GOLD METALLIC DIVIDERS — crisp bars, drawn above the color
      const dividerGrad = ctx.createLinearGradient(-R, -R, R, R);
      dividerGrad.addColorStop(0, "#FFF7DE");
      dividerGrad.addColorStop(0.35, "#F5C242");
      dividerGrad.addColorStop(0.55, "#8C5A0A");
      dividerGrad.addColorStop(0.8, "#F5C242");
      dividerGrad.addColorStop(1, "#FFF7DE");
      displayPrizes.forEach((_, i) => {
        const angle = ((i * segmentAngle) - 90) * (Math.PI / 180);
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(Math.cos(angle) * R, Math.sin(angle) * R);
        ctx.strokeStyle = dividerGrad;
        ctx.lineWidth = Math.max(4, SIZE * 0.014);
        ctx.shadowColor = "rgba(0,0,0,0.4)";
        ctx.shadowBlur = 4;
        ctx.stroke();
        ctx.shadowColor = "transparent";
      });

      // (4) PRIZE BADGES — each prize sits in a tidy gold-ringed chip so the
      // source art can never collide with the dividers
      displayPrizes.forEach((prize, i) => {
        const midAngle = ((i * segmentAngle) - 90 + segmentAngle / 2) * (Math.PI / 180);
        const bx = Math.cos(midAngle) * R * 0.66;
        const by = Math.sin(midAngle) * R * 0.66;
        const badgeR = R * 0.16;

        // chip body
        ctx.beginPath();
        ctx.arc(bx, by, badgeR, 0, Math.PI * 2);
        ctx.shadowColor = "rgba(0,0,0,0.45)";
        ctx.shadowBlur = 10;
        ctx.shadowOffsetY = 4;
        ctx.fillStyle = "#FDFCF7";
        ctx.fill();
        ctx.shadowColor = "transparent";
        ctx.shadowOffsetY = 0;

        // gold ring
        ctx.beginPath();
        ctx.arc(bx, by, badgeR, 0, Math.PI * 2);
        ctx.strokeStyle = dividerGrad;
        ctx.lineWidth = SIZE * 0.014;
        ctx.stroke();

        // prize art inside
        if (prize.imgEl && prize.imgEl.complete) {
          const img = prize.imgEl;
          ctx.save();
          ctx.beginPath();
          ctx.arc(bx, by, badgeR - SIZE * 0.012, 0, Math.PI * 2);
          ctx.clip();
          const scale = Math.max((badgeR * 1.7) / img.width, (badgeR * 1.7) / img.height);
          const w = img.width * scale;
          const h = img.height * scale;
          ctx.drawImage(img, bx - w / 2, by - h / 2, w, h);
          ctx.restore();
          // badge glass
          ctx.beginPath();
          ctx.arc(bx, by - badgeR * 0.35, badgeR * 0.75, 0, Math.PI * 2);
          const bg = ctx.createRadialGradient(bx, by - badgeR * 0.5, 0, bx, by - badgeR * 0.35, badgeR * 0.8);
          bg.addColorStop(0, "rgba(255,255,255,0.32)");
          bg.addColorStop(1, "rgba(255,255,255,0)");
          ctx.fillStyle = bg;
          ctx.fill();
        } else {
          ctx.font = `${SIZE * 0.11}px sans-serif`;
          ctx.textAlign = "center";
          ctx.textBaseline = "middle";
          ctx.fillStyle = "#334155";
          ctx.fillText(getIcon(prize), bx, by);
        }
      });

      // (5) white inner ring
      ctx.beginPath();
      ctx.arc(0, 0, R, 0, Math.PI * 2);
      ctx.strokeStyle = "rgba(255,255,255,0.92)";
      ctx.lineWidth = SIZE * 0.012;
      ctx.stroke();

      // (6) wheel body: dark bevel + polished gold frame
      ctx.beginPath();
      ctx.arc(0, 0, R + SIZE * 0.006, 0, Math.PI * 2);
      ctx.strokeStyle = "#241238";
      ctx.lineWidth = SIZE * 0.05;
      ctx.stroke();

      const rim = ctx.createLinearGradient(-R * 1.15, -R * 1.15, R * 1.15, R * 1.15);
      rim.addColorStop(0, "#FDE68A");
      rim.addColorStop(0.24, "#F59E0B");
      rim.addColorStop(0.46, "#FFFBEB");
      rim.addColorStop(0.68, "#B45309");
      rim.addColorStop(0.85, "#F5C242");
      rim.addColorStop(1, "#FDE68A");
      ctx.beginPath();
      ctx.arc(0, 0, R + SIZE * 0.045, 0, Math.PI * 2);
      ctx.strokeStyle = rim;
      ctx.lineWidth = SIZE * 0.052;
      ctx.shadowColor = "rgba(251,191,36,0.7)";
      ctx.shadowBlur = 26;
      ctx.stroke();
      ctx.shadowColor = "transparent";
      // inner edge line of the gold frame
      ctx.beginPath();
      ctx.arc(0, 0, R + SIZE * 0.019, 0, Math.PI * 2);
      ctx.strokeStyle = "rgba(120,70,10,0.55)";
      ctx.lineWidth = SIZE * 0.008;
      ctx.stroke();

      // (7) RAISED GOLD STAR CENTERPIECE — dominant, clean, no logo clutter
      const hubR = CENTER_RADIUS * 2 * 1.2;
      const hubRing = ctx.createLinearGradient(0, -hubR - SIZE * 0.02, 0, hubR + SIZE * 0.02);
      hubRing.addColorStop(0, "#FDE68A");
      hubRing.addColorStop(0.4, "#F59E0B");
      hubRing.addColorStop(0.55, "#B45309");
      hubRing.addColorStop(0.8, "#FBBF24");
      hubRing.addColorStop(1, "#FDE68A");
      ctx.beginPath();
      ctx.arc(0, 0, hubR + SIZE * 0.026, 0, Math.PI * 2);
      ctx.shadowColor = "rgba(0,0,0,0.55)";
      ctx.shadowBlur = 24;
      ctx.fillStyle = hubRing;
      ctx.fill();
      ctx.shadowColor = "transparent";

      ctx.beginPath();
      ctx.arc(0, 0, hubR, 0, Math.PI * 2);
      const hubPlate = ctx.createRadialGradient(-hubR * 0.35, -hubR * 0.4, hubR * 0.1, 0, 0, hubR);
      hubPlate.addColorStop(0, "#FFF3C4");
      hubPlate.addColorStop(0.5, "#F0B429");
      hubPlate.addColorStop(1, "#8A5A0B");
      ctx.fillStyle = hubPlate;
      ctx.fill();

      // concentric engraved ring
      ctx.beginPath();
      ctx.arc(0, 0, hubR * 0.82, 0, Math.PI * 2);
      ctx.strokeStyle = "rgba(120,70,10,0.45)";
      ctx.lineWidth = SIZE * 0.008;
      ctx.stroke();

      const star = (r: number, offX: number, offY: number, fill: string | CanvasGradient) => {
        ctx.beginPath();
        const spikes = 5;
        const innerR = r * 0.48;
        for (let s = 0; s < spikes * 2; s++) {
          const rad = s % 2 === 0 ? r : innerR;
          const a = ((s * Math.PI) / spikes) - Math.PI / 2;
          const x = Math.cos(a) * rad + offX;
          const y = Math.sin(a) * rad + offY;
          if (s === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.closePath();
        ctx.fillStyle = fill;
        ctx.fill();
      };
      // extrusion shadow
      star(hubR * 0.62, 5, 7, "rgba(80,42,4,0.92)");
      // raised lit star
      const starGrad = ctx.createLinearGradient(0, -hubR * 0.65, 0, hubR * 0.65);
      starGrad.addColorStop(0, "#FFF9DB");
      starGrad.addColorStop(0.45, "#F5C242");
      starGrad.addColorStop(1, "#A15C07");
      star(hubR * 0.62, 0, 0, starGrad);
      // star edge definition
      ctx.beginPath();
      for (let spt = 0; spt < 10; spt++) {
        const rad = spt % 2 === 0 ? hubR * 0.62 : hubR * 0.30;
        const a = ((spt * Math.PI) / 5) - Math.PI / 2;
        const x = Math.cos(a) * rad;
        const y = Math.sin(a) * rad;
        if (spt === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.closePath();
      ctx.strokeStyle = "rgba(255,255,255,0.85)";
      ctx.lineWidth = SIZE * 0.006;
      ctx.stroke();
      // star top glint
      ctx.beginPath();
      ctx.arc(-hubR * 0.18, -hubR * 0.3, hubR * 0.16, 0, Math.PI * 2);
      const glint = ctx.createRadialGradient(-hubR * 0.18, -hubR * 0.3, 0, -hubR * 0.18, -hubR * 0.3, hubR * 0.16);
      glint.addColorStop(0, "rgba(255,255,255,0.65)");
      glint.addColorStop(1, "rgba(255,255,255,0)");
      ctx.fillStyle = glint;
      ctx.fill();

      ctx.restore();

      // (8) stable lighting overlays — do NOT rotate with the wheel
      ctx.save();
      ctx.beginPath();
      ctx.arc(CENTER * 2, CENTER * 2, R + SIZE * 0.045, 0, Math.PI * 2);
      ctx.clip();
      const sheen = ctx.createLinearGradient(0, CENTER * 2 - R, 0, CENTER * 2);
      sheen.addColorStop(0, "rgba(255,255,255,0.16)");
      sheen.addColorStop(0.4, "rgba(255,255,255,0.02)");
      sheen.addColorStop(1, "rgba(255,255,255,0)");
      ctx.fillStyle = sheen;
      ctx.fillRect(0, 0, SIZE * 2, SIZE * 2);
      const curv = ctx.createRadialGradient(CENTER * 2, CENTER * 2, R * 0.72, CENTER * 2, CENTER * 2, R + SIZE * 0.03);
      curv.addColorStop(0, "rgba(0,0,0,0)");
      curv.addColorStop(1, "rgba(0,0,0,0.28)");
      ctx.fillStyle = curv;
      ctx.fillRect(0, 0, SIZE * 2, SIZE * 2);
      ctx.restore();

      // (9) SIDE THICKNESS — visible extruded body at the bottom
      const sideDepth = SIZE * 0.05;
      ctx.save();
      ctx.beginPath();
      ctx.arc(CENTER * 2, CENTER * 2 - sideDepth * 0.42, R + SIZE * 0.045, Math.PI * 0.16, Math.PI * 0.84);
      const sideGrad = ctx.createLinearGradient(0, CENTER * 2, 0, CENTER * 2 + sideDepth * 2.4);
      sideGrad.addColorStop(0, "#D89A1E");
      sideGrad.addColorStop(0.35, "#8A5A0B");
      sideGrad.addColorStop(1, "#241404");
      ctx.strokeStyle = sideGrad;
      ctx.lineWidth = sideDepth * 2.2;
      ctx.lineCap = "butt";
      ctx.stroke();
      ctx.restore();
    });
  }, [rotation, displayPrizes, segmentAngle, logoImage]);

  // ── Spin engine (unchanged math; premium timing) ──
  useEffect(() => {
    if (isSpinning && !isAnimating) {
      const DURATION = 5600;
      const OVERSHOOT = 6;
      const startTime = Date.now();
      const startRotation = currentRotationRef.current;

      let currentTargetIdx: number;
      if (targetPrizeIdRef.current !== undefined) {
        const foundIndex = displayPrizes.findIndex(p => p.id === targetPrizeIdRef.current);
        currentTargetIdx = foundIndex !== -1 ? foundIndex : 0;
      } else if (targetSegmentRef.current !== undefined) {
        currentTargetIdx = targetSegmentRef.current;
      } else {
        currentTargetIdx = 0;
      }

      const segMid = currentTargetIdx * segmentAngle + segmentAngle / 2;
      const targetRot = 360 - segMid;

      let needed = targetRot - startRotation;
      needed = ((needed % 360) + 360) % 360;
      if (needed < 30 && needed > 0) needed += 360;

      const extra = (5 + Math.floor(Math.random() * 4)) * 360;
      const totalRotation = needed + extra + OVERSHOOT;

      animRef.current = { startTime, duration: DURATION, totalRotation, startRotation, targetIdx: currentTargetIdx };

      setIsAnimating(true);
      onSpinStart?.();

      const finish = () => {
        const anim = animRef.current;
        if (!anim) return;
        const restRot = anim.startRotation + anim.totalRotation - OVERSHOOT;
        const settleFrom = restRot + OVERSHOOT;
        const s0 = performance.now();
        const settle = (t: number) => {
          const p = Math.min((t - s0) / 320, 1);
          const eased = 1 - Math.pow(1 - p, 2);
          const rot = settleFrom - OVERSHOOT * eased;
          setRotation(rot);
          currentRotationRef.current = rot;
          if (p < 1) {
            rafRef.current = requestAnimationFrame(settle);
          } else {
            setRotation(restRot);
            currentRotationRef.current = restRot;
            setIsAnimating(false);
            setPulse(true);
            setShowSparkles(true);
            window.setTimeout(() => setPulse(false), 420);
            window.setTimeout(() => setShowSparkles(false), 900);
            onSpinEnd?.(displayPrizes[anim.targetIdx], anim.targetIdx);
          }
        };
        rafRef.current = requestAnimationFrame(settle);
      };

      const animate = () => {
        if (!isSpinning) {
          setIsAnimating(false);
          return;
        }
        const anim = animRef.current;
        if (!anim) return;

        const elapsed = Date.now() - anim.startTime;
        const progress = Math.min(elapsed / anim.duration, 1);
        const eased = 1 - Math.pow(1 - progress, 4);
        const newRotation = anim.startRotation + anim.totalRotation * eased;

        const crossing = Math.floor(newRotation / segmentAngle);
        if (crossing !== dividerCountRef.current) {
          dividerCountRef.current = crossing;
          setPointerKick(k => k + 1);
          tick();
        }

        setRotation(newRotation);
        currentRotationRef.current = newRotation;

        if (progress < 1) {
          rafRef.current = requestAnimationFrame(animate);
        } else {
          finish();
        }
      };

      rafRef.current = requestAnimationFrame(animate);
    }
  }, [isSpinning, isAnimating, displayPrizes, segmentAngle, onSpinEnd, onSpinStart, tick]);

  useEffect(() => () => {
    if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
  }, []);

  const BULB_COUNT = 22;
  const BULB_RADIUS = OUTER_RADIUS + SIZE * 0.095;
  const BULB_COLORS = ["#fbbf24", "#f472b6", "#a78bfa", "#34d399", "#fb923c", "#60a5fa"];
  const BULB_SIZE = Math.max(7, SIZE * 0.028);

  const bulbs = useMemo(
    () =>
      Array.from({ length: BULB_COUNT }).map((_, i) => {
        const angle = (i * (360 / BULB_COUNT) - 90) * (Math.PI / 180);
        return {
          x: Math.cos(angle) * BULB_RADIUS,
          y: Math.sin(angle) * BULB_RADIUS,
          color: BULB_COLORS[i % BULB_COLORS.length],
          delay: i * (isSpinning ? 0.018 : 0.06),
        };
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [isSpinning, SIZE],
  );

  const reducedMotion = typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  return (
    <div className="relative flex items-center justify-center" ref={containerRef} tabIndex={0} style={{ width: SIZE + 70, height: SIZE + 150 }}>
      <button
        type="button"
        onClick={() => {
          setMuted(m => {
            const next = !m;
            try { localStorage.setItem("wheel-muted", next ? "1" : "0"); } catch { /* noop */ }
            return next;
          });
        }}
        aria-label={muted ? "Turn sound on" : "Mute sound"}
        className="absolute right-0 top-1 z-30 grid h-9 w-9 place-items-center rounded-full border border-white/15 bg-black/30 text-base backdrop-blur-md transition hover:bg-black/50"
      >
        {muted ? "🔇" : "🔊"}
      </button>

      <div
        className="absolute rounded-full"
        style={{
          width: SIZE + 64,
          height: SIZE + 64,
          background: "radial-gradient(circle, rgba(251,191,36,0.2) 0%, rgba(236,72,153,0.10) 45%, transparent 68%)",
          filter: "blur(14px)",
          zIndex: 0,
        }}
      />

      <div className="absolute inset-0" style={{ zIndex: 5 }}>
        {bulbs.map((b, i) => (
          <div
            key={i}
            className="absolute rounded-full"
            style={{
              width: BULB_SIZE,
              height: BULB_SIZE,
              backgroundColor: b.color,
              boxShadow: `0 0 ${BULB_SIZE}px ${b.color}`,
              left: `calc(50% + ${b.x}px)`,
              top: `calc(50% + ${b.y}px)`,
              transform: "translate(-50%, -50%)",
              animationName: "bulb-glow",
              animationDuration: isSpinning ? "0.45s" : "1.6s",
              animationTimingFunction: "ease-in-out",
              animationIterationCount: "infinite",
              animationDelay: `${b.delay}s`,
            }}
          />
        ))}
      </div>

      <div
        className="relative"
        style={{
          zIndex: 1,
          transform: `perspective(1100px) rotateX(12deg) scale(${pulse ? 1.055 : 1})`,
          transformOrigin: "center center",
          transition: "transform 220ms cubic-bezier(0.34, 1.56, 0.64, 1)",
        }}
      >
        {/* Premium 3D pedestal with the game's logo plaque */}
        <div aria-hidden className="absolute left-1/2 -translate-x-1/2" style={{ bottom: -SIZE * 0.055, width: SIZE * 0.42, height: SIZE * 0.115 }}>
          <div
            className="absolute inset-0"
            style={{
              clipPath: "polygon(20% 0, 80% 0, 100% 100%, 0 100%)",
              background: "linear-gradient(180deg, #43280B 0%, #7A4F0F 10%, #2B1B06 88%, #120A02 100%)",
              boxShadow: "inset 0 3px 8px rgba(255,215,130,0.3)",
            }}
          />
          {logoImage ? (
            <img
              src={wheelLogoUrl ?? ""}
              alt=""
              className="absolute left-1/2 top-[6%] h-[58%] -translate-x-1/2 object-contain"
            />
          ) : (
            <span className="absolute left-1/2 top-[22%] -translate-x-1/2 text-[10px] font-black tracking-widest text-amber-200/80">{brandFallback()}</span>
          )}
        </div>
        {/* floor shadow */}
        <div
          aria-hidden
          className="absolute left-1/2 -translate-x-1/2"
          style={{
            bottom: -SIZE * 0.105,
            width: SIZE * 0.86,
            height: SIZE * 0.11,
            borderRadius: "50%",
            background: "radial-gradient(ellipse, rgba(0,0,0,0.6) 0%, transparent 70%)",
            filter: "blur(10px)",
          }}
        />
        <canvas
          ref={canvasRef}
          width={SIZE * 2}
          height={SIZE * 2}
          onClick={onSpinTrigger}
          className="cursor-pointer"
          style={{
            width: SIZE,
            height: SIZE,
            filter: "drop-shadow(0 22px 46px rgba(0,0,0,0.6))",
          }}
        />
      </div>

      {/* Fixed pointer — red & gold */}
      <div
        className="absolute z-20"
        style={{
          top: -16,
          left: "50%",
          transform: "translateX(-50%)",
        }}
      >
        <div
          key={pointerKick}
          style={{
            width: 42,
            height: 46,
            marginLeft: -21,
            clipPath: "polygon(50% 100%, 0 14%, 20% 0, 80% 0, 100% 14%)",
            background: "linear-gradient(160deg, #FCA5A5 0%, #EF4444 34%, #B91C1C 58%, #F5C242 100%)",
            filter: "drop-shadow(0 8px 18px rgba(0,0,0,0.55))",
            transformOrigin: "50% 0%",
            animation: reducedMotion ? undefined : "pinhit 0.16s ease-out",
          }}
        />
        <div
          className="absolute rounded-full"
          style={{
            width: 24,
            height: 24,
            top: -13,
            left: "50%",
            transform: "translateX(-50%)",
            background: "linear-gradient(145deg, #FCA5A5 0%, #EF4444 40%, #FBBF24 100%)",
            boxShadow: "0 0 26px 9px rgba(239,68,68,0.65)",
          }}
        />
      </div>

      {showSparkles && !reducedMotion && (
        <div aria-hidden className="pointer-events-none absolute left-1/2 top-1/2 z-30" style={{ width: 0, height: 0 }}>
          {Array.from({ length: 14 }).map((_, i) => {
            const a = (i / 14) * Math.PI * 2 + 0.35;
            const dist = 60 + (i % 5) * 26;
            return (
              <span
                key={i}
                className="absolute text-lg"
                style={{
                  ["--dx" as string]: `${Math.cos(a) * dist}px`,
                  ["--dy" as string]: `${Math.sin(a) * dist}px`,
                  animation: "sparkfly 0.8s ease-out forwards",
                }}
              >
                {i % 3 === 0 ? "✨" : i % 3 === 1 ? "⭐" : "🌟"}
              </span>
            );
          })}
        </div>
      )}

      <style>{`
        @keyframes bulb-glow {
          0%, 100% { opacity: 0.6; transform: translate(-50%, -50%) scale(1); }
          50% { opacity: 1; transform: translate(-50%, -50%) scale(1.3); }
        }
        @keyframes pinhit {
          0% { transform: rotate(0deg); }
          40% { transform: rotate(-7deg); }
          100% { transform: rotate(0deg); }
        }
        @keyframes sparkfly {
          0% { transform: translate(0, 0) scale(0.4); opacity: 0; }
          15% { opacity: 1; }
          100% { transform: translate(var(--dx), var(--dy)) scale(1.15); opacity: 0; }
        }
        @media (prefers-reduced-motion: reduce) {
          .animate-pulse, [style*="pinhit"], [style*="sparkfly"] { animation: none !important; }
        }
      `}</style>
    </div>
  );
}

function brandFallback(): string {
  return "SPIN";
}
