// SB24 external-session WebSocket keeper.
//
// The provider portal opens a socket.io connection (path /agent-ws, websocket
// transport, cookie credentials) immediately after login and keeps it open
// for the lifetime of the session; the BFF session is tied to it. Cookie-only
// HTTP calls without a live socket let the provider expire the session within
// seconds (observed 2026-12-29). This keeper holds ONE such socket per active
// local agent session and surfaces the provider's own force-logout events
// (LOGOUT / FORCE_LOGOUT / TOKEN_EXPIRED / AUTH_FAILED) as session expiry.
//
// Server-side socket.io-client: cookie is replayed via extraHeaders.
// Runs from globalThis so dev hot-reloads reuse one registry.

import { Socket } from "socket.io-client";

const WS_PATH = "/agent-ws";
const TTL_FALLBACK_MS = 8 * 60 * 60 * 1000; // same bound as the agent session

interface KeeperEntry {
  socket: Socket;
  stopTimer: NodeJS.Timeout | null;
}

declare global {
  var __sb24WsKeepers: Map<string, KeeperEntry> | undefined;
}

const keepers = (globalThis.__sb24WsKeepers ??= new Map<string, KeeperEntry>());

/** Held open for the whole local session lifetime; closes on expiry/logout. */
export function startWsKeeper(input: {
  sessionId: string;
  serverUrl: string;
  cookieHeader: string;
  onForceLogout: (reason: string) => void;
}): void {
  stopWsKeeper(input.sessionId); // never two sockets for one session

  let origin: string;
  try {
    origin = new URL(input.serverUrl).origin;
  } catch {
    return; // invalid URL — nothing to hold; the report calls will surface it
  }

  const entry: KeeperEntry = {
    socket: undefined as never,
    stopTimer: setTimeout(() => stopWsKeeper(input.sessionId), TTL_FALLBACK_MS),
  };
  keepers.set(input.sessionId, entry);

  const force = (reason: string) => {
    stopWsKeeper(input.sessionId);
    try {
      input.onForceLogout(reason);
    } catch (e) {
      console.error("SB24 ws-keeper onForceLogout failed:", e);
    }
  };

  try {
    // dynamic import keeps this file usable in edge-less Node runtimes only —
    // the SB24 routes are Node. The constructor is sync once the module is
    // imported, so the keeper is ready immediately.
    const { io } = require("socket.io-client") as typeof import("socket.io-client");
    const socket = io(origin, {
      path: WS_PATH,
      transports: ["websocket"],
      reconnection: true,
      reconnectionAttempts: Infinity,
      reconnectionDelay: 1500,
      reconnectionDelayMax: 5000,
      extraHeaders: { cookie: input.cookieHeader },
    } as never);
    entry.socket = socket;

    socket.on("BALANCE", () => { /* provider balance push — ignored */ });
    socket.on("LOGOUT", () => force("LOGOUT"));
    socket.on("FORCE_LOGOUT", () => force("FORCE_LOGOUT"));
    socket.on("TOKEN_EXPIRED", () => force("TOKEN_EXPIRED"));
    socket.on("AUTH_FAILED", () => force("AUTH_FAILED"));
    socket.on("connect_error", (e: unknown) => {
      // Transient failures retrace via reconnection; a sustained one surfaces
      // through the provider 401s in report calls and the force handlers.
      console.error("SB24 ws-keeper connect_error:", String((e as Error)?.message ?? e).slice(0, 120));
    });
  } catch (e) {
    console.error("SB24 ws-keeper failed to start:", e);
  }
}

/** Close the socket for a session (on local revoke/expire/switch). */
export function stopWsKeeper(sessionId: string): void {
  const entry = keepers.get(sessionId);
  if (!entry) return;
  if (entry.stopTimer) clearTimeout(entry.stopTimer);
  try {
    entry.socket?.removeAllListeners?.();
    entry.socket?.disconnect?.();
  } catch {
    /* already closed */
  }
  keepers.delete(sessionId);
}
