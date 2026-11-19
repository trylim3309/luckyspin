"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { ssoHandoff } from "@/lib/sso";

// Auth entry point for the TELE CRM when hosted under the luckyspin admin:
// exchange the luckyspin admin session for a CRM token (no separate login).
// If there is no admin session at all, fall through to luckyspin's login.
export default function HomePage() {
  const router = useRouter();

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const ok = await ssoHandoff();
      if (cancelled) return;
      // Local standalone dev (no luckyspin origin to SSO against) falls back
      // to the CRM's own login form; production falls through to luckyspin.
      router.replace(
        ok
          ? "/dashboard"
          : (process.env.NEXT_PUBLIC_CRM_LOCAL_LOGIN === "1" ? "/login" : "/admin/login")
      );
    })();
    return () => {
      cancelled = true;
    };
  }, [router]);

  return (
    <div className="flex h-screen items-center justify-center">
      <div className="text-text-secondary">Loading...</div>
    </div>
  );
}
