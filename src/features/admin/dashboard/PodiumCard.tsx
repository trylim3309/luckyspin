"use client";

import type { CSSProperties } from "react";

/**
 * Podium card = the real artwork from the approved leaderboard.png
 * (public/podium/{1,2,3}.png), with the name + count pill rendered live on
 * top. Geometry values were measured on the artwork itself, so the overlays
 * land exactly where the baked-in text used to sit. Don't hand-tune them
 * without re-measuring.
 */

type Rank = 1 | 2 | 3;

type Ring = { x: number; y: number; w: number; h: number };

const LAYOUT: Record<
  Rank,
  { aspect: string; nameCenter: number; nameLeft?: number; nameRight?: number; panelTop: number; panelBottom: number; pillTop: number; pillH: number; pillLeft: number; pillRight: number; shadow: string; pillBg: string; ring?: Ring }
> = {
  2: { aspect: "1024/733", nameCenter: 0.745, nameLeft: 0.06, nameRight: 0.06, panelTop: 0.0, panelBottom: 0.0, pillTop: 0.845, pillH: 0.1, pillLeft: 0.154, pillRight: 0.154, shadow: "none", pillBg: "rgba(255,255,255,1)", ring: { x: 0.3196, y: 0.0965, w: 0.36, h: 0.5029 } },
  1: { aspect: "1024/899", nameCenter: 0.755, nameLeft: 0.06, nameRight: 0.06, panelTop: 0.0, panelBottom: 0.0, pillTop: 0.82, pillH: 0.125, pillLeft: 0.135, pillRight: 0.135, shadow: "none", pillBg: "rgba(255,255,255,1)", ring: { x: 0.3355, y: 0.2062, w: 0.358, h: 0.4079 } },
  3: { aspect: "1024/706", nameCenter: 0.745, nameLeft: 0.06, nameRight: 0.06, panelTop: 0.0, panelBottom: 0.0, pillTop: 0.845, pillH: 0.1, pillLeft: 0.109, pillRight: 0.109, shadow: "none", pillBg: "rgba(255,255,255,1)", ring: { x: 0.3237, y: 0.091, w: 0.3511, h: 0.5096 } },
};

export default function PodiumCard({
  rank,
  name,
  count,
  photo,
}: {
  rank: Rank;
  name: string;
  count: number;
  photo?: string | null;
}) {
  const L = LAYOUT[rank];
  const center = rank === 1;
  const cardStyle: CSSProperties = {
    width: "100%",
    containerType: "inline-size",
    position: "relative",
  };
  return (
    <div className="flex flex-col items-center" style={cardStyle}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={`/podium/${rank}.png?v=113`}
        alt=""
        style={{
          width: "100%", height: "auto", display: "block",
          filter: L.shadow === "none" ? "none" : `drop-shadow(0 16px 22px ${L.shadow}) drop-shadow(0 4px 8px rgba(15, 20, 40, 0.14))`,
        }}
      />
      {L.ring && (
        <div
          style={{
            position: "absolute",
            left: `${L.ring.x * 100}%`,
            top: `${L.ring.y * 100}%`,
            width: `${L.ring.w * 100}%`,
            height: `${L.ring.h * 100}%`,
            borderRadius: "999px",
            overflow: "hidden",
            background: "#FFFFFF",
            display: "flex",
            alignItems: "flex-end",
            justifyContent: "center",
          }}
          aria-hidden
        >
          {photo ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={photo} alt="" style={{ width: "100%", height: "100%", objectFit: "cover" }} />
          ) : (
            <svg viewBox="0 0 24 24" style={{ width: "92%", transform: "translateY(6%)" }}>
              <circle cx="12" cy="8.2" r="4.6" fill="#94A3B8" />
              <path d="M2.5 24 C2.5 15.5 21.5 15.5 21.5 24 Z" fill="#94A3B8" />
            </svg>
          )}
        </div>
      )}
      <div
        style={{
          position: "absolute",
          left: `${(L.nameLeft ?? 5) * 100}%`, right: `${(L.nameRight ?? 5) * 100}%`,
          top: `${L.nameCenter * 100}%`,
          transform: "translateY(-56%)",
          textAlign: "center",
          fontWeight: 1000,
          color: "#1A1F33",
          letterSpacing: "-0.01em",
          fontSize: center ? "9cqw" : "7.6cqw",
          lineHeight: 1.15,
          whiteSpace: "nowrap",
          overflow: "hidden",
          textOverflow: "ellipsis",
        }}
      >
        {name}
      </div>
      <div
        style={{
          position: "absolute",
          left: "50%",
          top: `${L.pillTop * 100}%`,
          height: `${L.pillH * 100}%`,
          transform: "translateX(-50%)",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          gap: "1.4cqw",
          width: "max-content",
          padding: "0 3.2cqw",
          background: L.pillBg,
          backgroundImage: "linear-gradient(180deg, #FFFFFF 0%, #EDF3FC 55%, #E2EBF9 100%)",
          border: "1px solid rgba(255,255,255,0.85)",
          borderRadius: "999px",
          boxShadow: "0 12px 24px rgba(15,20,40,0.16), inset 0 2px 3px rgba(255,255,255,0.95), inset 0 -2px 4px rgba(30,60,120,0.07)",
        }}
      >
        <span
          style={{
            fontFamily: 'var(--font-geist-sans), "Segoe UI", system-ui, sans-serif',
            fontSize: center ? "8.6cqw" : "7.8cqw",
            fontWeight: 800,
            color: "#2563EB",
            fontVariantNumeric: "tabular-nums",
            lineHeight: 1,
          }}
        >
          {count}
        </span>
        <span
          style={{
            fontFamily: 'var(--font-geist-sans), "Segoe UI", system-ui, sans-serif',
            fontSize: center ? "5.4cqw" : "5cqw",
            fontWeight: 600,
            color: "#334155",
            letterSpacing: "0.02em",
            lineHeight: 1,
          }}
        >
          Customers
        </span>
      </div>
    </div>
  );
}
