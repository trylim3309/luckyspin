import Cookies from "js-cookie";

const SSO_FAIL_FLAG = "crm_sso_failed";

/**
 * Exchange the hosting luckyspin admin session for a CRM access token and
 * store it. Returns true when a usable token is available afterwards.
 */
export async function ssoHandoff(): Promise<boolean> {
  if (Cookies.get("auth_token")) return true;
  try {
    const res = await fetch("/api/admin/crm-token", { credentials: "include" });
    if (res.ok) {
      const data = await res.json();
      if (data.access_token) {
        Cookies.set("auth_token", data.access_token, {
          expires: 0.5,
          secure: process.env.NODE_ENV === "production",
          sameSite: "lax",
          path: "/",
        });
        return true;
      }
    }
  } catch {
    // network / 5xx — treat as failure
  }
  return false;
}

/** 401-recovery loop guard: stop redirect round-trips within one session. */
export function markSsoFailed(): void {
  sessionStorage.setItem(SSO_FAIL_FLAG, "1");
}

export function ssoFailedBefore(): boolean {
  return sessionStorage.getItem(SSO_FAIL_FLAG) === "1";
}
