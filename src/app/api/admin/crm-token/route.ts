import crypto from "crypto";
import { NextRequest, NextResponse } from "next/server";

// SSO hand-off for TELE CRM: luckyspin admin session -> CRM access token.
// The CRM (tele/crm-backend) verifies HS256 JWTs {sub, email, role, type:"access"}
// with CRM_JWT_SECRET_KEY, so we mint that token directly here. The identity
// is the CRM super-admin service account, shared by all luckyspin admins.

const CRM_ADMIN_STAFF_ID = process.env.CRM_ADMIN_STAFF_ID || "";
const CRM_ADMIN_EMAIL = process.env.CRM_ADMIN_EMAIL || "admin@company.com";
const CRM_JWT_SECRET = process.env.CRM_JWT_SECRET_KEY || "";
// CRM default via settings.jwt_access_token_expire_minutes is 60 min
const TOKEN_TTL_SECONDS = 60 * 60;

function b64url(input: Buffer | string): string {
  return Buffer.from(input)
    .toString("base64")
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
}

function signCrmToken(staffId: string, email: string): string | null {
  if (!CRM_JWT_SECRET || !staffId) return null;
  const header = { alg: "HS256", typ: "JWT" };
  const payload = {
    sub: staffId,
    email,
    role: "admin",
    type: "access",
    exp: Math.floor(Date.now() / 1000) + TOKEN_TTL_SECONDS,
  };
  const unsigned = `${b64url(JSON.stringify(header))}.${b64url(JSON.stringify(payload))}`;
  const sig = b64url(
    crypto.createHmac("sha256", CRM_JWT_SECRET).update(unsigned).digest()
  );
  return `${unsigned}.${sig}`;
}

export async function GET(req: NextRequest) {
  const adminSession = req.cookies.get("admin_session");
  if (!adminSession) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const session = JSON.parse(
      Buffer.from(adminSession.value, "base64").toString()
    );
    if (session.type !== "admin") {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const token = signCrmToken(CRM_ADMIN_STAFF_ID, CRM_ADMIN_EMAIL);
    if (!token) {
      return NextResponse.json(
        { error: "CRM SSO not configured" },
        { status: 500 }
      );
    }

    return NextResponse.json({ access_token: token });
  } catch {
    return NextResponse.json({ error: "Invalid session" }, { status: 401 });
  }
}
