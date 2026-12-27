// Centralised access to the Telegram WebApp SDK. index.html loads the vendored
// telegram-web-app.js asynchronously: the app is a radio first and must still
// render when that request hangs on a broken mobile/VPN path. On a healthy path
// `window.Telegram.WebApp` exists in BOTH contexts post-load:
//
//   - inside the Telegram client:    SDK populated by Telegram's WebView
//                                    inject, full functionality.
//   - standalone web (canonical URL,
//     web preview, e2e harness):     SDK populated by the CDN script,
//                                    platform === 'unknown', initData
//                                    === '', methods like openInvoice
//                                    silently no-op.
//
// That means the pre-T1.1 idiom `if (window.Telegram?.WebApp) …` no
// longer answers "are we inside Telegram?" - it now answers "is the
// SDK loaded?". Those questions used to be the same; after T1.1 they
// diverge. To keep the existing non-Telegram fallback paths reachable
// on the standalone build, callers split into two camps:
//
//   getTelegramWebApp()       use when the SDK degrades gracefully off
//                             the client - openLink, ready, expand,
//                             setHeaderColor, themeParams reads.
//
//   isInsideTelegramClient()  use as a strict gate before calling
//                             openInvoice, HapticFeedback, isActive,
//                             or any other client-only surface where
//                             the SDK silently no-ops outside Telegram
//                             and the non-Telegram fallback must run
//                             instead. The canonical signal is a
//                             non-empty `initData` - Telegram HMAC-
//                             signs initData and only fills it inside
//                             the client; on standalone web it is
//                             always an empty string.

import { reportClientEvent } from './observability';

// Fired by the async SDK tag in index.html after the vendored script executes.
// Every subscriber also snapshots immediately on mount, so there is no race if
// the script won before React mounted; this event covers the opposite ordering.
export const TELEGRAM_SDK_READY_EVENT = 'radioatlas:telegram-sdk-ready';

export const subscribeTelegramSdkReady = (callback: () => void): (() => void) => {
  if (typeof window === 'undefined') return () => {};
  window.addEventListener(TELEGRAM_SDK_READY_EVENT, callback);
  return () => window.removeEventListener(TELEGRAM_SDK_READY_EVENT, callback);
};

export type TelegramWebApp = NonNullable<NonNullable<Window['Telegram']>['WebApp']>;

export type TelegramOpenLinkOptions = { try_instant_view?: boolean };

const readWindowTelegram = (): TelegramWebApp | null => {
  if (typeof window === 'undefined') return null;
  return window.Telegram?.WebApp ?? null;
};

export const getTelegramWebApp = (): TelegramWebApp | null => readWindowTelegram();

export const isInsideTelegramClient = (): boolean => {
  const tg = readWindowTelegram();
  return Boolean(tg?.initData);
};

// Consolidates the "use SDK openLink, otherwise window.open" branch
// that was duplicated in StationDetails.tsx and RadioContext.tsx.
// Safe to call on standalone web: the SDK's openLink is documented
// to fall back to a regular window.open internally, but we still
// guard with `?.openLink` in case the SDK isn't loaded (CDN down,
// script blocked by CSP).
export const openLinkOrFallback = (
  url: string,
  options?: TelegramOpenLinkOptions
): void => {
  const tg = readWindowTelegram();
  if (tg?.openLink) {
    tg.openLink(url, options);
    return;
  }
  if (typeof window !== 'undefined') {
    window.open(url, '_blank', 'noopener,noreferrer');
  }
};

// T1.2: physical-feedback ping for genuine playback transport + like
// clicks (play/pause, next/prev, favorite). Strict client-only gate -
// HapticFeedback on standalone web silently no-ops in the SDK but is
// conceptually a Telegram-runtime surface, and we want intent to be
// explicit in case a future SDK version changes its mind. Default
// 'light' per the T1.2 brief; expanded styles available for future
// callers but not wired anywhere today.
export type TelegramHapticStyle = 'light' | 'medium' | 'heavy' | 'rigid' | 'soft';

export const triggerHaptic = (style: TelegramHapticStyle = 'light'): void => {
  if (!isInsideTelegramClient()) return;
  const tg = readWindowTelegram();
  tg?.HapticFeedback?.impactOccurred?.(style);
};

// T1.2b: selection tick for moving between discrete choices — tab switch,
// segmented control, one-tap «не то» refresh. selectionChanged is the SDK's
// semantic haptic for "you changed which option is active", distinct from
// impactOccurred (a physical hit, reserved for transport / play). Same strict
// client-only gate: it silently no-ops on standalone web, so callers stay
// branch-free.
export const triggerSelectionHaptic = (): void => {
  if (!isInsideTelegramClient()) return;
  const tg = readWindowTelegram();
  tg?.HapticFeedback?.selectionChanged?.();
};

