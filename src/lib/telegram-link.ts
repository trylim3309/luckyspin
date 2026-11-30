// Open a lead's Telegram chat, preferring the installed Telegram app.
// Click = straight attempt at the tg:// deep link (opens the app with no
// browser stopover, mobile and desktop alike). A t.me web tab opens only as
// a fallback when nothing took over within the grace window — i.e. Telegram
// is not installed on that device.

export function openTelegram(opts: { username?: string | null; userId?: string | null }) {
  const username = (opts.username ?? "").replace(/^@/, "").trim();
  const userId = (opts.userId ?? "").trim();

  // Deep link: username first (resolves anyone public); fall back to the
  // numeric Telegram ID for username-less leads (works in-app)
  const appUrl = username
    ? `tg://resolve?domain=${username}`
    : userId
      ? `tg://user?id=${userId}`
      : "";

  const webUrl = username
    ? `https://t.me/${username}`
    : null;

  if (!appUrl) return;

  // Mark "the app took over" via any leave-the-tab signal
  let left = false;
  const mark = () => { left = true; clearTimeout(fallback); };
  const fallback = setTimeout(() => {
    window.removeEventListener("blur", mark);
    window.removeEventListener("pagehide", mark);
    document.removeEventListener("visibilitychange", mark);
    if (!left && !document.hidden && webUrl) {
      // Telegram is not installed on this device — web fallback
      window.open(webUrl, "_blank");
    }
  }, 2500);

  window.addEventListener("blur", mark, { once: true });
  window.addEventListener("pagehide", mark, { once: true });
  document.addEventListener("visibilitychange", mark, { once: true });

  // Direct app attempt — no new tab, no browser stopover
  window.location.href = appUrl;
}
