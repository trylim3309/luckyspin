"use client";

import { useEffect } from "react";
import { LocalLoginForm } from "@/components/LocalLoginForm";

// Production: no CRM login of its own — SSO from the hosting luckyspin admin
// (same origin), and visitors without a session go to luckyspin's /admin/login.
// Local dev: the CRM runs standalone (its own port), so same-origin SSO cannot
// reach the luckyspin route. With NEXT_PUBLIC_CRM_LOCAL_LOGIN=1 the original
// login form is served against the local sandbox API instead.
export default function CrmLoginPage() {
  const localLogin = process.env.NEXT_PUBLIC_CRM_LOCAL_LOGIN === "1";

  useEffect(() => {
    if (!localLogin) {
      window.location.replace("/admin/login");
    }
  }, [localLogin]);

  if (!localLogin) {
    return (
      <div className="flex h-screen items-center justify-center">
        <div className="text-text-secondary">Redirecting to login...</div>
      </div>
    );
  }

  return <LocalLoginForm />;
}