// Telegram-specific share / login link. The chain mirrors the
// SessionContext call site: openTelegramLink (deep link UX) wins
// when available; otherwise openLink (generic); otherwise window.open.
export const openTelegramLinkOrFallback = (url: string): void => {
  const tg = readWindowTelegram();
  if (tg?.openTelegramLink) {
    tg.openTelegramLink(url);
    return;
  }
  if (tg?.openLink) {
    tg.openLink(url);
    return;
  }
  if (typeof window !== 'undefined') {
    window.open(url, '_blank', 'noopener,noreferrer');
  }
};

// T_share_1: ordered station-share flow. The viral path is Telegram's native
// forward-to-chat picker, so in a Telegram WebView we open `t.me/share/url` via
// `openTelegramLink` FIRST (the old order tried navigator.share → silent
// clipboard first, so in-client users never saw the chat picker — they just got
// a quiet "link copied"). Outside Telegram we fall to the native web share
// sheet, then clipboard as a true last resort, then a plain new-tab open.
//
// NOT routed through openTelegramLinkOrFallback: its openLink/window.open
// fallback would pre-empt the navigator.share step, so we gate the Telegram
// branch on `openTelegramLink` presence and keep window.open as the FINAL
// fallback only. Effects are injectable so the ordering is unit-testable
// (mirrors the openTelegramLinkOrFallback test seam).
export type ShareStationPayload = { url: string; title: string; text: string };
export type ShareStationOutcome = 'telegram' | 'web-share' | 'clipboard' | 'opened' | 'cancelled' | 'failed';

type ShareStationDeps = {
  tg?: TelegramWebApp | null;
  share?: ((data: { title?: string; text?: string; url?: string }) => Promise<void>) | null;
  clipboardWrite?: ((text: string) => Promise<void>) | null;
  openExternal?: (url: string) => boolean;
  /** Stop after a dismissed/failed system sheet instead of copying without consent. */
  stopOnShareError?: boolean;
};

export const buildTelegramShareUrl = (url: string, text: string) =>
  `https://t.me/share/url?url=${encodeURIComponent(url)}&text=${encodeURIComponent(text)}`;

export const shareStationLink = async (
  { url, title, text }: ShareStationPayload,
  deps: ShareStationDeps = {}
): Promise<ShareStationOutcome> => {
  const shareUrl = buildTelegramShareUrl(url, text);
  const tg = deps.tg !== undefined ? deps.tg : getTelegramWebApp();

  // 1) Telegram WebView → native forward-to-chat picker (the viral path).
  if (tg?.openTelegramLink) {
    tg.openTelegramLink(shareUrl);
    return 'telegram';
  }

  // 2) Non-Telegram mobile web with a native share sheet.
  const share =
    deps.share !== undefined
      ? deps.share
      : typeof navigator !== 'undefined' && typeof navigator.share === 'function'
        ? navigator.share.bind(navigator)
        : null;
  if (share) {
    try {
      await share({ title, text, url });
      return 'web-share';
    } catch (error) {
      if (deps.stopOnShareError) {
        return error instanceof Error && error.name === 'AbortError' ? 'cancelled' : 'failed';
      }
      // user dismissed or the sheet failed → fall through to clipboard
    }
  }

  // 3) True last resort: copy the link.
  const clipboardWrite =
    deps.clipboardWrite !== undefined
      ? deps.clipboardWrite
      : typeof navigator !== 'undefined' && navigator.clipboard?.writeText
        ? navigator.clipboard.writeText.bind(navigator.clipboard)
        : null;
  if (clipboardWrite) {
    try {
      await clipboardWrite(`${title} ${url}`);
      return 'clipboard';
    } catch {
      // ignore
    }
  }

  // 4) Last-ditch: open the Telegram share page in a new tab.
  const openExternal =
    deps.openExternal ??
    ((target: string) =>
      typeof window !== 'undefined'
        ? Boolean(window.open(target, '_blank', 'noopener,noreferrer'))
        : false);
  if (openExternal(shareUrl)) {
    return 'opened';
  }

  return 'failed';
};

