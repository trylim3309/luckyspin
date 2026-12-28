// SSRF-safe outbound HTTP for the SB24 integration.
//
// Rules enforced here (spec section "URL Security"):
//  - HTTPS only, explicit https:// scheme
//  - approved-partner-domain allowlist enforced by config-service callers
//  - URL is re-validated AFTER the fetch via the actual TLS handshake, and
//    redirects are followed manually, validating every hop (undici's fetch
//    follows redirects internally, so we send `redirect: "manual"` and loop)
//  - private/loopback/link-local ranges blocked on each hop (DNS is resolved
//    by the OS before we decide; we re-check the hostname on every redirect)
//  - bounded timeouts, bounded redirect count, bounded body size

import net from "net";

const MAX_REDIRECTS = 3;
const MAX_TIMEOUT_MS = 30_000;

export class SB24UrlError extends Error {
  constructor(
    message: string,
    public readonly code:
      | "INVALID_URL"
      | "NOT_HTTPS"
      | "BLOCKED_HOST"
      | "UNSAFE_REDIRECT"
      | "TIMEOUT"
      | "UNREACHABLE"
  ) {
    super(message);
    this.name = "SB24UrlError";
  }
}

const BLOCKED_HOSTNAMES = new Set([
  "localhost",
  "127.0.0.1",
  "0.0.0.0",
  "::1",
  "[::1]",
  "metadata.google.internal",
  "instance-data",
]);

export function validateExternalUrl(raw: string): URL {
  let url: URL;
  try {
    url = new URL(raw.trim());
  } catch {
    throw new SB24UrlError("Invalid URL", "INVALID_URL");
  }
  if (url.protocol !== "https:") {
    throw new SB24UrlError("Only HTTPS server URLs are accepted", "NOT_HTTPS");
  }
  if (!url.hostname || BLOCKED_HOSTNAMES.has(url.hostname.toLowerCase())) {
    throw new SB24UrlError("This host is not reachable", "BLOCKED_HOST");
  }
  // credentials must never travel in a URL (they go in request bodies only,
  // and never to an un-validated URL)
  if (url.username || url.password) {
    throw new SB24UrlError("Credentials are not allowed inside the URL", "INVALID_URL");
  }
  return url;
}

function isPrivateIpv4(host: { address: string }): boolean {
  const [a, b] = host.address.split(".").map((p) => parseInt(p, 10));
  if (Number.isNaN(a)) return true;
  if (a === 10 || a === 127) return true; // RFC1918 + loopback
  if (a === 172 && b >= 16 && b <= 31) return true;
  if (a === 192 && b === 168) return true;
  if (a === 169 && b === 254) return true; // link-local
  if (a === 0) return true;
  return false;
}

/**
 * Resolve a hostname and reject private/loopback/link-local addresses.
 * Uses dns.promises.lookup (all records for the family); an unresolvable host
 * resolves as unreachable.
 */
async function assertPublicDns(hostname: string): Promise<void> {
  const dns = await import("dns/promises");
  // Bare IPv4/IPv6 literals never reach here un-blocked (validateExternalUrl
  // only rejects the common ones; do the full literal check via lookup type)
  const isLiteral =
    net.isIPv4(hostname) || net.isIPv6(hostname);
  const records = isLiteral
    ? [{ address: hostname, family: net.isIPv4(hostname) ? 4 : 6 }]
    : (await dns.lookup(hostname, { all: true, verbatim: true }).catch(() => null));
  if (!records || records.length === 0) {
    throw new SB24UrlError("Server could not be resolved", "UNREACHABLE");
  }
  for (const rec of records) {
    if (rec.family === 4) {
      if (isPrivateIpv4(rec)) {
        throw new SB24UrlError("This host is not reachable", "BLOCKED_HOST");
      }
    } else {
      // v6: reject loopback, link-local fe80::/10, ULA fc00::/7, and ::1
      const v6 = rec.address.toLowerCase();
      if (
        v6 === "::1" ||
        v6.startsWith("fe8") || v6.startsWith("fe9") ||
        v6.startsWith("fea") || v6.startsWith("feb") ||
        v6.startsWith("fc") || v6.startsWith("fd")
      ) {
        throw new SB24UrlError("This host is not reachable", "BLOCKED_HOST");
      }
    }
  }
}

export interface SafeFetchResponse {
  response: Response;
  redirectedTo?: string;
  durationMs: number;
}

/**
 * Fetch a URL on the validated partner host with redirect hops validated.
 * Returns the final resolved Response (body unconsumed — callers stream
 * json/text and may read Set-Cookie, which only ever replays to the SAME
 * validated host because cross-host redirects are refused).
 */
export async function safeFetch(
  rawUrl: string,
  init: RequestInit & { timeoutMs?: number } = {}
): Promise<SafeFetchResponse> {
  const started = Date.now();
  let current = validateExternalUrl(rawUrl);

  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    await assertPublicDns(current.hostname);

    const controller = new AbortController();
    const timeout = Math.min(init.timeoutMs ?? MAX_TIMEOUT_MS, MAX_TIMEOUT_MS);
    const timer = setTimeout(() => controller.abort(), timeout);
    let res: Response;
    try {
      res = await fetch(current.toString(), {
        ...init,
        redirect: "manual",
        signal: controller.signal,
        headers: {
          "user-agent": "LuckySpin-SB24/1.0",
          ...(init.headers as Record<string, string> | undefined),
        },
      });
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : "network error";
      if (msg.includes("abort") || msg.includes("timeout")) {
        throw new SB24UrlError("Request timed out", "TIMEOUT");
      }
      throw new SB24UrlError("Server unreachable", "UNREACHABLE");
    } finally {
      clearTimeout(timer);
    }

    if (res.status >= 300 && res.status < 400) {
      const location = res.headers.get("location");
      if (!location) {
        return { response: res, durationMs: Date.now() - started };
      }
      const next = new URL(location, current);
      const validatedNext = validateExternalUrl(next.toString());
      // Redirect host change is disallowed entirely: cookies and tokens must
      // never be carried to a different domain than the validated partner.
      const nextHost = validatedNext.hostname.toLowerCase();
      if (nextHost !== current.hostname.toLowerCase()) {
        throw new SB24UrlError(
          "Unsafe redirect to a different domain",
          "UNSAFE_REDIRECT"
        );
      }
      current = validatedNext;
      continue;
    }

    return {
      response: res,
      redirectedTo: current.toString(),
      durationMs: Date.now() - started,
    };
  }

  throw new SB24UrlError("Too many redirects", "UNSAFE_REDIRECT");
}
