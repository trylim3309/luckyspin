"use client";

import { useEffect } from "react";

// The TELE CRM no longer has its own login: under shared hosting with the
// luckyspin admin, authentication comes from /admin/telegram (SSO hand-off).
// Anyone landing here directly goes to the luckyspin admin login.
// Client-side redirect from a client component (not server redirect())
// guarantees a host-absolute path unaffected by this app's basePath.
export default function CrmLoginPage() {
  useEffect(() => {
    window.location.replace("/admin/login");
  }, []);

  return (
    <div className="flex h-screen items-center justify-center">
      <div className="text-text-secondary">Redirecting to login...</div>
    </div>
  );
}