const readUrlParamSource = (value: string) => {
  const normalized = value.trim().replace(/^#/, '');
  if (!normalized) {
    return new URLSearchParams();
  }
  if (normalized.startsWith('/')) {
    const queryIndex = normalized.indexOf('?');
    return new URLSearchParams(queryIndex >= 0 ? normalized.slice(queryIndex + 1) : '');
  }
  return new URLSearchParams(normalized);
};

// A station page that a search engine indexed is reached at `/station/<uuid>` —
// a real web address, not a Telegram deep link. It has to mean the same thing,
// or somebody who searched for a station, found us, and clicked would land on
// Home and have to search again inside the app for what they had already found.
//
// Read from the path rather than a parameter, and checked LAST, so that no
// existing deep link can change meaning: a Telegram start_param still wins, and
// so does any explicit `?station=`.
//
// The `.html` is real and deliberate — scripts/buildStationPages.mts writes
// `station/<uuid>.html` because Caddy's `try_files {path}` matches files but NOT
// directories on this host (measured against production 2026-08-26: `/fonts/`
// returns the SPA shell). Accepted with or without it, so the address keeps
// working if the server ever grows a clean-URL rule.
const readStationPath = (pathname: string): string | null => {
  const match = pathname.match(/^\/station\/([^/?#]+?)(?:\.html)?\/?$/i);
  return match?.[1] ? `station_${match[1]}` : null;
};

export const getStartParam = (): string | null => {
  const tg = readWindowTelegram();
  const tgParam = tg?.initDataUnsafe?.start_param;
  if (tgParam) return tgParam;
  if (typeof window === 'undefined') return null;
  const searchParams = readUrlParamSource(window.location.search);
  const hashParams = readUrlParamSource(window.location.hash);
  return (
    searchParams.get('tgWebAppStartParam') ||
    searchParams.get('startapp') ||
    searchParams.get('start_param') ||
    searchParams.get('station') ||
    hashParams.get('tgWebAppStartParam') ||
    hashParams.get('startapp') ||
    hashParams.get('start_param') ||
    hashParams.get('station') ||
    readStationPath(window.location.pathname) ||
    null
  );
};

export const parseStationParam = (param: string): string => {
  let trimmed = param.trim();
  try {
    trimmed = decodeURIComponent(trimmed);
  } catch {
    // ignore decode failures
  }
  const match = trimmed.match(/station[_-](.+)$/i);
  if (match?.[1]) return match[1];
  return trimmed;
};

export const makeDeepLink = (botUsername: string, stationId: string) => {
  const safeBot = botUsername.replace(/^@/, '');
  return `https://t.me/${safeBot}?startapp=station_${stationId}`;
};

// T_share_4: referral deep link — `startapp=ref_<accountId>`. The server reads
// this on the invitee's first sign-in (auth) to attribute them to the inviter;
// the client never plays anything for it (see the App.tsx ref_ guard).
export const makeReferralLink = (botUsername: string, accountId: string) => {
  const safeBot = botUsername.replace(/^@/, '');
  return `https://t.me/${safeBot}?startapp=ref_${accountId}`;
};

// Recording PR2: `?start=rec_<stationId>` enters the bot's /record flow (NOT the
// Mini App — note `start=` not `startapp=`). The bot resolves the station and
// offers the duration keyboard.
export const makeRecordDeepLink = (botUsername: string, stationId: string) => {
  const safeBot = botUsername.replace(/^@/, '');
  return `https://t.me/${safeBot}?start=rec_${stationId}`;
};

// Recording exists only where a bot is configured at build time — the same
// gate the old player used, now shared with the Feed's «Ещё» tray.
export const recordingAvailable = (): boolean =>
  Boolean((import.meta.env.VITE_TG_BOT as string | undefined)?.trim());

// Open the bot's recording flow for a station. Returns false (no-op) if the bot
// username isn't configured, so the caller can hide the button.
export const openStationRecording = (stationId: string): boolean => {
  const botName = (import.meta.env.VITE_TG_BOT as string | undefined)?.trim().replace(/^@/, '');
  if (!botName || !stationId) return false;
  openTelegramLinkOrFallback(makeRecordDeepLink(botName, stationId));
  return true;
};

// T_share_3 (PR-B): numeric Bot-API version compare (e.g. '7.10' ≥ '7.8').
export const isVersionAtLeast = (version: string | undefined, minimum: string): boolean => {
  if (!version) return false;
  const parts = (value: string) => value.split('.').map((n) => Number.parseInt(n, 10) || 0);
  const actual = parts(version);
  const required = parts(minimum);
  for (let i = 0; i < Math.max(actual.length, required.length); i += 1) {
    const a = actual[i] ?? 0;
    const b = required[i] ?? 0;
    if (a !== b) return a > b;
  }
  return true;
};

// Telegram's OWN vertical swipe-to-minimise eats a downward drag inside the
// WebView. RadioContext disables it once at mount via `tg.disableVerticalSwipes()`
// — but that call silently no-ops below Bot API 7.7: the SDK method EXISTS on
// every version of telegram-web-app.js and only console.warns internally
// (`toggleVerticalSwipes` is gated on `versionAtLeast('7.7')`). So the method's
// PRESENCE is not a support check; the version is.
//
// Used to gate the hero pull-to-expand TOUCH path only. Outside the Telegram
// client there is no conflict, so this returns true there. Never call
// enableVerticalSwipes() anywhere — it would re-arm the conflict app-wide.
export const supportsSwipeControl = (): boolean => {
  if (!isInsideTelegramClient()) return true;
  return isVersionAtLeast(readWindowTelegram()?.version, '7.7');
};

// shareToStory needs Bot API 7.8+ and a real Telegram client. Feature-detect so
// the UI hides the button on older clients / standalone web — never errors.
export const canShareToStory = (): boolean => {
  const tg = readWindowTelegram();
  return Boolean(
    tg &&
      typeof tg.shareToStory === 'function' &&
      isVersionAtLeast(tg.version, '7.8') &&
      isInsideTelegramClient()
  );
};

// Open the full-screen Story composer with the server-rendered card (the
// verified /share/story/<id>.png endpoint) + a tappable widget link that deep-
// links into the Mini App on the station (the just-fixed startapp=station_<id>
// form). Returns false (no-op) when unsupported. mediaUrl is location-derived so
// it follows the domain.
export const shareStationToStory = (station: {
  stationuuid: string;
  name?: string | null;
}): boolean => {
  const tg = readWindowTelegram();
  if (!canShareToStory() || !tg?.shareToStory || typeof window === 'undefined') return false;

  const mediaUrl = new URL(
    `/api/share/story/${station.stationuuid}.png`,
    window.location.origin
  ).toString();

  const botName = import.meta.env.VITE_TG_BOT as string | undefined;
  const widgetLink = botName
    ? { widget_link: { url: makeDeepLink(botName, station.stationuuid), name: station.name || 'RadioAtlas' } }
    : undefined;

  tg.shareToStory(mediaUrl, widgetLink);
  reportClientEvent('share_story', { meta: { stationId: station.stationuuid } });
  return true;
};

// T1.3: per-user Telegram theme colors. The full 13-key surface is
// declared on `window.Telegram.WebApp.themeParams` in vite-env.d.ts;
// here we re-export a public alias and gate reads on
// `isInsideTelegramClient()` so the standalone-web fallback path
// (where the SDK loads but initData is empty) never picks up stale
// or partially-faked values.
//
// The shape MIRRORS the SDK exactly — Telegram clients send only
// the keys they have, never throw on missing ones. Callers must
// treat every field as optional and decide the floor (e.g.
// telegram-auto theme synthesis is suppressed when none of our 4
// source keys are present; see lib/theme/telegramAuto.ts).
export type TelegramThemeParams = {
  bg_color?: string;
  text_color?: string;
  hint_color?: string;
  link_color?: string;
  button_color?: string;
  button_text_color?: string;
  secondary_bg_color?: string;
  header_bg_color?: string;
  accent_text_color?: string;
  section_bg_color?: string;
  section_header_text_color?: string;
  subtitle_text_color?: string;
  destructive_text_color?: string;
};

// Returns a fresh shallow clone of the SDK's themeParams object on
// every call. Two reasons:
//   1) Telegram MUTATES the same object in place between
//      themeChanged events. Without a clone, React state holds a
//      stale reference that === itself; setState's bail-out skips
//      the re-render and tokens never refresh.
//   2) The strict isInsideTelegramClient() gate (non-empty
//      initData) keeps the standalone-web SDK from leaking colors
//      into the canonical web build.
//
// Returns null in three cases that the caller can collapse to
// "fall back to default theme":
//   - SDK not loaded
//   - inside-but-no-themeParams (older Bot API version)
//   - themeParams shape is invalid (not a plain object)
//
// An EMPTY object `{}` is intentionally returned as-is (not null),
// so callers can distinguish "we know there are no params" from
// "we cannot tell". The synthesis floor in lib/theme/telegramAuto.ts
// filters empty objects.
export const getTelegramThemeParams = (): TelegramThemeParams | null => {
  if (!isInsideTelegramClient()) return null;
  const tg = readWindowTelegram();
  const raw = tg?.themeParams;
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  return { ...raw } as TelegramThemeParams;
};

// Subscribes to the SDK's themeChanged event. Returns an unsubscribe
// function — pair with useEffect cleanup so StrictMode's double-
// invoke mount doesn't leak listeners. Safe on standalone-web: if
// the SDK exposes neither onEvent nor offEvent, the subscribe is a
// no-op and the returned cleanup is also a no-op.
export const subscribeTelegramThemeChange = (
  callback: () => void
): (() => void) => {
  const tg = readWindowTelegram();
  if (!tg?.onEvent || !tg.offEvent) return () => {};
  tg.onEvent('themeChanged', callback);
  const offEvent = tg.offEvent;
  return () => {
    offEvent('themeChanged', callback);
  };
};
