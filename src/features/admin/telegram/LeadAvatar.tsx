"use client";

import { useState } from "react";

// Lead avatar: real Telegram profile photo cached by the MDM system at
// /api/files/leads/u_<telegram_user_id>.jpg. Falls back to the gradient
// initial when the photo is missing or the MDM host isn't reachable
// (e.g. production before MDM is hosted). Only renders the <img> while the
// photo actually loads, so 7k empty 404s never flash broken images.

export function LeadAvatar({
  telegramUserId,
  name,
  size = 28,
}: {
  telegramUserId: string;
  name: string;
  size?: number;
}) {
  const [failed, setFailed] = useState(false);
  const base = process.env.NEXT_PUBLIC_TELE_CRM_API_URL;

  if (!base || failed) {
    return (
      <div
        className="rounded-full flex items-center justify-center font-semibold text-white flex-shrink-0"
        style={{
          width: size,
          height: size,
          fontSize: Math.round(size * 0.4),
          background: "linear-gradient(135deg, #1D4ED8, #8B5CF6)",
        }}
      >
        {(name || "?").charAt(0).toUpperCase()}
      </div>
    );
  }

  return (
    <img
      src={`${base}/api/files/leads/u_${telegramUserId}.jpg`}
      alt={name || "avatar"}
      width={size}
      height={size}
      onError={() => setFailed(true)}
      className="rounded-full object-cover flex-shrink-0 bg-[#E8ECF7]"
      style={{ width: size, height: size }}
    />
  );
}
