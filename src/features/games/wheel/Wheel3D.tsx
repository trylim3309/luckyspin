"use client";

import React, { useState, useEffect, useRef } from "react";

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

export function Wheel3D({ prizes, onSpinStart, onSpinEnd, isSpinning = false, onSpinTrigger, targetSegment, targetPrizeId, wheelLogoUrl }: Wheel3DProps) {
  const [rotation, setRotation] = useState(0);
  const [isAnimating, setIsAnimating] = useState(false);
  const [pulse, setPulse] = useState(false);
  const [wheelSize, setWheelSize] = useState(480);
  const [logoImage, setLogoImage] = useState<HTMLImageElement | null>(null);
  const currentRotationRef = useRef<number>(0);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const targetSegmentRef = useRef<number | undefined>(targetSegment);
  const targetPrizeIdRef = useRef<string | undefined>(targetPrizeId);
  const animRef = useRef<{ startTime: number; duration: number; totalRotation: number; startRotation: number; targetIdx: number } | null>(null);
  const rafRef = useRef<number | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);

  // Responsive sizing
  useEffect(() => {
    const updateSize = () => {
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      const maxSize = Math.min(vw - 40, vh * 0.55, 480);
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

  const displayPrizes = prizes.slice(0, 8);
  const segmentAngle = displayPrizes.length > 0 ? 360 / displayPrizes.length : 45;

  const SIZE = wheelSize;
  const CENTER = SIZE / 2;
  const OUTER_RADIUS = SIZE / 2 - 10;
  const CENTER_RADIUS = SIZE * 0.2;

  const getIcon = (prize: Prize) => prize.icon || PRIZE_ICONS[prize.type] || "🎰";

  // ── Idle drift: the wheel never sits still (very slow, feels alive) ──
  useEffect(() => {
    if (isSpinning) return; // the spin loop owns rotation while rolling
    let raf = 0;
    let last = performance.now();
    const tick = (t: number) => {
      const dt = Math.min(t - last, 64);
      last = t;
      // ≈ 3.4°/s — a lazy, enticing drift
      const delta = dt * 0.006;
      currentRotationRef.current += delta;
      setRotation(currentRotationRef.current);
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [isSpinning]);

  // ── Canvas rendering ─────────────────────────────────────────────────
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const imagePromises = displayPrizes.map((prize) => {
      if (prize.imageUrl) {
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

      // (1) flat segment fills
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

        ctx.strokeStyle = "rgba(255,255,255,0.35)";
        ctx.lineWidth = 5;
        ctx.stroke();

        const textRadius = OUTER_RADIUS * 0.7 * 2;
        const textX = Math.cos(midAngle) * textRadius;
        const textY = Math.sin(midAngle) * textRadius;

        ctx.save();
        ctx.translate(textX, textY);

        if (prize.imgEl && prize.imgEl.complete) {
          const img = prize.imgEl;
          const imgSize = SIZE * 0.34;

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

      // (2) gem facets: alternate wedges catch the light differently
      displayPrizes.forEach((_, i) => {
        const startAngle = ((i * segmentAngle) - 90) * (Math.PI / 180);
        const endAngle = (((i + 1) * segmentAngle) - 90) * (Math.PI / 180);
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.arc(0, 0, OUTER_RADIUS * 2, startAngle, endAngle);
        ctx.closePath();
        ctx.fillStyle = i % 2 === 0 ? "rgba(255,255,255,0.045)" : "rgba(0,0,0,0.055)";
        ctx.fill();
      });

      // (3) conical depth: bright at hub → dark at rim (a real cone)
      const depth = ctx.createRadialGradient(0, 0, OUTER_RADIUS * 2 * 0.05, 0, 0, OUTER_RADIUS * 2);
      depth.addColorStop(0, "rgba(255,255,255,0.10)");
      depth.addColorStop(0.3, "rgba(255,255,255,0.0)");
      depth.addColorStop(0.62, "rgba(0,0,0,0.03)");
      depth.addColorStop(1, "rgba(0,0,0,0.38)");
      ctx.beginPath();
      ctx.arc(0, 0, OUTER_RADIUS * 2, 0, Math.PI * 2);
      ctx.fillStyle = depth;
      ctx.fill();

      // (4) separators gloss
      displayPrizes.forEach((_, i) => {
        const angle = ((i * segmentAngle) - 90) * (Math.PI / 180);
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(Math.cos(angle) * OUTER_RADIUS * 2, Math.sin(angle) * OUTER_RADIUS * 2);
        ctx.strokeStyle = "rgba(255,255,255,0.5)";
        ctx.lineWidth = 5;
        ctx.stroke();
      });

      // (5) gold pegs at segment boundaries (pinball studs)
      displayPrizes.forEach((_, i) => {
        const angle = ((i * segmentAngle) - 90) * (Math.PI / 180);
        const px = Math.cos(angle) * (OUTER_RADIUS * 2 - SIZE * 0.03);
        const py = Math.sin(angle) * (OUTER_RADIUS * 2 - SIZE * 0.03);
        const pg = ctx.createRadialGradient(px - 3, py - 4, 1, px, py,SIZE * 0.024);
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

      // (6) white inner ring separating face from the metal
      ctx.beginPath();
      ctx.arc(0, 0, OUTER_RADIUS * 2, 0, Math.PI * 2);
      ctx.strokeStyle = "rgba(255,255,255,0.85)";
      ctx.lineWidth = SIZE * 0.012;
      ctx.stroke();

      // (7) deep bezel ring (rotates with wheel but is rotation-invariant)
      ctx.beginPath();
      ctx.arc(0, 0, OUTER_RADIUS * 2 + SIZE * 0.006, 0, Math.PI * 2);
      ctx.strokeStyle = "#1F1235";
      ctx.lineWidth = SIZE * 0.052;
      ctx.stroke();

      // (8) metallic gold band around the bezel
      const rim = ctx.createLinearGradient(-OUTER_RADIUS * 2.2, -OUTER_RADIUS * 2.2, OUTER_RADIUS * 2.2, OUTER_RADIUS * 2.2);
      rim.addColorStop(0, "#FDE68A");
      rim.addColorStop(0.28, "#F59E0B");
      rim.addColorStop(0.5, "#FFFBEB");
      rim.addColorStop(0.7, "#B45309");
      rim.addColorStop(1, "#FBBF24");
      ctx.beginPath();
      ctx.arc(0, 0, OUTER_RADIUS * 2 + SIZE * 0.052, 0, Math.PI * 2);
      ctx.strokeStyle = rim;
      ctx.lineWidth = SIZE * 0.03;
      ctx.shadowColor = "rgba(251,191,36,0.6)";
      ctx.shadowBlur = 22;
      ctx.stroke();
      ctx.shadowColor = "transparent";

      // (9) 3D beveled hub
      const hubR = CENTER_RADIUS * 2;
      const hubRing = ctx.createLinearGradient(0, -hubR - SIZE * 0.02, 0, hubR + SIZE * 0.02);
      hubRing.addColorStop(0, "#FDE68A");
      hubRing.addColorStop(0.4, "#F59E0B");
      hubRing.addColorStop(0.55, "#B45309");
      hubRing.addColorStop(0.8, "#FBBF24");
      hubRing.addColorStop(1, "#FDE68A");
      ctx.beginPath();
      ctx.arc(0, 0, hubR + SIZE * 0.022, 0, Math.PI * 2);
      ctx.shadowColor = "rgba(0,0,0,0.55)";
      ctx.shadowBlur = 20;
      ctx.fillStyle = hubRing;
      ctx.fill();
      ctx.shadowColor = "transparent";

      ctx.beginPath();
      ctx.arc(0, 0, hubR, 0, Math.PI * 2);
      const hubPlate = ctx.createRadialGradient(-hubR * 0.4, -hubR * 0.45, hubR * 0.1, 0, 0, hubR);
      hubPlate.addColorStop(0, "#3B4A63");
      hubPlate.addColorStop(1, "#0B1220");
      ctx.fillStyle = hubPlate;
      ctx.fill();

      const logoRadius = hubR - 4;
      if (logoImage && logoImage.complete) {
        ctx.save();
        ctx.beginPath();
        ctx.arc(0, 0, logoRadius, 0, Math.PI * 2);
        ctx.clip();
        const scale = Math.min((logoRadius * 2) / logoImage.width, (logoRadius * 2) / logoImage.height);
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
      ctx.arc(-hubR * 0.3, -hubR * 0.35, hubR * 0.55, 0, Math.PI * 2);
      const hubShine = ctx.createRadialGradient(-hubR * 0.3, -hubR * 0.35, 0, -hubR * 0.3, -hubR * 0.35, hubR * 0.55);
      hubShine.addColorStop(0, "rgba(255,255,255,0.24)");
      hubShine.addColorStop(1, "rgba(255,255,255,0)");
      ctx.fillStyle = hubShine;
      ctx.fill();

      ctx.restore();

      // (10) stable lighting overlays — do NOT rotate with the wheel
      ctx.save();
      ctx.beginPath();
      ctx.arc(CENTER * 2, CENTER * 2, OUTER_RADIUS * 2 + SIZE * 0.045, 0, Math.PI * 2);
      ctx.clip();
      const sheen = ctx.createLinearGradient(0, CENTER * 2 - OUTER_RADIUS * 2, 0, CENTER * 2);
      sheen.addColorStop(0, "rgba(255,255,255,0.20)");
      sheen.addColorStop(0.42, "rgba(255,255,255,0.03)");
      sheen.addColorStop(1, "rgba(255,255,255,0)");
      ctx.fillStyle = sheen;
      ctx.fillRect(0, 0, SIZE * 2, SIZE * 2);
      const curv = ctx.createRadialGradient(CENTER * 2, CENTER * 2, OUTER_RADIUS * 2 * 0.58, CENTER * 2, CENTER * 2, OUTER_RADIUS * 2 + SIZE * 0.04);
      curv.addColorStop(0, "rgba(0,0,0,0)");
      curv.addColorStop(1, "rgba(0,0,0,0.35)");
      ctx.fillStyle = curv;
      ctx.fillRect(0, 0, SIZE * 2, SIZE * 2);
      ctx.restore();
    });
  }, [rotation, displayPrizes, segmentAngle, logoImage]);

  // ── Spin engine: accelerate → coast → ease-out with overshoot settle ──
  useEffect(() => {
    if (isSpinning && !isAnimating) {
      const DURATION = 4400;
      const OVERSHOOT = 7; // degrees past the target, settles back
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
        // smooth settle from overshoot back to the rest position
        const s0 = performance.now();
        const settleFrom = restRot + OVERSHOOT;
        const settle = (t: number) => {
          const p = Math.min((t - s0) / 300, 1);
          const eased = 1 - Math.pow(1 - p, 2);
          const rot = settleFrom - OVERSHOOT * eased;
          setRotation(rot);
          currentRotationRef.current = rot;
          if (p < 1) {
            rafRef.current = requestAnimationFrame(settle);
          } else {
            setIsAnimating(false);
            setPulse(true);
            window.setTimeout(() => setPulse(false), 420);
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
        const eased = 1 - Math.pow(1 - progress, 4); // deep, creamy deceleration
        const newRotation = anim.startRotation + anim.totalRotation * eased;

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
  }, [isSpinning, isAnimating, displayPrizes, segmentAngle, onSpinEnd, onSpinStart]);

  // Cancel any in-flight spin animation on unmount
  useEffect(() => () => {
    if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
  }, []);

  const BULB_COUNT = 26;
  const BULB_RADIUS = OUTER_RADIUS + SIZE * 0.085;
  const BULB_COLORS = ["#fbbf24", "#f472b6", "#a78bfa", "#34d399", "#fb923c", "#60a5fa"];
  const BULB_SIZE = Math.max(7, SIZE * 0.028);

  return (
    <div className="relative flex items-center justify-center" ref={containerRef} tabIndex={0} style={{ width: SIZE + 70, height: SIZE + 90 }}>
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
        {Array.from({ length: BULB_COUNT }).map((_, i) => {
          const angle = (i * (360 / BULB_COUNT) - 90) * (Math.PI / 180);
          const x = Math.cos(angle) * BULB_RADIUS;
          const y = Math.sin(angle) * BULB_RADIUS;
          return (
            <div
              key={i}
              className="absolute rounded-full"
              style={{
                width: BULB_SIZE,
                height: BULB_SIZE,
                backgroundColor: BULB_COLORS[i % BULB_COLORS.length],
                boxShadow: `0 0 ${BULB_SIZE}px ${BULB_COLORS[i % BULB_COLORS.length]}`,
                left: `calc(50% + ${x}px)`,
                top: `calc(50% + ${y}px)`,
                transform: "translate(-50%, -50%)",
                animationName: "bulb-glow",
                animationDuration: isSpinning ? "0.45s" : "1.6s",
                animationTimingFunction: "ease-in-out",
                animationIterationCount: "infinite",
                animationDelay: `${i * (isSpinning ? 0.018 : 0.06)}s`,
              }}
            />
          );
        })}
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
        {/* floor shadow under the wheel */}
        <div
          aria-hidden
          className="absolute left-1/2 -translate-x-1/2"
          style={{
            bottom: -SIZE * 0.055,
            width: SIZE * 0.78,
            height: SIZE * 0.09,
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

      <div
        className="absolute z-20"
        style={{
          top: -20,
          left: "50%",
          transform: "translateX(-50%)",
        }}
      >
        {/* 3D pointer pin */}
        <div
          style={{
            width: 40,
            height: 44,
            marginLeft: -20,
            clipPath: "polygon(50% 100%, 0 12%, 22% 0, 78% 0, 100% 12%)",
            background: "linear-gradient(160deg, #FEF3C7 0%, #FBBF24 40%, #B45309 100%)",
            filter: "drop-shadow(0 8px 18px rgba(0,0,0,0.55))",
          }}
        />
        <div
          className="absolute rounded-full animate-pulse"
          style={{
            width: 22,
            height: 22,
            top: -12,
            left: "50%",
            transform: "translateX(-50%)",
            background: "linear-gradient(145deg, #fef3c7 0%, #fbbf24 100%)",
            boxShadow: "0 0 28px 8px rgba(251,191,36,0.8)",
          }}
        />
      </div>

      <style>{`
        @keyframes bulb-glow {
          0%, 100% { opacity: 0.6; transform: translate(-50%, -50%) scale(1); }
          50% { opacity: 1; transform: translate(-50%, -50%) scale(1.3); }
        }
        @media (prefers-reduced-motion: reduce) {
          .animate-pulse { animation: none !important; }
        }
      `}</style>
    </div>
  );
}
