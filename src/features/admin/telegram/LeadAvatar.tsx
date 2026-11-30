"use client";

import { useState } from "react";

// Lead avatar: real Telegram profile photo cached by the MDM system,
// served same-origin through /api/admin/telegram/lead-photo (proxied server
// side — same reachability as the Sync from MDM button). Falls back to the
// gradient initial when the photo is missing or MDM is unreachable, so
// broken images never appear.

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

  if (failed) {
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
      src={`/api/admin/telegram/lead-photo?telegramUserId=${telegramUserId}`}
      alt={name || "avatar"}
      width={size}
      height={size}
      onError={() => setFailed(true)}
      className="rounded-full object-cover flex-shrink-0 bg-[#E8ECF7]"
      style={{ width: size, height: size }}
    />
  );
}
