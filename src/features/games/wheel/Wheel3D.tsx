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

  // Restore the viewer's mute preference (per-browser convenience)
  useEffect(() => {
    try {
      const saved = localStorage.getItem("wheel-muted");
      if (saved === "1") setMuted(true);
    } catch { /* private mode etc. */ }
  }, []);

  // Responsive sizing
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

  // Load logo image when URL changes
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

  // Exactly seven segments — the Lucky Spin pool is administered with seven
  // active prizes (admin contract); extra rows never render, keeping the
  // pointer↔prize math exact.
  const displayPrizes = useMemo(() => prizes.slice(0, SEGMENTS), [prizes]);
  const segmentAngle = displayPrizes.length > 0 ? 360 / displayPrizes.length : 360 / SEGMENTS;

  const SIZE = wheelSize;
  const CENTER = SIZE / 2;
  const OUTER_RADIUS = SIZE / 2 - 10;
  const CENTER_RADIUS = SIZE * 0.2;

  const getIcon = (prize: Prize) => prize.icon || PRIZE_ICONS[prize.type] || "🎰";

  // ── Tick sound (synthesised — no audio assets) + mute ──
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

  // ── Idle drift: the wheel never sits still ──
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
      ctx.clearRect(0, 0, SIZE * 2, SIZE * 2);
      ctx.save();
      ctx.translate(CENTER * 2, CENTER * 2);
      ctx.rotate((rotation * Math.PI) / 180);
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = "high";

      // (1) flat segment fills — exactly SEGMENTS wedges, 360/7 each
      displayPrizes.forEach((prize, i) => {
        const startAngle = ((i * segmentAngle) - 90) * (Math.PI / 180);
        const endAngle = (((i + 1) * segmentAngle) - 90) * (Math.PI / 180);
        const midAngle = (startAngle + endAngle) / 2;

        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.arc(0, 0, OUTER_RADIUS * 2, startAngle, endAngle);
        ctx.closePath();
        ctx.fillStyle = prize.color;
        ctx.fill();

        const textRadius = OUTER_RADIUS * 0.72 * 2;
        const textX = Math.cos(midAngle) * textRadius;
        const textY = Math.sin(midAngle) * textRadius;

        ctx.save();
        ctx.translate(textX, textY);

        if (prize.imgEl && prize.imgEl.complete) {
          const img = prize.imgEl;
          const imgSize = SIZE * 0.33;

          ctx.save();
          ctx.imageSmoothingEnabled = true;
          ctx.imageSmoothingQuality = "high";
          ctx.beginPath();
          ctx.rect(-imgSize / 2, -imgSize / 2, imgSize, imgSize);
          ctx.clip();

          const scale = Math.max(imgSize / img.width, imgSize / img.height);
          const w = img.width * scale;
          const h = img.height * scale;
          ctx.drawImage(img, -w / 2, -h / 2, w, h);
          ctx.restore();
        } else {
          ctx.font = `${SIZE * 0.13}px sans-serif`;
          ctx.textAlign = "center";
          ctx.textBaseline = "middle";
          ctx.fillStyle = "#ffffff";
          ctx.shadowColor = "rgba(0,0,0,0.55)";
          ctx.shadowBlur = 10;
          ctx.fillText(getIcon(prize), 0, 0);
          ctx.shadowColor = "transparent";
        }
        ctx.restore();
      });

      // (2) gem facets: alternate wedges catch light differently
      displayPrizes.forEach((_, i) => {
        const startAngle = ((i * segmentAngle) - 90) * (Math.PI / 180);
        const endAngle = (((i + 1) * segmentAngle) - 90) * (Math.PI / 180);
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.arc(0, 0, OUTER_RADIUS * 2, startAngle, endAngle);
        ctx.closePath();
        ctx.fillStyle = i % 2 === 0 ? "rgba(255,255,255,0.05)" : "rgba(0,0,0,0.06)";
        ctx.fill();
      });

      // (3) conical depth: bright near hub → dark at rim
      const depth = ctx.createRadialGradient(0, 0, OUTER_RADIUS * 2 * 0.05, 0, 0, OUTER_RADIUS * 2);
      depth.addColorStop(0, "rgba(255,255,255,0.10)");
      depth.addColorStop(0.3, "rgba(255,255,255,0)");
      depth.addColorStop(0.62, "rgba(0,0,0,0.03)");
      depth.addColorStop(1, "rgba(0,0,0,0.38)");
      ctx.beginPath();
      ctx.arc(0, 0, OUTER_RADIUS * 2, 0, Math.PI * 2);
      ctx.fillStyle = depth;
      ctx.fill();

      // (4) GOLD METALLIC DIVIDERS between all seven segments
      const dividerGrad = ctx.createLinearGradient(-OUTER_RADIUS * 2, -OUTER_RADIUS * 2, OUTER_RADIUS * 2, OUTER_RADIUS * 2);
      dividerGrad.addColorStop(0, "#FFF7DE");
      dividerGrad.addColorStop(0.35, "#F5C242");
      dividerGrad.addColorStop(0.55, "#8C5A0A");
      dividerGrad.addColorStop(0.8, "#F5C242");
      dividerGrad.addColorStop(1, "#FFF7DE");
      displayPrizes.forEach((_, i) => {
        const angle = ((i * segmentAngle) - 90) * (Math.PI / 180);
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(Math.cos(angle) * OUTER_RADIUS * 2, Math.sin(angle) * OUTER_RADIUS * 2);
        ctx.strokeStyle = dividerGrad;
        ctx.lineWidth = Math.max(5, SIZE * 0.017);
        ctx.shadowColor = "rgba(0,0,0,0.35)";
        ctx.shadowBlur = 5;
        ctx.stroke();
        ctx.shadowColor = "transparent";
      });

      // (5) gold pegs at the rim, one per divider
      displayPrizes.forEach((_, i) => {
        const angle = ((i * segmentAngle) - 90) * (Math.PI / 180);
        const px = Math.cos(angle) * (OUTER_RADIUS * 2 - SIZE * 0.032);
        const py = Math.sin(angle) * (OUTER_RADIUS * 2 - SIZE * 0.032);
        const pg = ctx.createRadialGradient(px - 3, py - 4, 1, px, py, SIZE * 0.024);
        pg.addColorStop(0, "#FFF7ED");
        pg.addColorStop(0.45, "#FBBF24");
        pg.addColorStop(1, "#92400E");
        ctx.beginPath();
        ctx.arc(px, py, SIZE * 0.021, 0, Math.PI * 2);
        ctx.shadowColor = "rgba(0,0,0,0.5)";
        ctx.shadowBlur = 6;
        ctx.fillStyle = pg;
        ctx.fill();
        ctx.shadowColor = "transparent";
      });

      // (6) white inner ring
      ctx.beginPath();
      ctx.arc(0, 0, OUTER_RADIUS * 2, 0, Math.PI * 2);
      ctx.strokeStyle = "rgba(255,255,255,0.9)";
      ctx.lineWidth = SIZE * 0.012;
      ctx.stroke();

      // (7) dark bevel + gold metallic frame (the wheel body)
      ctx.beginPath();
      ctx.arc(0, 0, OUTER_RADIUS * 2 + SIZE * 0.006, 0, Math.PI * 2);
      ctx.strokeStyle = "#241238";
      ctx.lineWidth = SIZE * 0.05;
      ctx.stroke();

      const rim = ctx.createLinearGradient(-OUTER_RADIUS * 2.2, -OUTER_RADIUS * 2.2, OUTER_RADIUS * 2.2, OUTER_RADIUS * 2.2);
      rim.addColorStop(0, "#FDE68A");
      rim.addColorStop(0.26, "#F59E0B");
      rim.addColorStop(0.48, "#FFFBEB");
      rim.addColorStop(0.7, "#B45309");
      rim.addColorStop(0.87, "#F5C242");
      rim.addColorStop(1, "#FDE68A");
      ctx.beginPath();
      ctx.arc(0, 0, OUTER_RADIUS * 2 + SIZE * 0.052, 0, Math.PI * 2);
      ctx.strokeStyle = rim;
      ctx.lineWidth = SIZE * 0.032;
      ctx.shadowColor = "rgba(251,191,36,0.65)";
      ctx.shadowBlur = 24;
      ctx.stroke();
      ctx.shadowColor = "transparent";

      // (8) RAISED gold star centerpiece (extruded: dark copy under lit copy)
      const hubR = CENTER_RADIUS * 2 * 1.06;
      const hubRing = ctx.createLinearGradient(0, -hubR - SIZE * 0.02, 0, hubR + SIZE * 0.02);
      hubRing.addColorStop(0, "#FDE68A");
      hubRing.addColorStop(0.4, "#F59E0B");
      hubRing.addColorStop(0.55, "#B45309");
      hubRing.addColorStop(0.8, "#FBBF24");
      hubRing.addColorStop(1, "#FDE68A");
      ctx.beginPath();
      ctx.arc(0, 0, hubR + SIZE * 0.024, 0, Math.PI * 2);
      ctx.shadowColor = "rgba(0,0,0,0.55)";
      ctx.shadowBlur = 22;
      ctx.fillStyle = hubRing;
      ctx.fill();
      ctx.shadowColor = "transparent";

      ctx.beginPath();
      ctx.arc(0, 0, hubR, 0, Math.PI * 2);
      const hubPlate = ctx.createRadialGradient(-hubR * 0.35, -hubR * 0.4, hubR * 0.1, 0, 0, hubR);
      hubPlate.addColorStop(0, "#FFE9A8");
      hubPlate.addColorStop(0.55, "#F0B429");
      hubPlate.addColorStop(1, "#8A5A0B");
      ctx.fillStyle = hubPlate;
      ctx.fill();

      const star = (r: number, offX: number, offY: number, alpha: number, fill: string | CanvasGradient) => {
        ctx.beginPath();
        const spikes = 5;
        const innerR = r * 0.5;
        for (let s = 0; s < spikes * 2; s++) {
          const rad = s % 2 === 0 ? r : innerR;
          const a = ((s * Math.PI) / spikes) - Math.PI / 2;
          const x = Math.cos(a) * rad + offX;
          const y = Math.sin(a) * rad + offY;
          if (s === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.closePath();
        ctx.globalAlpha = alpha;
        ctx.fillStyle = fill;
        ctx.fill();
        ctx.globalAlpha = 1;
      };
      star(hubR * 0.8, 4, 6, 0.35, "rgba(60,32,4,0.9)");
      const starGrad = ctx.createLinearGradient(0, -hubR * 0.8, 0, hubR * 0.8);
      starGrad.addColorStop(0, "#FEF9C3");
      starGrad.addColorStop(0.5, "#F5C242");
      starGrad.addColorStop(1, "#B45309");
      star(hubR * 0.8, 0, 0, 1, starGrad);
      // star bevel stroke
      ctx.beginPath();
      for (let spt = 0; spt < 10; spt++) {
        const rad = spt % 2 === 0 ? hubR * 0.8 : hubR * 0.4;
        const a = ((spt * Math.PI) / 5) - Math.PI / 2;
        const x = Math.cos(a) * rad;
        const y = Math.sin(a) * rad;
        if (spt === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.closePath();
      ctx.strokeStyle = "rgba(255,255,255,0.7)";
      ctx.lineWidth = SIZE * 0.006;
      ctx.stroke();

      // team/game logo in a small badge at the star's center (if provided)
      const badgeR = hubR * 0.42;
      ctx.beginPath();
      ctx.arc(0, 0, badgeR + SIZE * 0.008, 0, Math.PI * 2);
      ctx.fillStyle = "#1B1233";
      ctx.fill();
      if (logoImage && logoImage.complete) {
        ctx.save();
        ctx.beginPath();
        ctx.arc(0, 0, badgeR, 0, Math.PI * 2);
        ctx.clip();
        const scale = Math.min((badgeR * 2) / logoImage.width, (badgeR * 2) / logoImage.height);
        ctx.drawImage(
          logoImage,
          -logoImage.width * scale / 2,
          -logoImage.height * scale / 2,
          logoImage.width * scale,
          logoImage.height * scale
        );
        ctx.restore();
      }
      ctx.beginPath();
      ctx.arc(0, -badgeR * 0.4, badgeR * 0.7, 0, Math.PI * 2);
      const badgeShine = ctx.createRadialGradient(0, -badgeR * 0.4, 0, 0, -badgeR * 0.4, badgeR * 0.7);
      badgeShine.addColorStop(0, "rgba(255,255,255,0.25)");
      badgeShine.addColorStop(1, "rgba(255,255,255,0)");
      ctx.fillStyle = badgeShine;
      ctx.fill();

      ctx.restore();

      // (9) stable lighting overlays — do NOT rotate with the wheel
      ctx.save();
      ctx.beginPath();
      ctx.arc(CENTER * 2, CENTER * 2, OUTER_RADIUS * 2 + SIZE * 0.05, 0, Math.PI * 2);
      ctx.clip();
      const sheen = ctx.createLinearGradient(0, CENTER * 2 - OUTER_RADIUS * 2, 0, CENTER * 2);
      sheen.addColorStop(0, "rgba(255,255,255,0.22)");
      sheen.addColorStop(0.42, "rgba(255,255,255,0.04)");
      sheen.addColorStop(1, "rgba(255,255,255,0)");
      ctx.fillStyle = sheen;
      ctx.fillRect(0, 0, SIZE * 2, SIZE * 2);
      const curv = ctx.createRadialGradient(CENTER * 2, CENTER * 2, OUTER_RADIUS * 2 * 0.58, CENTER * 2, CENTER * 2, OUTER_RADIUS * 2 + SIZE * 0.04);
      curv.addColorStop(0, "rgba(0,0,0,0)");
      curv.addColorStop(1, "rgba(0,0,0,0.35)");
      ctx.fillStyle = curv;
      ctx.fillRect(0, 0, SIZE * 2, SIZE * 2);
      ctx.restore();

      // (10) visible SIDE THICKNESS — dark cylinder edge at the wheel bottom
      const sideDepth = SIZE * 0.045;
      ctx.save();
      ctx.beginPath();
      ctx.arc(CENTER * 2, CENTER * 2 - sideDepth * 0.45, OUTER_RADIUS * 2 + SIZE * 0.028, Math.PI * 0.18, Math.PI * 0.82);
      const sideGrad = ctx.createLinearGradient(0, CENTER * 2, 0, CENTER * 2 + sideDepth * 2);
      sideGrad.addColorStop(0, "#6B4A0E");
      sideGrad.addColorStop(0.5, "#3B2707");
      sideGrad.addColorStop(1, "#1B1207");
      ctx.strokeStyle = sideGrad;
      ctx.lineWidth = sideDepth * 1.9;
      ctx.lineCap = "butt";
      ctx.stroke();
      ctx.restore();
    });
  }, [rotation, displayPrizes, segmentAngle, logoImage]);

  // ── Spin engine: accelerate → coast → ease-out → overshoot settle ──
  useEffect(() => {
    if (isSpinning && !isAnimating) {
      const DURATION = 5600; // premium spins: 5–7s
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

      // EXACT alignment: segment center beneath the 12-o'clock pointer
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
            // final exact correction — zero accumulated drift across spins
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

        // divider crossed the fixed pointer? → pin bounce + tick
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

  // Cancel any in-flight spin animation on unmount
  useEffect(() => () => {
    if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
  }, []);

  const BULB_COUNT = 22;
  const BULB_RADIUS = OUTER_RADIUS + SIZE * 0.085;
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
    <div className="relative flex items-center justify-center" ref={containerRef} tabIndex={0} style={{ width: SIZE + 70, height: SIZE + 130 }}>
      {/* mute control — sound effects are optional per player */}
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
          width: SIZE + 60,
          height: SIZE + 60,
          background: "radial-gradient(circle, rgba(251,191,36,0.18) 0%, rgba(236,72,153,0.10) 45%, transparent 68%)",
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
        {/* Premium 3D pedestal beneath the wheel */}
        <div aria-hidden className="absolute left-1/2 -translate-x-1/2" style={{ bottom: -SIZE * 0.02, width: SIZE * 0.34, height: SIZE * 0.075 }}>
          <div
            style={{
              width: "100%",
              height: "100%",
              clipPath: "polygon(18% 0, 82% 0, 100% 100%, 0 100%)",
              background: "linear-gradient(180deg, #3B2707 0%, #6B4A0E 8%, #2B1B06 90%)",
              boxShadow: "inset 0 2px 6px rgba(255,215,130,0.25)",
            }}
          />
          <div
            className="absolute left-1/2 -translate-x-1/2"
            style={{ bottom: -6, width: "118%", height: 10, borderRadius: 999, background: "linear-gradient(180deg, #8A5A0B, #3B2707)" }}
          />
        </div>
        {/* floor shadow */}
        <div
          aria-hidden
          className="absolute left-1/2 -translate-x-1/2"
          style={{
            bottom: -SIZE * 0.075,
            width: SIZE * 0.82,
            height: SIZE * 0.1,
            borderRadius: "50%",
            background: "radial-gradient(ellipse, rgba(0,0,0,0.55) 0%, transparent 70%)",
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
            filter: "drop-shadow(0 20px 42px rgba(0,0,0,0.55))",
          }}
        />
      </div>

      {/* Fixed pointer — red & gold, kicks on divider crossings */}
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

      {/* golden sparkles on a win */}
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
