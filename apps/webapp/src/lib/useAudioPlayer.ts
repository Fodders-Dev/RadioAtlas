import { useCallback, useEffect, useRef, useState } from 'react';
import type { PlaybackCandidate, PlaybackFailure, PlaybackFailurePhase } from '../domain/contracts';
import type { StationLite } from '../types';
import { getApiBase } from './apiBase';
import { checkApiAvailability, markApiUnavailable } from './apiAvailability';
import { decideCandidateSwitch } from './candidateSwitchGuard';
import { reportClientEvent } from './observability';
import {
  playbackDiagnosticsEnabled,
  recordPwaPlaybackCategoryDiagnostic,
  recordAudioDiagnostic,
  recordPlaybackDiagnostic,
  registerPlaybackControlProvider,
  type PlaybackDiagnosticControl
} from './playbackDiagnostics';
import { createPwaPlaybackSession, isInstalledStandalone } from './pwaPlaybackSession';
import { buildStationStreamTargets } from './stationStreams';
import {
  buildCandidates,
  isDirectAudioUrl,
  isHls,
  needsApiAssist,
  noteDirectCandidateFailure,
  toPlaybackFailure
} from './playbackTransport';

export type PlayerStatus = 'idle' | 'buffering' | 'playing' | 'paused' | 'error';

export const EQ_BANDS = [60, 170, 310, 600, 1000, 3000, 6000, 12000, 14000, 16000] as const;

export type PlayerEqState = {
  enabled: boolean;
  preamp: number;
  bands: number[];
};

export type PlayerVisualizerState = {
  active: boolean;
  available: boolean;
};

// Live spectrum/waveform frame pushed to subscribers via
// subscribeVisualizer. The buffers are reused (filled in place) each
// frame, so a subscriber must read synchronously and not retain the
// arrays across ticks. (T2.1)
export type VisualizerFrame = {
  spectrum: Float32Array;
  waveform: Float32Array;
};

export type VisualizerSubscriber = (frame: VisualizerFrame) => void;

type PlayStationResult = {
  ok: boolean;
  error?: string;
  station?: StationLite;
  activeCandidate?: PlaybackCandidate | null;
  startupMs?: number | null;
};

type PlayCandidateResult = {
  ok: boolean;
  error?: string;
  superseded?: boolean;
  /**
   * The attempt was FORBIDDEN, not failed. An unresolved background debt owns
   * the element and nobody but the listener may start audio for it.
   *
   * ⚠ Distinct from `ok: false` on purpose. A caller that cannot tell "held"
   * from "nothing left to try" will report a working station as dead, arm a
   * reconnect, and paint an error over a stream the listener never asked to
   * stop. That conflation is exactly what the three-valued `superseded` above
   * was introduced for, one lane earlier, and for the same reason.
   */
  held?: boolean;
  activeCandidate?: PlaybackCandidate | null;
  startupMs?: number | null;
};

type ReconnectState = {
  timer: number | null;
  attempts: number;
};

type CandidatePlan = ReturnType<typeof buildCandidates>;

const EQ_CENTER = 50;
const EQ_RANGE_DB = 12;
// Exported so visualiser components size themselves off the pump instead of
// guessing: `spectrum` is a Float32Array of exactly this length, and a consumer
// that renders more bars than this silently paints the extras at a dead zero
// forever (FeedWaveform shipped 28 against 24 and had a permanently flat tail).
export const VISUALIZER_BARS = 24;
const VISUALIZER_WAVEFORM_SAMPLES = 24;
const PLAYBACK_SUPERSEDED = 'playback superseded';
const PLAYBACK_HELD = 'playback held for an unresolved background debt';
const STARTUP_BUFFER_GRACE_MS = 15000;
const PLAY_REQUEST_TIMEOUT_MS = 25000;
const REBUFFER_GRACE_MS = 6000;
const AUDIO_CONTEXT_RESUME_TIMEOUT_MS = 250;
// Silent-stall watchdog. Some live MP3/ICY streams (small self-hosted
// AzuraCast/Icecast boxes) stop sending audio WITHOUT firing 'stalled' /
// 'waiting' / 'error' / 'ended' — the element just goes quiet and currentTime
// stops advancing, so the event-driven recovery never triggers («играла минут
// 5-10 и стопнулась»). This watchdog polls currentTime progress and, if it hasn't
// advanced for the threshold while we believe we're playing and NOT paused,
// recovers the SAME station (tryNextCandidate → scheduleReconnect) — #86-safe, it
// never switches to a different station.
const STALL_WATCHDOG_INTERVAL_MS = 3000;
const STALL_WATCHDOG_THRESHOLD_MS = 9000;

type TransportAttachReason = Extract<NonNullable<PlaybackDiagnosticControl['actionReason']>,
  'station-start' | 'resume-unbuffered' | 'explicit-frozen' | 'native-failure' | 'native-timeout' |
  'candidate-fallback' | 'reconnect'>;

const nativePlayRejectionReason = (error: unknown): NonNullable<PlaybackDiagnosticControl['actionReason']> => {
  const candidate = error as { name?: unknown; message?: unknown } | null;
  if (candidate?.message === PLAYBACK_SUPERSEDED) return 'superseded';
  if (candidate?.name === 'NotAllowedError') return 'not-allowed';
  if (candidate?.name === 'AbortError') return 'aborted';
  return 'rejected';
};

type ExplicitResumeObservation = {
  stationId: string;
  session: number;
  candidateUrl: string;
  startedAt: number;
  position: number;
};

const hasBufferedCurrentPosition = (audio: HTMLAudioElement): boolean => {
  if (!audio.src || audio.error || audio.ended || audio.readyState < 3) return false;
  const position = audio.currentTime || 0;
  try {
    for (let index = 0; index < audio.buffered.length; index += 1) {
      if (audio.buffered.start(index) <= position + 0.05 && audio.buffered.end(index) >= position) return true;
    }
  } catch {
    return false;
  }
  return false;
};

// Below this, a trip to the background tells us nothing: flicking to another app
// and straight back can show no measurable position change even when playback was
// perfectly healthy, and counting that as a death would manufacture a problem.
const BACKGROUND_JUDGE_MIN_MS = 10_000;
// Position must advance by at least this share of the time spent hidden to count
// as alive. Deliberately generous — buffering, a reconnect and an inexact clock
// should all still read as survival; only real silence should not.
const BACKGROUND_ALIVE_RATIO = 0.5;

/**
 * Did playback survive a trip to the background, or die there quietly?
 *
 * Extracted as a pure function so the judgement is unit-testable without a DOM
 * audio element — the same reason `shouldRecoverFromSilentStall` is.
 *
 * Judged from POSITION MOVEMENT, never from wall clock: a hidden tab throttles
 * timers and withholds `timeupdate` while the audio keeps playing, so anything
 * clock-driven reports healthy playback as dead.
 */
export const judgeBackgroundPlayback = (input: {
  paused: boolean;
  hiddenMs: number;
  advancedMs: number;
}): 'survived' | 'died' | 'unknown' => {
  if (input.hiddenMs < BACKGROUND_JUDGE_MIN_MS) return 'unknown';
  if (input.paused) return 'died';
  return input.advancedMs > input.hiddenMs * BACKGROUND_ALIVE_RATIO ? 'survived' : 'died';
};

/**
 * May this recovery token be spent right now?
 *
 * Extracted and pure for the same reason `judgeBackgroundPlayback` and
 * `shouldRecoverFromSilentStall` are: the interesting part is a truth table,
 * and a truth table tested through the UI is tested by whichever branch the UI
 * happens to reach.
 *
 * ⚠ Both dimensions are real, and at the integration level one HIDES the other:
 * every deliberate start bumps the session, so a station change invalidates by
 * session too, and removing the station comparison leaves every wiring test
 * green. That is exactly the shape of the masked guard removed earlier in this
 * lane. So the two conditions are asserted here, independently, rather than
 * claimed to be covered by a browser test that cannot distinguish them.
 *
 *   stationId  the debt belongs to ONE station and may never be spent on another
 *   session    the debt belongs to ONE playback attempt, so returning to the
 *              same station later starts fresh instead of inheriting it
 */
export const canSpendRecoveryToken = (
  token: { stationId: string; session: number } | null,
  currentStationId: string | null | undefined,
  currentSession: number
): boolean => {
  if (!token || !currentStationId) return false;
  if (token.stationId !== currentStationId) return false;
  return token.session === currentSession;
};

export type RecoveryDebt = { stationId: string; cycleId: number; session: number };

/**
 * Does the listener's standing permission cover THIS debt?
 *
 * ⚠ The defect this replaces: permission used to be a bare `boolean`, and a
 * boolean has no expiry. Set by one explicit Play, it survived into every
 * later background cycle — so a listener who pressed Play once, got no audio,
 * left the app and came back was granted an AUTOMATIC recovery on the strength
 * of a tap that belonged to the previous cycle. A permission that outlives what
 * it permitted is not a permission, it is a hole with a name.
 *
 * So permission names the exact debt it answers, on all three axes:
 *
 *   stationId  a tap on A never authorises anything on B
 *   session    a tap on one attempt never authorises the next deliberate start
 *   cycleId    a tap answering the FIRST background return never authorises the
 *              second — a fresh return raises a fresh debt and must be asked
 *              for again
 *
 * `cycleId` is the axis the other two cannot cover: a second hidden→visible
 * cycle on the same station, with no deliberate start in between, keeps both
 * `stationId` and `session` identical. It is the whole of item 1.
 */
export const recoveryAuthorizationCovers = (
  authorization: RecoveryDebt | null,
  debt: RecoveryDebt | null
): boolean => {
  if (!authorization || !debt) return false;
  return (
    authorization.stationId === debt.stationId &&
    authorization.session === debt.session &&
    authorization.cycleId === debt.cycleId
  );
};

// Pure trigger decision for the silent-stall watchdog (extracted so the tricky
// false-positive/negative logic is unit-testable without a DOM audio element).
// Recover ONLY when we believe we're actively playing a station, aren't manually
// paused, aren't already recovering, and playback position hasn't advanced for the
// threshold. NOT during startup (before first audio), pause, error, or an in-flight
// rebuffer/reconnect — those are handled by the event-driven path.
export const shouldRecoverFromSilentStall = (state: {
  paused: boolean;
  hasPlayed: boolean;
  hasStation: boolean;
  recovering: boolean;
  status: PlayerStatus;
  msSinceProgress: number;
  /**
   * Has `currentTime` actually MOVED since the last check? This is the ground
   * truth, and `msSinceProgress` is not: that clock is refreshed by `timeupdate`
   * events, which a backgrounded tab throttles or withholds entirely while the
   * audio keeps playing perfectly well.
   *
   * Production, 2026-08-15 18:07:56 — the first turn of this data the app ever
   * recorded: a listener came back to a Mini App that had been hidden for almost
   * two minutes, and `audio_visibility_change` and `audio_silent_stall` landed in
   * the SAME second, followed by a reconnect. The stream was fine; the watchdog
   * tore it down because nobody had told it the clock stops when the screen does.
   * Four such stalls and six reconnects in one session, all on one listener.
   */
  positionMoved?: boolean;
  thresholdMs?: number;
}): boolean =>
  !state.positionMoved &&
  !state.paused &&
  state.hasPlayed &&
  state.hasStation &&
  !state.recovering &&
  state.status !== 'paused' &&
  state.status !== 'idle' &&
  state.status !== 'error' &&
  state.msSinceProgress >= (state.thresholdMs ?? STALL_WATCHDOG_THRESHOLD_MS);

const normalizeBase = (value?: string) => (value ? value.replace(/\/+$/, '') : '');
const clampPercent = (value: number) => Math.min(100, Math.max(0, value));
const clampBalance = (value: number) => Math.min(100, Math.max(-100, value));
const sliderToDb = (value: number) => ((clampPercent(value) - EQ_CENTER) / EQ_CENTER) * EQ_RANGE_DB;
const dbToGain = (value: number) => 10 ** (value / 20);
const balanceToPan = (value: number) => clampBalance(value) / 100;
const createDefaultEqBands = () => EQ_BANDS.map(() => EQ_CENTER);
const shouldForceAudioGraph = () =>
  typeof window !== 'undefined' && Boolean((window as typeof window & { __RA_FORCE_AUDIO_GRAPH__?: boolean }).__RA_FORCE_AUDIO_GRAPH__);
const isConstrainedApplePlayback = () => {
  if (typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent || '';
  const looksLikeIPad = navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1;
  const isAppleMobile = /iPhone|iPad|iPod/i.test(ua) || looksLikeIPad;
  // The iOS browser brand does not make routing through Web Audio safer.
  // Keep Apple mobile media on the native element in those browsers too.
  const isAppleWebKit = /AppleWebKit/i.test(ua);
  return isAppleMobile && isAppleWebKit;
};
const shouldUseLeanPlaybackMode = () =>
  isConstrainedApplePlayback() && !shouldForceAudioGraph();

const pushUnique = (items: string[], value: string) => {
  if (!value) return;
  if (items.includes(value)) return;
  items.push(value);
};

const formatMediaError = (audio: HTMLAudioElement | null) => {
  const code = audio?.error?.code;
  if (!code) return null;
  switch (code) {
    case MediaError.MEDIA_ERR_ABORTED:
      return 'media aborted';
    case MediaError.MEDIA_ERR_NETWORK:
      return 'media network error';
    case MediaError.MEDIA_ERR_DECODE:
      return 'media decode error';
    case MediaError.MEDIA_ERR_SRC_NOT_SUPPORTED:
      return 'media source not supported';
    default:
      return 'media error';
  }
};

// hls.js shape we depend on (loaded via dynamic import; typed structurally so
// the test can pass a fake without pulling the real module).
type HlsLike = {
  loadSource: (url: string) => void;
  attachMedia: (media: HTMLMediaElement) => void;
  destroy: () => void;
};
type HlsConstructor = new (config: Record<string, unknown>) => HlsLike;

// Tuned for live radio HLS (infinite stream, modest buffer). Module-level so the
// supersede helper and its test share one config.
const HLS_CONFIG: Record<string, unknown> = {
  enableWorker: true,
  lowLatencyMode: false,
  maxBufferLength: 30,
  maxMaxBufferLength: 60,
  maxBufferSize: 60 * 1000 * 1000,
  maxBufferHole: 0.5,
  liveSyncDurationCount: 3,
  liveMaxLatencyDurationCount: 10,
  liveDurationInfinity: true,
  highBufferWatchdogPeriod: 2
};

/**
 * Construct + attach an Hls instance ONLY if the playback session is still
 * current.
 *
 * attachSource awaits `import('hls.js')` before it can build the player. If the
 * user switched stations during that async gap, attaching now would call
 * attachMedia on the SHARED <audio> element — hijacking it from the newer
 * session — and overwrite hlsRef, orphaning the newer session's Hls (a leak).
 * Re-checking `isCurrent()` AFTER the import and bailing before we construct or
 * touch the element prevents both. Returns the attached Hls, or null when
 * superseded (the caller then leaves hlsRef / the element untouched).
 *
 * Pure + DI'd ctor for unit testing.
 */
export const attachHlsIfCurrent = (
  HlsCtor: HlsConstructor,
  audio: HTMLMediaElement,
  url: string,
  isCurrent: () => boolean,
  config: Record<string, unknown> = HLS_CONFIG
): HlsLike | null => {
  if (!isCurrent()) return null;
  const hls = new HlsCtor(config);
  hls.loadSource(url);
  hls.attachMedia(audio);
  return hls;
};

export const useAudioPlayer = ({
  onEvent,
  initialStation
}: {
  onEvent?: (message: string) => void;
  /**
   * The station to show — SILENTLY — when the app starts from nothing.
   *
   * ⚠ It becomes `pending`, never `current`, and that is the whole design.
   * `current` means ON AIR; a station restored from storage has produced no
   * audio and claiming otherwise would be the same lie this lane spent its
   * whole life removing. `pending` means «asked for, not producing audio»,
   * which is exactly true here, and the dock already renders `current ??
   * pending` with a working Play behind it.
   *
   * Nothing plays. `toggle()` sees `!current && pending` and starts the station
   * through the ordinary public path on the listener's press — the same path
   * the acceptance run already verified as the retry after a total failure.
   *
   * Reported on Samsung S20 FE / Android 13: the OS killed Telegram for memory,
   * and on reopening the finds were all there while the player was empty — so
   * continuing took a search rather than a tap.
   */
  initialStation?: StationLite | null;
} = {}) => {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const pwaPlaybackSessionRef = useRef<ReturnType<typeof createPwaPlaybackSession> | null>(null);
  if (!pwaPlaybackSessionRef.current) {
    pwaPlaybackSessionRef.current = createPwaPlaybackSession({
      isEligible: () => isConstrainedApplePlayback() && isInstalledStandalone(),
      getAudioSession: () => typeof navigator === 'undefined' ? null :
        (navigator as Navigator & { audioSession?: { type?: unknown } }).audioSession ?? null,
      record: recordPwaPlaybackCategoryDiagnostic
    });
  }
  const hlsRef = useRef<{ destroy: () => void } | null>(null);
  const reconnectRef = useRef<ReconnectState>({ timer: null, attempts: 0 });
  const waitingTimeoutRef = useRef<number | null>(null);
  // Last time audio playback position actually ADVANCED — the silent-stall
  // watchdog compares against this. Reset on each 'playing'; bumped on real
  // timeupdate progress.
  const lastProgressRef = useRef<{ time: number; at: number }>({ time: 0, at: 0 });
  const watchdogTicksRef = useRef(0);
  const watchdogLastTickAtRef = useRef<number | null>(null);
  const watchdogDecisionRef = useRef<NonNullable<PlaybackDiagnosticControl['watchdogDecision']>>('not-run');
  // Set when the page is hidden while audio is playing, read when it comes back:
  // the only way to learn whether playback SURVIVED the background, rather than
  // just that we went there. See handleVisibility.
  const backgroundedRef = useRef<{
    position: number;
    at: number;
    session: number;
    /**
     * ⚠ EXPLICIT, even though the marker is only ever written while
     * `!audio.paused` and its mere existence therefore already means "was
     * playing". An invariant that lives in the shape of an `if` is exactly what
     * a later refactor deletes without knowing it was load bearing, and this
     * one is what keeps an intentional pause out of the resume path.
     */
    wasPlaying: boolean;
  } | null>(null);
  /**
   * Does THIS foreground return still owe the listener a reconnect?
   *
   * A positive, short-lived token rather than a global "the pause was not ours"
   * heuristic. The negative form works today and rots across several
   * pause/play/background cycles, because it has to be un-set correctly from
   * everywhere; this one is granted at exactly one place and surrendered at
   * three.
   *
   * ⚠ It cannot be derived from `backgroundedRef`, and that is measured:
   * `reportBackgroundOutcome` clears the marker unconditionally on its FIRST
   * line, before the verdict is even computed. On an `unknown` verdict — a
   * background shorter than 10s — the proof that we were playing is destroyed,
   * which is precisely the window where the OS can still have killed the
   * stream. Without this token the tap-path would fall back to a bare `.play()`
   * on a dead socket, the exact hole this lane exists to close.
   *
   * Granted:   a foreground return whose verdict is NOT `survived`.
   * Surrendered: playback position actually advances. Nothing else — see
   *              `handleTimeUpdate`, and the note in `toggle`'s pause branch
   *              about the Pause the UI forces.
   *
   * ⚠ A debt that no longer names what is on air is INERT rather than deleted:
   * every read goes through `canSpendRecoveryToken`, so a stale one can neither
   * be spent nor block anything. It is not cleared eagerly at a station change
   * because doing exactly that, as belt-and-braces, once masked the identity
   * check so completely that deleting the check left every test green.
   */
  const backgroundResumeEligibleRef = useRef<RecoveryDebt | null>(null);
  /** Monotonic id for each hidden->visible cycle, so a token names WHICH one. */
  const backgroundCycleRef = useRef(0);
  /**
   * WHICH debt the listener has explicitly authorised an attempt for.
   *
   * ⚠ Deliberately SEPARATE from the debt, and deliberately not a boolean. The
   * separation is the point: after an explicit Play the app may walk the
   * station's candidates without proven progress — that is the listener's own
   * request being carried out — while the debt itself stays open until
   * `currentTime` actually MOVES.
   *
   * But permission has to expire with the thing it permitted, or the split
   * leaks the other way. As a boolean it survived a second background cycle and
   * silently authorised an automatic recovery nobody asked for; it also had to
   * be un-set correctly from every pause path, and one of them (`pause()`, used
   * by the sleep timer and the headphone-unplug guard) did not. Naming the debt
   * makes both failures structural rather than remembered.
   *
   * Revoked by measured progress, by ANY deliberate pause, and — without
   * anybody writing code for it — by a new station, a new attempt or a new
   * background cycle, because none of those match what it names.
   */
  const recoveryAuthorizedForRef = useRef<RecoveryDebt | null>(null);
  const explicitResumeObservationRef = useRef<ExplicitResumeObservation | null>(null);
  const currentRef = useRef<StationLite | null>(null);
  const requestedStationRef = useRef<StationLite | null>(null);
  const getRequestedStation = useCallback(() => requestedStationRef.current, []);
  const candidatesRef = useRef<PlaybackCandidate[]>([]);
  const candidateIndexRef = useRef(0);
  const activeCandidateRef = useRef<PlaybackCandidate | null>(null);
  const activeUrlRef = useRef<string | null>(null);
  const apiBaseRef = useRef('');
  const candidatePlanRef = useRef<CandidatePlan>({
    candidates: [],
    blockedMixedContent: false,
    apiUnavailable: false
  });
  const candidateFailuresRef = useRef<PlaybackFailure[]>([]);
  const lastErrorRef = useRef<string | null>(null);
  const audioContextRef = useRef<AudioContext | null>(null);
  const audioContextStateListenerRef = useRef<(() => void) | null>(null);
  const mediaSourceRef = useRef<MediaElementAudioSourceNode | null>(null);
  const preampGainRef = useRef<GainNode | null>(null);
  const stereoPannerRef = useRef<StereoPannerNode | null>(null);
  const eqFiltersRef = useRef<BiquadFilterNode[]>([]);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const visualizerFrameRef = useRef<number | null>(null);
  const audioGraphFailedRef = useRef(false);
  // Visualizer is pushed to subscribers via a ref-based rAF loop instead
  // of 30 Hz React state. The loop is demand-gated: it only runs while
  // there's at least one subscriber AND playback is live. (T2.1)
  const visualizerSubscribersRef = useRef<Set<VisualizerSubscriber>>(new Set());
  const visualizerControllerRef = useRef<{ start: () => void; stop: () => void }>({
    start: () => {},
    stop: () => {}
  });
  const playbackSessionRef = useRef(0);
  const candidateStartedAtRef = useRef(0);
  const candidateHasPlayedRef = useRef(false);
  // True between `audio.play()` and its promise settling. The buffering
  // watchdog reads it: calling load() for the next candidate during that window
  // rejects the pending play with AbortError, and the two of them then walk the
  // same candidate list in opposite directions until it is empty. See
  // candidateSwitchGuard.ts for the measurement behind this.
  const playPendingRef = useRef(false);
  const playAttemptRef = useRef(0);
  const stationStartRef = useRef(0);
  const stationStartingRef = useRef(false);
  const cancelPendingPlayRef = useRef<((reason: Error) => void) | null>(null);
  const explicitlyPausedRef = useRef(false);
  const internalPauseRef = useRef(false);
  const queuedInternalPausesRef = useRef(0);
  const playPendingDeferralsRef = useRef(0);
  const statusRef = useRef<PlayerStatus>('idle');
  const isPlayingRef = useRef(false);

  const [current, setCurrent] = useState<StationLite | null>(null);
  /**
   * The station somebody has ASKED for but which has not produced audio yet.
   *
   * `current` deliberately means "on air": play() clears it and only
   * `handlePlaying` sets it, so nothing in the app can claim a station is
   * playing before it is. That is right, and it had one consequence nobody
   * intended — the dock is gated on `current`, so between the tap and the first
   * sound there was no station, and the player bar vanished and came back.
   * Reported as a bug, and it is one: "нажимаю следующую станцию и плеер
   * пропадает, пока станция не заиграет".
   *
   * So the wait gets its own state rather than `current` being loosened, which
   * would have quietly changed what "playing" means for metadata, analytics and
   * the never-auto-switch rule.
   */
  // ⚠ A `useState` INITIALISER, not an effect.
  //
  // It runs exactly once, at initialisation, so a restored station can never
  // overwrite a choice the listener makes afterwards — the ordering is
  // structural rather than remembered. An effect would have to be guarded
  // against re-running, and that guard is the kind of thing that rots.
  const [pending, setPending] = useState<StationLite | null>(() => initialStation ?? null);
  const [status, setStatus] = useState<PlayerStatus>('idle');
  const [isPlaying, setIsPlaying] = useState(false);
  const [volume, setVolume] = useState(0.8);
  const [balance, setBalance] = useState(0);
  const [currentTime, setCurrentTime] = useState(0);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [playbackFailure, setPlaybackFailure] = useState<PlaybackFailure | null>(null);
  const [eqEnabled, setEqEnabled] = useState(true);
  const [eqPreamp, setEqPreamp] = useState(EQ_CENTER);
  const [eqBands, setEqBands] = useState<number[]>(createDefaultEqBands);
  const [visualizer, setVisualizer] = useState<PlayerVisualizerState>({
    active: false,
    available: false
  });

  const pushEvent = (message: string) => {
    if (onEvent) onEvent(message);
  };

  const reportPlaybackEvent = (
    name: string,
    {
      detail = null,
      dedupeKey = null,
      dedupeMs,
      meta
    }: {
      detail?: string | null;
      dedupeKey?: string | null;
      dedupeMs?: number;
      meta?: Record<string, unknown>;
    } = {}
  ) => {
    const station = requestedStationRef.current || currentRef.current;
    const activeCandidate = activeCandidateRef.current;
    reportClientEvent(name, {
      detail,
      dedupeKey,
      dedupeMs,
      meta: {
        playbackSession: playbackSessionRef.current,
        stationId: station?.stationuuid || null,
        stationName: station?.name || null,
        status: statusRef.current,
        isPlaying: isPlayingRef.current,
        activeCandidateMode: activeCandidate?.mode || null,
        activeCandidateFallback: Boolean(activeCandidate?.isFallback),
        candidateCount: candidatesRef.current.length,
        candidateIndex: candidateIndexRef.current,
        failureCount: candidateFailuresRef.current.length,
        ...(meta || {})
      }
    });
  };

  const clearReconnect = () => {
    if (reconnectRef.current.timer !== null) {
      window.clearTimeout(reconnectRef.current.timer);
    }
    reconnectRef.current = { timer: null, attempts: 0 };
  };

  /**
   * May something OTHER than the listener start playback right now?
   *
   * ⚠ Checked where the attempt HAPPENS, never where a timer is scheduled: a
   * reconnect timer set while recovery was permitted can fire after the debt
   * has been raised, and a check at scheduling time would wave it through.
   *
   * The case this closes, found by driving the real timers: after a background
   * return where the element is frozen but NOT paused, the silent-stall
   * watchdog reconnected on its own ~3s later. `paused === false` proves
   * neither continuous audio nor that the listener wants RadioAtlas making
   * sound now — they may have gone to a music service, started a track there,
   * and come back to browse their finds. Radio reappearing three seconds later
   * is a surprise, not continuity.
   *
   * A stream that is genuinely still playing is NOT interrupted by this: the
   * debt is cleared the moment position movement is observed.
   */
  /**
   * The debt that applies to what is on air RIGHT NOW, or null.
   *
   * ⚠ The identity check belongs HERE, not only at the tap. Without it the
   * suppression above degenerated to "some token exists somewhere", and a debt
   * raised on station A froze station B: the listener starts B explicitly, B
   * needs a candidate failover before its first `timeupdate`, and A's stale
   * token refuses it. The tap-path check in `toggle` cannot help — the listener
   * reached B through `playStation`, not through the play/pause control.
   *
   * A token that names another station or an older attempt is INERT, which is
   * the same rule the spending path uses. One predicate, both places.
   */
  const unresolvedRecoveryDebt = (): RecoveryDebt | null => {
    const debt = backgroundResumeEligibleRef.current;
    if (!debt) return null;
    const station = requestedStationRef.current || currentRef.current;
    if (!canSpendRecoveryToken(debt, station?.stationuuid, playbackSessionRef.current)) {
      return null;
    }
    return debt;
  };

  const automaticPlaybackSuppressed = () => {
    if (explicitlyPausedRef.current) return true;
    const debt = unresolvedRecoveryDebt();
    if (!debt) return false;
    return !recoveryAuthorizationCovers(recoveryAuthorizedForRef.current, debt);
  };

  const playbackDiagnosticControl = (audio: HTMLMediaElement): PlaybackDiagnosticControl => {
    let bufferAheadSeconds: number | null = null;
    let durationKind: NonNullable<PlaybackDiagnosticControl['durationKind']> = 'unknown';
    try {
      const now = audio.currentTime;
      const ranges = audio.buffered;
      const count = ranges.length;
      if (Number.isFinite(now) && Number.isInteger(count) && count >= 0) {
        bufferAheadSeconds = 0;
        for (let index = 0; index < count; index += 1) {
          const start = ranges.start(index);
          const end = ranges.end(index);
          if (Number.isFinite(start) && Number.isFinite(end) && start <= now + 0.05 && end >= now) {
            bufferAheadSeconds = Math.min(86_400, Math.round(Math.max(0, end - now) * 10) / 10);
            break;
          }
        }
      }
    } catch {
      bufferAheadSeconds = null;
    }
    try {
      const duration = audio.duration;
      durationKind = duration === Infinity ? 'live' : Number.isFinite(duration) && duration > 0 ? 'finite' : 'unknown';
    } catch {
      durationKind = 'unknown';
    }
    const debt = unresolvedRecoveryDebt();
    const permission = explicitlyPausedRef.current
      ? 'explicit-pause'
      : debt
        ? recoveryAuthorizationCovers(recoveryAuthorizedForRef.current, debt) ? 'authorized' : 'debt-held'
        : 'none';
    const candidate = candidatesRef.current[candidateIndexRef.current] || activeCandidateRef.current;
    const age = watchdogLastTickAtRef.current === null
      ? null
      : Math.min(86_400_000, Math.max(0, Date.now() - watchdogLastTickAtRef.current));
    return {
      candidateMode: candidate?.mode ?? null,
      playPending: playPendingRef.current,
      permission,
      watchdogTicks: Math.min(1_000_000, watchdogTicksRef.current),
      watchdogAgeMs: age,
      watchdogDecision: watchdogDecisionRef.current,
      sessionSeq: Math.min(1_000_000_000, playbackSessionRef.current),
      bufferAheadSeconds,
      durationKind,
      pwaPlaybackCategory: pwaPlaybackSessionRef.current?.getStatus()
    };
  };

  const beginPlaybackSession = () => {
    playbackSessionRef.current += 1;
    explicitResumeObservationRef.current = null;
    cancelPendingPlayRef.current?.(new Error(PLAYBACK_SUPERSEDED));
    playAttemptRef.current += 1;
    playPendingRef.current = false;
    return playbackSessionRef.current;
  };

  const isSessionCurrent = (sessionId: number) => playbackSessionRef.current === sessionId;

  const clearWaitingTimeout = () => {
    if (waitingTimeoutRef.current !== null) {
      window.clearTimeout(waitingTimeoutRef.current);
      waitingTimeoutRef.current = null;
    }
  };

  const syncAudioDiagnosticsData = () => {
    const audio = audioRef.current;
    if (!audio) return;
    const activeCandidate = activeCandidateRef.current;
    audio.dataset.raTransportMode = activeCandidate?.mode || '';
    audio.dataset.raTransportFallback = activeCandidate?.isFallback ? 'true' : 'false';
    audio.dataset.raTransportUrl = activeCandidate?.sourceUrl || '';
    audio.dataset.raTransportCandidateCount = String(candidatesRef.current.length || 0);
    audio.dataset.raTransportCandidateIndex = String(candidateIndexRef.current);
  };

  // Native pause events are queued tasks. A source reset's event can arrive
  // after its caller returns, so a synchronous flag alone cannot distinguish
  // it from a call/headphone interruption. pause() queues exactly one event
  // when the element was not already paused. A subsequent load discards queued
  // media tasks, so each source load must also clear this bookkeeping.
  const pauseForSourceChange = (audio: HTMLAudioElement) => {
    if (!audio.paused) queuedInternalPausesRef.current += 1;
    internalPauseRef.current = true;
    try { audio.pause(); } finally { internalPauseRef.current = false; }
  };

  const cleanupHls = () => {
    if (hlsRef.current) {
      hlsRef.current.destroy();
      hlsRef.current = null;
    }
  };

  const applyEqToGraph = () => {
    const preampNode = preampGainRef.current;
    if (preampNode) {
      preampNode.gain.value = dbToGain(eqEnabled ? sliderToDb(eqPreamp) : 0);
    }
    eqFiltersRef.current.forEach((filter, index) => {
      filter.gain.value = eqEnabled ? sliderToDb(eqBands[index] ?? EQ_CENTER) : 0;
    });
  };

  const applyBalanceToGraph = () => {
    const pannerNode = stereoPannerRef.current;
    if (pannerNode) {
      pannerNode.pan.value = balanceToPan(balance);
    }
  };

  const ensureAudioGraph = () => {
    if (shouldUseLeanPlaybackMode()) return null;
    if (audioGraphFailedRef.current) return null;
    if (audioContextRef.current) return audioContextRef.current;

    const audio = audioRef.current;
    const AudioCtx =
      typeof window !== 'undefined'
        ? (window.AudioContext ||
            // @ts-expect-error legacy Safari
            window.webkitAudioContext)
        : undefined;

    if (!audio || !AudioCtx) {
      return null;
    }

    try {
      const context = new AudioCtx();
      const source = context.createMediaElementSource(audio);
      const preamp = context.createGain();
      const analyser = context.createAnalyser();
      const panner =
        typeof context.createStereoPanner === 'function' ? context.createStereoPanner() : null;
      analyser.fftSize = 256;
      analyser.smoothingTimeConstant = 0.58;
      const filters = EQ_BANDS.map((frequency, index) => {
        const filter = context.createBiquadFilter();
        filter.frequency.value = frequency;
        filter.gain.value = 0;
        filter.Q.value = index === 0 || index === EQ_BANDS.length - 1 ? 0.7 : 1.05;
        filter.type =
          index === 0 ? 'lowshelf' : index === EQ_BANDS.length - 1 ? 'highshelf' : 'peaking';
        return filter;
      });

      source.connect(preamp);
      let currentNode: AudioNode = preamp;
      filters.forEach((filter) => {
        currentNode.connect(filter);
        currentNode = filter;
      });
      currentNode.connect(analyser);
      if (panner) {
        analyser.connect(panner);
        panner.connect(context.destination);
      } else {
        analyser.connect(context.destination);
      }

      audioContextRef.current = context;
      const onContextStateChange = () => {
        recordAudioDiagnostic('audio_context_statechange', audio, context);
        // WebKit may interrupt the graph without pausing its media element.
        // Stop its source as well so ending a call cannot restart radio itself.
        if ((context.state as string) === 'interrupted') pause();
      };
      try {
        context.addEventListener('statechange', onContextStateChange);
        audioContextStateListenerRef.current = onContextStateChange;
      } catch {
        // Diagnostics must not prevent the audio graph from becoming active.
      }
      mediaSourceRef.current = source;
      preampGainRef.current = preamp;
      stereoPannerRef.current = panner;
      eqFiltersRef.current = filters;
      analyserRef.current = analyser;
      // Graph can come up lazily mid-playback; reflect active immediately
      // and (re)start the demand-gated pump.
      setVisualizer({ active: isPlayingRef.current, available: true });
      visualizerControllerRef.current.start();
      return context;
    } catch (error) {
      audioGraphFailedRef.current = true;
      analyserRef.current = null;
      stereoPannerRef.current = null;
      setVisualizer({ active: false, available: false });
      visualizerControllerRef.current.stop();
      pushEvent(`eq: graph failed (${error instanceof Error ? error.message : 'unknown'})`);
      return null;
    }
  };

  const audioContextNeedsResume = () => {
    const state = audioContextRef.current?.state as string | undefined;
    return state === 'suspended' || state === 'interrupted';
  };

  const resumeAudioContext = async () => {
    const context = audioContextRef.current;
    if (!context || !audioContextNeedsResume()) return;
    try {
      await Promise.race([
        context.resume(),
        new Promise<void>((resolve) => window.setTimeout(resolve, AUDIO_CONTEXT_RESUME_TIMEOUT_MS))
      ]);
    } catch (error) {
      pushEvent(`eq: resume failed (${error instanceof Error ? error.message : 'unknown'})`);
    }
  };

  const attachSource = async (
    url: string,
    sessionId = playbackSessionRef.current,
    reason: TransportAttachReason = 'candidate-fallback',
    candidateMode: PlaybackDiagnosticControl['candidateMode'] = null
  ) => {
    const audio = audioRef.current;
    if (!audio) return;

    pauseForSourceChange(audio);
    cleanupHls();
    clearWaitingTimeout();
    candidateStartedAtRef.current = Date.now();
    candidateHasPlayedRef.current = false;
    pushEvent(`source: ${url}`);

    if (isHls(url) && !audio.canPlayType('application/vnd.apple.mpegurl')) {
      const mod = await import('hls.js/dist/hls.light.mjs');
      // The await above is the danger window: a station switch during the
      // import must NOT let this (now-stale) call attach to the shared <audio>.
      if (!isSessionCurrent(sessionId)) return;
      queuedInternalPausesRef.current = 0;
      recordAudioDiagnostic('transport_attach', audio, audioContextRef.current, {
        actionReason: reason,
        candidateMode
      });
      const hls = attachHlsIfCurrent(
        mod.default as unknown as HlsConstructor,
        audio,
        url,
        () => isSessionCurrent(sessionId)
      );
      if (!hls) {
        pushEvent('hls: superseded before attach');
        return;
      }
      hlsRef.current = hls;
      pushEvent('hls: attached');
    } else {
      if ('srcObject' in audio) {
        try {
          (audio as HTMLAudioElement & { srcObject?: MediaStream | null }).srcObject = null;
        } catch {
          // ignore browsers that do not allow resetting srcObject here
        }
      }
      recordAudioDiagnostic('transport_attach', audio, audioContextRef.current, {
        actionReason: reason,
        candidateMode
      });
      audio.src = url;
      audio.load();
      queuedInternalPausesRef.current = 0;
    }
  };

  const recordCandidateFailure = (
    url: string,
    error: string,
    phase: PlaybackFailurePhase
  ) => {
    if (!url.includes('/stream?url=') && (phase === 'attach' || phase === 'play')) {
      noteDirectCandidateFailure(url);
    }
    const nextFailure = toPlaybackFailure(error, { url, phase });
    candidateFailuresRef.current = [...candidateFailuresRef.current, nextFailure].slice(-8);
    lastErrorRef.current = error;
    pushEvent(`playback: candidate failed (${phase}) ${url} :: ${error}`);
    reportPlaybackEvent('audio_candidate_failed', {
      detail: error,
      dedupeKey: `audio_candidate_failed:${playbackSessionRef.current}:${phase}:${url.split(/[?#]/, 1)[0]}`,
      dedupeMs: 15_000,
      meta: {
        phase,
        url: url.split(/[?#]/, 1)[0],
        failureKind: nextFailure.kind
      }
    });
    if (isHls(url)) {
      reportClientEvent('hls_error', {
        detail: error,
        dedupeKey: `hls_error:${phase}:${url.split(/[?#]/, 1)[0]}`,
        dedupeMs: 15_000,
        meta: {
          phase,
          url: url.split(/[?#]/, 1)[0]
        }
      });
    }
  };

  const playCandidateAtIndex = async (
    startIndex: number,
    sessionId = playbackSessionRef.current,
    attachReason: TransportAttachReason = 'candidate-fallback'
  ): Promise<PlayCandidateResult> => {
    const audio = audioRef.current;
    if (!audio) {
      return { ok: false, error: 'Audio engine unavailable' };
    }

    if (!isSessionCurrent(sessionId)) {
      return { ok: false, error: PLAYBACK_SUPERSEDED, superseded: true };
    }

    const list = candidatesRef.current;
    if (startIndex < 0 || startIndex >= list.length) {
      return { ok: false, error: 'no playable candidate' };
    }

    let lastError = 'no playable candidate';
    for (let index = startIndex; index < list.length; index += 1) {
      if (!isSessionCurrent(sessionId)) {
        return { ok: false, error: PLAYBACK_SUPERSEDED, superseded: true };
      }
      // ⚠ Re-asked on every turn of the loop, not once at the door.
      //
      // Permission can be withdrawn DURING an attempt: the sleep timer fires,
      // the headphones come out, the listener taps Pause, or the app goes away
      // and comes back with a fresh debt. All of that can land inside the
      // awaits below — `attachSource` alone can await a dynamic `hls.js`
      // import. A check at the entrance says only that the attempt was allowed
      // to BEGIN, and the thing that must be true is that it is allowed to make
      // sound NOW.
      if (automaticPlaybackSuppressed()) {
        recordAudioDiagnostic('transport_recovery_decision', audio, audioContextRef.current, {
          actionReason: explicitlyPausedRef.current ? 'explicit-pause' : 'debt-held'
        });
        pushEvent('audio: candidate start held for an unresolved background debt');
        return { ok: false, error: PLAYBACK_HELD, held: true };
      }
      const nextCandidate = list[index];
      const nextUrl = nextCandidate.url;
      candidateIndexRef.current = index;
      try {
        try {
          await attachSource(
            nextUrl,
            sessionId,
            index > startIndex ? 'candidate-fallback' : attachReason,
            nextCandidate.mode
          );
        } catch (error) {
          const attachError =
            error instanceof Error ? error.message : formatMediaError(audio) || 'attach failed';
          lastError = attachError;
          recordCandidateFailure(nextUrl, attachError, 'attach');
          continue;
        }
        if (!isSessionCurrent(sessionId)) {
          return { ok: false, error: PLAYBACK_SUPERSEDED, superseded: true };
        }
        if (!shouldUseLeanPlaybackMode() || shouldForceAudioGraph()) {
          ensureAudioGraph();
          applyEqToGraph();
          applyBalanceToGraph();
          await resumeAudioContext();
        }
        if (!isSessionCurrent(sessionId)) {
          return { ok: false, error: PLAYBACK_SUPERSEDED, superseded: true };
        }
        // The last gate before sound. `attachSource` and the audio-graph setup
        // above both await, so this is a different moment from the one at the
        // top of the iteration — and it is the moment that matters.
        //
        // ⚠ Placed BEFORE `play()`, never after: refusing a settled `play()`
        // would mean calling `pause()`/`load()` on top of it, which is the
        // AbortError cascade `candidateSwitchGuard.ts` exists to prevent. An
        // in-flight `play()` is still nobody's to interrupt.
        if (automaticPlaybackSuppressed()) {
          recordAudioDiagnostic('transport_recovery_decision', audio, audioContextRef.current, {
            actionReason: explicitlyPausedRef.current ? 'explicit-pause' : 'debt-held'
          });
          pushEvent('audio: play held for an unresolved background debt');
          return { ok: false, error: PLAYBACK_HELD, held: true };
        }
        const attempt = ++playAttemptRef.current;
        playPendingRef.current = true;
        // Settlement diagnostics describe the attempt that started this
        // native promise. The playback state machine keeps its original
        // settlement behavior; this flag only prevents late promise outcomes
        // from being attributed to a later attempt in the same session.
        let diagnosticSettlementRecorded = false;
        const diagnosticSessionId = sessionId;
        const diagnosticAttempt = attempt;
        const diagnosticCandidateMode = nextCandidate.mode;
        const recordSettlement = (actionReason: NonNullable<PlaybackDiagnosticControl['actionReason']>) => {
          if (diagnosticSettlementRecorded) return;
          diagnosticSettlementRecorded = true;
          const superseded = actionReason === 'superseded' ||
            diagnosticSessionId !== playbackSessionRef.current ||
            diagnosticAttempt !== playAttemptRef.current;
          if (superseded) {
            recordPlaybackDiagnostic('transport_play_settled', undefined, undefined, {
              actionReason: 'superseded',
              sessionSeq: Math.min(1_000_000_000, diagnosticSessionId)
            });
          } else {
            recordAudioDiagnostic('transport_play_settled', audio, audioContextRef.current, {
              actionReason,
              candidateMode: diagnosticCandidateMode
            });
          }
        };
        try {
          // Native play can remain pending on a dead source without an error
          // event. Its owner must settle before walking to the next candidate.
          await new Promise<void>((resolve, reject) => {
            const position = audio.currentTime;
            const finish = (
              error?: Error,
              actionReason: NonNullable<PlaybackDiagnosticControl['actionReason']> = 'resolved'
            ) => {
              window.clearTimeout(timer);
              audio.removeEventListener('error', onError);
              if (cancelPendingPlayRef.current === cancel) cancelPendingPlayRef.current = null;
              recordSettlement(actionReason);
              if (error) reject(error); else resolve();
            };
            const cancel = (error: Error) => finish(error, 'superseded');
            const onError = () => finish(new Error(formatMediaError(audio) || 'Playback failed'), 'media-error');
            const timer = window.setTimeout(() => {
              // Background JS can lag behind the native player. Progress is
              // proof of playback even if its promise callback was delayed.
              if (!audio.paused && Math.abs(audio.currentTime - position) > 0.05) finish(undefined, 'deadline-progress');
              else {
                finish(new Error('Playback startup timed out'), 'timeout');
                pauseForSourceChange(audio);
              }
            }, PLAY_REQUEST_TIMEOUT_MS);
            cancelPendingPlayRef.current = cancel;
            audio.addEventListener('error', onError);
            try {
              audio.play().then(
                () => finish(undefined, 'resolved'),
                (error: Error) => finish(error, nativePlayRejectionReason(error))
              );
            } catch (error) {
              finish(error instanceof Error ? error : new Error('Playback failed'), nativePlayRejectionReason(error));
            }
          });
        } finally {
          if (attempt === playAttemptRef.current) {
            playPendingRef.current = false;
            playPendingDeferralsRef.current = 0;
          }
        }
        if (!isSessionCurrent(sessionId)) {
          return { ok: false, error: PLAYBACK_SUPERSEDED, superseded: true };
        }
        activeUrlRef.current = nextUrl;
        activeCandidateRef.current = nextCandidate;
        syncAudioDiagnosticsData();
        setErrorMessage(null);
        setPlaybackFailure(null);
        lastErrorRef.current = null;
        if (index > startIndex || nextCandidate.isFallback) {
          reportPlaybackEvent('audio_fallback_candidate', {
            detail: nextCandidate.label,
            dedupeKey: `audio_fallback_candidate:${sessionId}:${nextUrl.split(/[?#]/, 1)[0]}`,
            dedupeMs: 10_000,
            meta: {
              candidateIndex: index,
              candidateMode: nextCandidate.mode,
              fallback: nextCandidate.isFallback,
              sourceUrl: nextCandidate.sourceUrl.split(/[?#]/, 1)[0]
            }
          });
        }
        return {
          ok: true,
          activeCandidate: nextCandidate,
          startupMs: candidateStartedAtRef.current
            ? Date.now() - candidateStartedAtRef.current
            : null
        };
      } catch (error) {
        if (!isSessionCurrent(sessionId)) {
          return { ok: false, error: PLAYBACK_SUPERSEDED, superseded: true };
        }
        lastError =
          error instanceof Error ? error.message : formatMediaError(audio) || 'Playback failed';
        recordCandidateFailure(nextUrl, lastError, 'play');
      }
    }

    const normalizedFailure = toPlaybackFailure('no playable candidate', {
      blockedMixedContent: candidatePlanRef.current.blockedMixedContent,
      apiUnavailable: candidatePlanRef.current.apiUnavailable
    });
    setStatus('error');
    setIsPlaying(false);
    setPlaybackFailure(normalizedFailure);
    setErrorMessage(normalizedFailure.message);
    return { ok: false, error: normalizedFailure.message };
  };

  /**
   * ⚠ Three-valued, and the third value is the point.
   *
   * This returned a bare boolean, and all four automatic callers read `false`
   * as «этой станции больше нечего играть»: they scheduled a reconnect, and the
   * error handler additionally tore the station off the air and painted «нет
   * доступного потока». But `false` also came back when the walk was simply
   * FORBIDDEN — a held attempt reported as a dead station, on a stream nothing
   * had proven was broken.
   *
   *   started    a candidate is attaching; the caller has nothing to do
   *   exhausted  the list really is spent; escalate
   *   suppressed nobody may start audio for this debt; do NOTHING, and above
   *              all do not tell the listener their station is unplayable
   */
  const tryNextCandidate = async (
    sessionId = playbackSessionRef.current
  ): Promise<'started' | 'exhausted' | 'suppressed'> => {
    if (!isSessionCurrent(sessionId)) {
      return 'exhausted';
    }
    // Execution-time gate. Every automatic caller — the error handler, the
    // buffering timeout, `ended`, the stall watchdog — arrives here, so one
    // check covers them all without touching the listener's own Play, which
    // goes through `playCandidateAtIndex` directly after authorising itself.
    if (automaticPlaybackSuppressed()) {
      recordAudioDiagnostic('transport_recovery_decision', audioRef.current, audioContextRef.current, {
        actionReason: explicitlyPausedRef.current ? 'explicit-pause' : 'debt-held'
      });
      pushEvent('audio: automatic candidate walk held for an unresolved background debt');
      return 'suppressed';
    }
    const list = candidatesRef.current;
    if (candidateIndexRef.current >= list.length - 1) {
      recordAudioDiagnostic('transport_recovery_decision', audioRef.current, audioContextRef.current, {
        actionReason: 'exhausted'
      });
      return 'exhausted';
    }
    const result = await playCandidateAtIndex(candidateIndexRef.current + 1, sessionId, 'candidate-fallback');
    // Permission can be withdrawn mid-walk; that is still not exhaustion.
    if (result.held) return 'suppressed';
    if (!result.ok) {
      // The awaited candidate walk may have been superseded by Pause or a
      // station change. Do not attach that stale outcome to the new audio.
      if (!result.superseded && isSessionCurrent(sessionId)) {
        recordAudioDiagnostic('transport_recovery_decision', audioRef.current, audioContextRef.current, {
          actionReason: 'exhausted'
        });
      }
      return 'exhausted';
    }
    return 'started';
  };

  const scheduleReconnect = (sessionId = playbackSessionRef.current) => {
    const audio = audioRef.current;
    if (
      !audio ||
      (!requestedStationRef.current && !currentRef.current) ||
      reconnectRef.current.timer !== null ||
      !isSessionCurrent(sessionId)
    ) {
      return;
    }

    reconnectRef.current.attempts += 1;
    recordAudioDiagnostic('transport_recovery_decision', audio, audioContextRef.current, {
      actionReason: 'reconnect-scheduled'
    });
    const delay = Math.min(15000, 2000 * reconnectRef.current.attempts);
    reportPlaybackEvent('audio_reconnect_scheduled', {
      detail: String(reconnectRef.current.attempts),
      dedupeKey: `audio_reconnect_scheduled:${sessionId}:${reconnectRef.current.attempts}`,
      dedupeMs: 2_000,
      meta: {
        attempt: reconnectRef.current.attempts,
        delayMs: delay
      }
    });
    reconnectRef.current.timer = window.setTimeout(async () => {
      reconnectRef.current.timer = null;
      if (!isSessionCurrent(sessionId)) {
        return;
      }
      // ⚠ Checked HERE, not where the timer was scheduled. A reconnect armed
      // while recovery was permitted can fire after a background return has
      // raised a debt, and a scheduling-time check would let it through.
      if (automaticPlaybackSuppressed()) {
        pushEvent('audio: reconnect held for an unresolved background debt');
        return;
      }
      try {
        const result = await playCandidateAtIndex(0, sessionId, 'reconnect');
        if (!result.ok) {
          throw new Error(result.error || 'reconnect failed');
        }
        reportPlaybackEvent('audio_reconnect_recovered', {
          dedupeKey: `audio_reconnect_recovered:${sessionId}:${reconnectRef.current.attempts}`,
          dedupeMs: 5_000,
          meta: {
            attempt: reconnectRef.current.attempts
          }
        });
      } catch {
        if (isSessionCurrent(sessionId)) {
          scheduleReconnect(sessionId);
        }
      }
    }, delay);
  };

  const setEqBand = (index: number, value: number) => {
    setEqBands((prev) => {
      if (index < 0 || index >= prev.length) return prev;
      const nextValue = clampPercent(value);
      if (Math.abs((prev[index] ?? EQ_CENTER) - nextValue) < 0.01) {
        return prev;
      }
      const next = [...prev];
      next[index] = nextValue;
      return next;
    });
  };

  const resetEq = () => {
    setEqEnabled(true);
    setEqPreamp(EQ_CENTER);
    setEqBands(createDefaultEqBands());
  };

  useEffect(() => {
    currentRef.current = current;
  }, [current]);

  useEffect(() => {
    statusRef.current = status;
  }, [status]);

  useEffect(() => {
    isPlayingRef.current = isPlaying;
  }, [isPlaying]);

  useEffect(() => {
    queuedInternalPausesRef.current = 0;
    const audio =
      typeof document !== 'undefined' ? document.createElement('audio') : new Audio();
    const leanPlayback = shouldUseLeanPlaybackMode();
    audio.preload = leanPlayback ? 'none' : 'auto';
    audio.controls = false;
    if (!leanPlayback) {
      audio.crossOrigin = 'anonymous';
    }
    audio.setAttribute('playsinline', 'true');
    audio.setAttribute('webkit-playsinline', 'true');
    // Boolean HTML attributes are enabled by their presence, even "false".
    // Only our explicit play() may start a newly attached station.
    audio.autoplay = false;
    if (audio instanceof HTMLAudioElement) {
      audio.className = 'audio-hidden';
      document.body.appendChild(audio);
    }
    audioRef.current = audio;
    const unregisterPlaybackControl = registerPlaybackControlProvider(
      audio,
      () => playbackDiagnosticControl(audio)
    );
    if (shouldForceAudioGraph()) {
      ensureAudioGraph();
    }
    if (leanPlayback) {
      pushEvent('audio: lean playback mode enabled');
      reportPlaybackEvent('audio_lean_playback_mode', {
        dedupeKey: 'audio_lean_playback_mode'
      });
    }

    const handlePlay = () => {
      recordAudioDiagnostic('audio_play', audio, audioContextRef.current);
    };
    const handlePlaying = () => {
      recordAudioDiagnostic('audio_playing', audio, audioContextRef.current);
      const requestedStation = requestedStationRef.current;
      candidateHasPlayedRef.current = true;
      lastProgressRef.current = { time: audio.currentTime || 0, at: Date.now() };
      if (requestedStation) {
        setCurrent((prev) =>
          prev?.stationuuid === requestedStation.stationuuid ? prev : requestedStation
        );
      }
      // On air now, so the waiting state has nothing left to hold.
      setPending(null);
      setStatus('playing');
      setIsPlaying(true);
      setErrorMessage(null);
      lastErrorRef.current = null;
      clearReconnect();
      clearWaitingTimeout();
      pushEvent('audio: playing');
      reportPlaybackEvent('audio_playing', {
        dedupeKey: `audio_playing:${playbackSessionRef.current}:${requestedStation?.stationuuid || currentRef.current?.stationuuid || 'unknown'}`,
        dedupeMs: 4_000
      });
      if ('mediaSession' in navigator && 'setPositionState' in navigator.mediaSession) {
        try {
          // This player always represents live radio, even when the browser
          // exposes a finite buffer duration. Clear any stale OS seek state.
          (navigator.mediaSession.setPositionState as () => void)();
        } catch {
          // ignore
        }
      }
    };
    const handlePause = () => {
      recordAudioDiagnostic('audio_pause', audio, audioContextRef.current);
      if (internalPauseRef.current || queuedInternalPausesRef.current > 0) {
        if (queuedInternalPausesRef.current > 0) queuedInternalPausesRef.current -= 1;
        return;
      }
      // A queued pause from a command already followed by Play is obsolete.
      if (!audio.paused) return;
      explicitResumeObservationRef.current = null;
      // Reaching the media's end also queues pause, followed by ended. That
      // path owns same-station stream recovery and is not an interruption.
      if (audio.ended) return;
      const nativeInterruption = !explicitlyPausedRef.current;
      if (nativeInterruption) {
        explicitlyPausedRef.current = true;
        if (playPendingRef.current) beginPlaybackSession();
        clearReconnect();
        clearWaitingTimeout();
        recoveryAuthorizedForRef.current = null;
      }
      // Native interruptions can occur while visible, and headphone controls
      // need never produce visibilitychange. Keep a same-station reconnect
      // available without allowing any automatic restart.
      const station = requestedStationRef.current || currentRef.current;
      if (station && (nativeInterruption ||
          (!stationStartingRef.current && document.visibilityState === 'hidden' && candidateHasPlayedRef.current))) {
        backgroundResumeEligibleRef.current = {
          stationId: station.stationuuid,
          session: playbackSessionRef.current,
          cycleId: ++backgroundCycleRef.current
        };
        recoveryAuthorizedForRef.current = null;
      }
      setIsPlaying(false);
      if (requestedStationRef.current || currentRef.current) {
        setStatus((prev) => (prev === 'error' ? prev : 'paused'));
      }
      pushEvent('audio: pause');
    };
    const handleTimeUpdate = () => {
      const now = audio.currentTime || 0;
      const observation = explicitResumeObservationRef.current;
      if (observation && Math.abs(now - observation.position) > 0.05) {
        explicitResumeObservationRef.current = null;
        backgroundResumeEligibleRef.current = null;
        recoveryAuthorizedForRef.current = null;
        if (!audio.paused) {
          setStatus('playing');
          setIsPlaying(true);
        }
      }
      // Surrender: the stream is demonstrably producing audio, so nothing is
      // owed. Position movement, not a `playing` event — an event fires when
      // the element THINKS it started, which is the distinction that made two
      // production checks lie tonight.
      if (backgroundResumeEligibleRef.current && now > lastProgressRef.current.time) {
        // Measured movement is the only proof this lane accepts. It closes the
        // debt AND the listener's standing authorisation together, so ordinary
        // Pause/Play returns to ordinary semantics from here.
        backgroundResumeEligibleRef.current = null;
        recoveryAuthorizedForRef.current = null;
      }
      // Any real position MOVEMENT means the stream is alive (abs, not just >, so
      // an HLS live-edge reset still counts). Flat currentTime while unpaused for
      // STALL_WATCHDOG_THRESHOLD_MS is a silent stall the watchdog recovers.
      if (Math.abs(now - lastProgressRef.current.time) > 0.05) {
        lastProgressRef.current = { time: now, at: Date.now() };
      }
      setCurrentTime(now);
      recordAudioDiagnostic('audio_progress', audio, audioContextRef.current);
    };
    const handleWaiting = (event?: Event) => {
      recordAudioDiagnostic(event?.type === 'stalled' ? 'audio_stalled' : 'audio_waiting', audio, audioContextRef.current);
      // A manually paused element (user pause, sleep-timer, or headphone-unplug —
      // all call pause() without bumping the session or clearing the refs) can
      // still emit 'waiting'/'stalled' when its buffer goes idle. Without this
      // guard the rebuffer timer below would fire tryNextCandidate → audio.play()
      // and silently RESUME the stream the user just paused (and, after a
      // headphone unplug, blast it through the phone speaker). Mirror the
      // `!audio.paused` guard handleVisibility already uses: never act on a
      // buffering event while paused. After audio.play() the element is NOT
      // paused even during startup buffering, so this only bails on a real pause.
      if (audio.paused) {
        pushEvent('audio: waiting (ignored, paused)');
        return;
      }
      const explicitObservation = explicitResumeObservationRef.current;
      if (explicitObservation && Date.now() - explicitObservation.startedAt < STALL_WATCHDOG_THRESHOLD_MS) {
        setStatus('buffering');
        return;
      }
      const activeSession = playbackSessionRef.current;
      if (requestedStationRef.current || currentRef.current) {
        setStatus('buffering');
        clearWaitingTimeout();
        const elapsedSinceAttach = candidateStartedAtRef.current
          ? Date.now() - candidateStartedAtRef.current
          : 0;
        const timeoutMs = candidateHasPlayedRef.current
          ? REBUFFER_GRACE_MS
          : Math.max(4000, STARTUP_BUFFER_GRACE_MS - elapsedSinceAttach);
        const positionWhenWaiting = audio.currentTime || 0;
        waitingTimeoutRef.current = window.setTimeout(() => {
          waitingTimeoutRef.current = null;
          if (!isSessionCurrent(activeSession) || audio.paused) return;
          // A stalled network read is not necessarily stalled playback: Safari
          // can keep playing its native buffer while withholding playing and
          // timeupdate in the background. Never reload that working element
          // merely because a (possibly throttled) JS timer eventually fired.
          const position = audio.currentTime || 0;
          if (candidateHasPlayedRef.current && Math.abs(position - positionWhenWaiting) > 0.05) {
            lastProgressRef.current = { time: position, at: Date.now() };
            setStatus('playing');
            setIsPlaying(true);
            pushEvent('audio: buffering timer cancelled, playback advanced');
            return;
          }
          // Never tear down a play() that is still in flight — that is the
          // AbortError which used to be reported as a dead station.
          const decision = decideCandidateSwitch({
            playPending: playPendingRef.current,
            deferrals: playPendingDeferralsRef.current
          });
          if (decision.action === 'defer') {
            playPendingDeferralsRef.current = decision.deferrals;
            recordAudioDiagnostic('transport_recovery_decision', audio, audioContextRef.current, {
              actionReason: 'pending-deferred'
            });
            pushEvent('audio: play still pending, holding the candidate switch');
            waitingTimeoutRef.current = window.setTimeout(
              () => audio.dispatchEvent(new Event('waiting')),
              decision.recheckMs
            );
            return;
          }
          playPendingDeferralsRef.current = 0;
          if (playPendingRef.current) {
            cancelPendingPlayRef.current?.(new Error('Playback startup timed out'));
            return;
          }
          if ((requestedStationRef.current || currentRef.current) && isSessionCurrent(activeSession)) {
            tryNextCandidate(activeSession).then((outcome) => {
              if ((!requestedStationRef.current && !currentRef.current) || !isSessionCurrent(activeSession)) {
                return;
              }
              // Held, not spent: arming a reconnect here would put the debt
              // right back on a timer the listener never asked for.
              if (outcome === 'suppressed') return;
              if (outcome === 'started') {
                pushEvent('audio: prolonged buffering, switched candidate');
                reportPlaybackEvent('audio_buffering_candidate_switch', {
                  dedupeKey: `audio_buffering_candidate_switch:${activeSession}`,
                  dedupeMs: 5_000
                });
                return;
              }
              pushEvent('audio: prolonged buffering, reconnecting...');
              reportPlaybackEvent('audio_buffering_reconnect', {
                dedupeKey: `audio_buffering_reconnect:${activeSession}`,
                dedupeMs: 5_000
              });
              scheduleReconnect(activeSession);
            });
          }
        }, timeoutMs);
      }
      pushEvent('audio: waiting');
    };
    const handleError = () => {
      recordAudioDiagnostic('audio_error', audio, audioContextRef.current);
      // A startup failure reports both `error` and a rejected play() promise.
      // The pending play already owns the fallback loop. A second walk here
      // races it, can clear the station, and leave successful audio with no
      // player controls (reproduced with Nova 96.9's alternate stream).
      if (playPendingRef.current) return;
      const activeSession = playbackSessionRef.current;
      const activeUrl =
        activeUrlRef.current || candidatesRef.current[candidateIndexRef.current]?.url || 'unknown';
      recordCandidateFailure(
        activeUrl,
        formatMediaError(audio) || 'runtime playback error',
        'runtime'
      );
      if (requestedStationRef.current || currentRef.current) {
        // ⚠ Captured BEFORE the walk. playStation's own failure path clears
        // requestedStationRef while this walk is still in flight, so by the
        // time «exhausted» arrives both refs can be null — measured on
        // production 11.09.2026: proxy candidate → 502 → the station the
        // listener had just tapped vanished from the mini player a second
        // after «Буферизация», with nothing on screen to retry. The station
        // asked for is the one that must stay.
        const askedStation = requestedStationRef.current || currentRef.current;
        tryNextCandidate(activeSession).then((outcome) => {
          if (!isSessionCurrent(activeSession)) {
            return;
          }
          // ⚠ A HELD walk must not reach the block below. Nothing here has been
          // proven dead: the debt says «не запускай сам», and answering that by
          // taking the station off the air, painting an error and arming a
          // reconnect is the loudest possible way to obey a rule about silence.
          if (outcome === 'suppressed') return;
          if (outcome === 'exhausted') {
            const lostStation = requestedStationRef.current || currentRef.current || askedStation;
            requestedStationRef.current = null;
            setCurrent(null);
            // ⚠ The station STAYS on screen as `pending`, and that is the whole
            // repair. Nulling both left the listener with no source and no
            // retry: the dock renders `current ?? pending`, and `toggle()`
            // returned early on a missing station, so a total failure removed
            // the thing they had asked for along with any way to try again.
            //
            // `current` still means ON AIR and is still null here — the
            // documented invariant is intact. `pending` means "asked for, not
            // producing audio", which is exactly true, so the dock shows the
            // source with an honest error rather than claiming a broadcast.
            setPending(lostStation ?? null);
            setStatus('error');
            setIsPlaying(false);
            const finalFailure = toPlaybackFailure('no playable candidate', {
              blockedMixedContent: candidatePlanRef.current.blockedMixedContent,
              apiUnavailable: candidatePlanRef.current.apiUnavailable
            });
            setPlaybackFailure(finalFailure);
            setErrorMessage(finalFailure.message);
            if (finalFailure.kind === 'no-playable-candidate') {
              scheduleReconnect(activeSession);
            }
          }
        });
      }
      pushEvent('audio: error');
    };
    const handleEnded = () => {
      recordAudioDiagnostic('audio_ended', audio, audioContextRef.current);
      if (automaticPlaybackSuppressed()) return;
      const activeSession = playbackSessionRef.current;
      if (requestedStationRef.current || currentRef.current) {
        setStatus('buffering');
        setIsPlaying(false);
        tryNextCandidate(activeSession).then((outcome) => {
          if (!isSessionCurrent(activeSession) || (!requestedStationRef.current && !currentRef.current)) {
            return;
          }
          if (outcome === 'exhausted') {
            scheduleReconnect(activeSession);
          }
        });
      }
      pushEvent('audio: ended');
    };

    audio.addEventListener('play', handlePlay);
    audio.addEventListener('playing', handlePlaying);
    audio.addEventListener('pause', handlePause);
    audio.addEventListener('timeupdate', handleTimeUpdate);
    audio.addEventListener('waiting', handleWaiting);
    audio.addEventListener('stalled', handleWaiting);
    audio.addEventListener('error', handleError);
    const handleEmptied = () =>
      recordAudioDiagnostic('audio_emptied', audio, audioContextRef.current);
    audio.addEventListener('emptied', handleEmptied);
    audio.addEventListener('ended', handleEnded);

    // Silent-stall watchdog (see STALL_WATCHDOG_* above): catches streams that go
    // quiet WITHOUT firing waiting/stalled/error/ended, which the event-driven
    // recovery would otherwise miss entirely.
    const stallWatchdog = window.setInterval(() => {
      const recordingWatchdog = playbackDiagnosticsEnabled();
      if (recordingWatchdog) {
        watchdogTicksRef.current = Math.min(1_000_000, watchdogTicksRef.current + 1);
        watchdogLastTickAtRef.current = Date.now();
        watchdogDecisionRef.current = 'not-run';
      }
      const noteWatchdogDecision = (decision: NonNullable<PlaybackDiagnosticControl['watchdogDecision']>) => {
        if (recordingWatchdog) watchdogDecisionRef.current = decision;
      };
      const position = audio.currentTime || 0;
      // Same epsilon and reasoning as handleTimeUpdate: real position MOVEMENT
      // means the stream is alive. Reading it here rather than trusting the
      // `timeupdate`-driven clock is what makes the watchdog safe across a
      // backgrounded tab, where those events stop arriving but playback does not.
      const positionMoved = Math.abs(position - lastProgressRef.current.time) > 0.05;
      if (positionMoved) {
        lastProgressRef.current = { time: position, at: Date.now() };
      }
      const observation = explicitResumeObservationRef.current;
      if (observation && (observation.session !== playbackSessionRef.current ||
          observation.stationId !== (requestedStationRef.current || currentRef.current)?.stationuuid ||
          observation.candidateUrl !== activeUrlRef.current)) {
        explicitResumeObservationRef.current = null;
      } else if (observation && Math.abs(position - observation.position) > 0.05) {
        explicitResumeObservationRef.current = null;
        backgroundResumeEligibleRef.current = null;
        recoveryAuthorizedForRef.current = null;
        if (!audio.paused) {
          setStatus('playing');
          setIsPlaying(true);
        }
      }
      const activeObservation = explicitResumeObservationRef.current;
      if (activeObservation && Date.now() - activeObservation.startedAt < STALL_WATCHDOG_THRESHOLD_MS) {
        noteWatchdogDecision('observation-grace');
        return;
      }
      const paused = audio.paused;
      const hasPlayed = candidateHasPlayedRef.current;
      const hasStation = Boolean(requestedStationRef.current || currentRef.current);
      const playPending = playPendingRef.current;
      const waitingTimer = waitingTimeoutRef.current !== null;
      const reconnectTimer = reconnectRef.current.timer !== null;
      const status = statusRef.current;
      const msSinceProgress = Date.now() - lastProgressRef.current.at;
      const shouldRecover = shouldRecoverFromSilentStall({
        paused,
        hasPlayed,
        hasStation,
        recovering: playPending || waitingTimer || reconnectTimer,
        status,
        positionMoved,
        msSinceProgress
      });
      if (!shouldRecover) {
        if (positionMoved) noteWatchdogDecision('progress');
        else if (paused) noteWatchdogDecision('paused');
        else if (!hasStation) noteWatchdogDecision('no-station');
        else if (!hasPlayed) noteWatchdogDecision('not-started');
        else if (playPending) noteWatchdogDecision('play-pending');
        else if (waitingTimer) noteWatchdogDecision('waiting-timer');
        else if (reconnectTimer) noteWatchdogDecision('reconnect-timer');
        else if (status === 'paused' || status === 'idle' || status === 'error') noteWatchdogDecision('inactive-status');
        else if (msSinceProgress < STALL_WATCHDOG_THRESHOLD_MS) noteWatchdogDecision('below-threshold');
        return;
      }
      noteWatchdogDecision('recover-requested');
      explicitResumeObservationRef.current = null;
      const activeSession = playbackSessionRef.current;
      // Re-arm so we don't re-fire every tick while recovery is in flight.
      lastProgressRef.current = { time: audio.currentTime || 0, at: Date.now() };
      pushEvent('audio: silent stall (no progress) — recovering same station');
      reportPlaybackEvent('audio_silent_stall', {
        dedupeKey: `audio_silent_stall:${activeSession}`,
        dedupeMs: 5_000
      });
      setStatus('buffering');
      tryNextCandidate(activeSession).then((outcome) => {
        if (!isSessionCurrent(activeSession) || (!requestedStationRef.current && !currentRef.current)) return;
        if (outcome === 'exhausted') scheduleReconnect(activeSession);
      });
    }, STALL_WATCHDOG_INTERVAL_MS);

    /*
     * `audio_background_resume_attempt` only ever recorded that we WENT to the
     * background. Whether playback then survived was never recorded at all —
     * which is why "how well does the web build hold background playback" has
     * been unanswerable, and that is the one question deciding whether a native
     * app is worth building (a TWA would not change it: it is the same web
     * engine). Prod, 24 h to 2026-08-26: 11 backgroundings, 3 silent stalls, and
     * nothing linking the two.
     */
    const reportBackgroundOutcome = () => {
      const marker = backgroundedRef.current;
      backgroundedRef.current = null;
      if (!marker) return;
      // Somebody started a different station while we were away; the question no
      // longer has an answer, and guessing one would poison the counter.
      if (marker.session !== playbackSessionRef.current) return;

      const hiddenMs = Date.now() - marker.at;
      const advancedMs = ((audio.currentTime || 0) - marker.position) * 1000;
      const verdict = judgeBackgroundPlayback({ paused: audio.paused, hiddenMs, advancedMs });

      // The token is granted BEFORE the `unknown` early-return, which is the
      // whole point: `unknown` only means the background was too short to
      // classify, NOT that the stream is healthy. The OS can kill a socket in
      // five seconds, and this is the only place that still knows we were
      // playing when the app went away.
      //
      // `survived` is the one verdict that surrenders it: the audio measurably
      // advanced, so there is nothing to recover.
      const cycleStation = requestedStationRef.current || currentRef.current;
      if (marker.wasPlaying && verdict !== 'survived' && cycleStation) {
        backgroundCycleRef.current += 1;
        // ⚠ The token NAMES what it permits. A bare boolean would say only
        // "something recently looked suspicious", and a listener who switches
        // station before the first `timeupdate` would carry station A's
        // recovery debt onto station B. Binding the identity makes the "same
        // station" promise provable from the state itself rather than from the
        // current shape of the code around it.
        backgroundResumeEligibleRef.current = {
          stationId: cycleStation.stationuuid,
          cycleId: backgroundCycleRef.current,
          session: playbackSessionRef.current
        };
      } else if (verdict === 'survived') {
        backgroundResumeEligibleRef.current = null;
      }

      if (verdict === 'unknown') return;

      // Two call sites rather than one with a ternary name, and that is load
      // bearing. The API's allow-list guard scans these sources for a quoted
      // event name sitting directly inside the report call, so a computed name
      // reads as "not emitted by the web app" and fails the build. Do not tidy
      // this into one call: the events would then be answered 400 and lost.
      // (Nor spell the scanned pattern out in a comment — it gets picked up as
      // an event name of its own. Both mistakes were made getting this in.)
      const outcome = {
        dedupeKey: `audio_background_outcome:${marker.session}:${marker.at}`,
        dedupeMs: 5_000,
        meta: {
          hiddenSeconds: Math.round(hiddenMs / 1000),
          advancedSeconds: Math.round(advancedMs / 1000)
        }
      };
      if (verdict === 'survived') {
        reportPlaybackEvent('audio_background_survived', outcome);
      } else {
        reportPlaybackEvent('audio_background_died', outcome);
      }

      // ⚠ Deliberately NOT forcing a pause here on `died`.
      //
      // When the OS paused the element, `handlePause` has already produced the
      // honest state — status 'paused', a play control pointing at the same
      // station — which is exactly the UI this lane wants. Nothing to add.
      //
      // When the element still reports playing, `died` is a HEURISTIC: position
      // advanced less than half the hidden time. Tearing down audio on that
      // reading is what the silent-stall watchdog already did once, on a stream
      // that was fine, because nobody had told it the clock stops when the
      // screen does (see `shouldRecoverFromSilentStall`). That watchdog now
      // judges from position movement and is the right owner of a genuinely
      // stalled stream. Doing it a second time from here would re-create the
      // same bug with a new name.
      //
      // So the recovery is offered, never imposed: the token above lets the
      // listener's own next tap reconnect.
    };

    const handleVisibility = () => {
      if (document.visibilityState === 'hidden' && !audio.paused) {
        // Remember where the stream was, so the return can tell whether it kept
        // going. Position and not wall clock, for the reason above.
        backgroundedRef.current = {
          position: audio.currentTime || 0,
          at: Date.now(),
          session: playbackSessionRef.current,
          wasPlaying: true
        };
        reportPlaybackEvent('audio_background_resume_attempt', {
          dedupeKey: `audio_background_resume_attempt:${playbackSessionRef.current}`,
          dedupeMs: 5_000,
          meta: {
            visibility: 'hidden'
          }
        });
        audio.play().catch(() => {});
      } else {
        if (document.visibilityState === 'visible') reportBackgroundOutcome();
        reportPlaybackEvent('audio_visibility_change', {
          dedupeKey: `audio_visibility_change:${playbackSessionRef.current}:${document.visibilityState}`,
          dedupeMs: 5_000,
          meta: {
            visibility: document.visibilityState
          }
        });
      }
      pushEvent(`visibility: ${document.visibilityState}`);
    };

    document.addEventListener('visibilitychange', handleVisibility);
    document.addEventListener('pointerdown', resumeAudioContext, { passive: true });
    document.addEventListener('keydown', resumeAudioContext);

    return () => {
      unregisterPlaybackControl();
      beginPlaybackSession();
      window.clearInterval(stallWatchdog);
      pauseForSourceChange(audio);
      pwaPlaybackSessionRef.current?.release();
      if ('srcObject' in audio) {
        try {
          (audio as HTMLAudioElement & { srcObject?: MediaStream | null }).srcObject = null;
        } catch {
          // ignore
        }
      }
      audio.src = '';
      audio.removeEventListener('play', handlePlay);
      audio.removeEventListener('playing', handlePlaying);
      audio.removeEventListener('pause', handlePause);
      audio.removeEventListener('timeupdate', handleTimeUpdate);
      audio.removeEventListener('waiting', handleWaiting);
      audio.removeEventListener('stalled', handleWaiting);
      audio.removeEventListener('error', handleError);
      audio.removeEventListener('emptied', handleEmptied);
      audio.removeEventListener('ended', handleEnded);
      document.removeEventListener('visibilitychange', handleVisibility);
      document.removeEventListener('pointerdown', resumeAudioContext);
      document.removeEventListener('keydown', resumeAudioContext);
      cleanupHls();
      mediaSourceRef.current?.disconnect();
      mediaSourceRef.current = null;
      preampGainRef.current?.disconnect();
      preampGainRef.current = null;
      eqFiltersRef.current.forEach((filter) => filter.disconnect());
      eqFiltersRef.current = [];
      stereoPannerRef.current?.disconnect();
      stereoPannerRef.current = null;
      analyserRef.current?.disconnect();
      analyserRef.current = null;
      if (visualizerFrameRef.current !== null) {
        window.cancelAnimationFrame(visualizerFrameRef.current);
        visualizerFrameRef.current = null;
      }
      if (audioContextRef.current) {
        if (audioContextStateListenerRef.current) {
          audioContextRef.current.removeEventListener('statechange', audioContextStateListenerRef.current);
          audioContextStateListenerRef.current = null;
        }
        void audioContextRef.current.close().catch(() => {});
        audioContextRef.current = null;
      }
      setVisualizer({ active: false, available: false });
      if (audio instanceof HTMLAudioElement) {
        audio.remove();
      }
    };
  }, []);

  useEffect(() => {
    if (audioRef.current) {
      audioRef.current.volume = volume;
    }
  }, [volume]);

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;
    audio.dataset.raBalance = String(Math.round(balance));
  }, [balance]);

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;
    audio.dataset.raEqEnabled = eqEnabled ? 'true' : 'false';
    audio.dataset.raEqPreamp = String(Math.round(eqPreamp));
    audio.dataset.raEqBands = eqBands.map((value) => Math.round(value)).join(',');
    audio.dataset.raEqFrequencies = EQ_BANDS.join(',');
  }, [eqBands, eqEnabled, eqPreamp]);

  useEffect(() => {
    if (shouldUseLeanPlaybackMode()) {
      return;
    }
    if (!audioContextRef.current && !shouldForceAudioGraph()) {
      return;
    }
    ensureAudioGraph();
    applyEqToGraph();
  }, [eqBands, eqEnabled, eqPreamp]);

  useEffect(() => {
    if (shouldUseLeanPlaybackMode()) {
      return;
    }
    if (!audioContextRef.current && !shouldForceAudioGraph()) {
      return;
    }
    ensureAudioGraph();
    applyBalanceToGraph();
  }, [balance]);

  // Ref-based visualizer pump. Buffers are allocated once and filled in
  // place each frame, then pushed to subscribers directly — no React
  // state per frame, so PlaybackRuntime no longer re-renders ~30x/s. The
  // loop is demand-gated: it runs only while a subscriber is attached and
  // playback is live. With no subscriber (the current default — the
  // milkdrop overlay is dormant) it never starts. (T2.1)
  useEffect(() => {
    const spectrum = new Float32Array(VISUALIZER_BARS);
    const waveform = new Float32Array(VISUALIZER_WAVEFORM_SAMPLES);
    const frame: VisualizerFrame = { spectrum, waveform };
    // Reused in place across frames; reallocated only if the analyser
    // resolution changes (it doesn't — fftSize is fixed at graph build).
    let frequencyBytes = new Uint8Array(0);
    let waveformBytes = new Uint8Array(0);
    let lastFrameAt = 0;

    const draw = (now: number) => {
      const analyser = analyserRef.current;
      if (!analyser || !isPlayingRef.current || visualizerSubscribersRef.current.size === 0) {
        visualizerFrameRef.current = null;
        return;
      }
      if (now - lastFrameAt >= 32) {
        lastFrameAt = now;
        if (frequencyBytes.length !== analyser.frequencyBinCount) {
          frequencyBytes = new Uint8Array(analyser.frequencyBinCount);
        }
        if (waveformBytes.length !== analyser.fftSize) {
          waveformBytes = new Uint8Array(analyser.fftSize);
        }
        analyser.getByteFrequencyData(frequencyBytes);
        analyser.getByteTimeDomainData(waveformBytes);

        for (let index = 0; index < VISUALIZER_BARS; index += 1) {
          const start = Math.floor((index * frequencyBytes.length) / VISUALIZER_BARS);
          const end = Math.max(
            start + 1,
            Math.floor(((index + 1) * frequencyBytes.length) / VISUALIZER_BARS)
          );
          let peak = 0;
          for (let cursor = start; cursor < end; cursor += 1) {
            peak = Math.max(peak, frequencyBytes[cursor] ?? 0);
          }
          const normalizedPeak = peak / 255;
          const emphasized = Math.pow(normalizedPeak, 0.62);
          const lowBandBoost = 1 + Math.max(0, 0.28 - index * 0.012);
          spectrum[index] = Math.min(1, emphasized * lowBandBoost);
        }
        for (let index = 0; index < VISUALIZER_WAVEFORM_SAMPLES; index += 1) {
          const sourceIndex = Math.floor(
            (index * waveformBytes.length) / VISUALIZER_WAVEFORM_SAMPLES
          );
          waveform[index] = ((waveformBytes[sourceIndex] ?? 128) - 128) / 128;
        }
        visualizerSubscribersRef.current.forEach((callback) => callback(frame));
      }
      visualizerFrameRef.current = window.requestAnimationFrame(draw);
    };

    const start = () => {
      if (visualizerFrameRef.current !== null) return;
      if (
        !analyserRef.current ||
        !isPlayingRef.current ||
        visualizerSubscribersRef.current.size === 0
      ) {
        return;
      }
      lastFrameAt = 0;
      visualizerFrameRef.current = window.requestAnimationFrame(draw);
    };
    const stop = () => {
      if (visualizerFrameRef.current !== null) {
        window.cancelAnimationFrame(visualizerFrameRef.current);
        visualizerFrameRef.current = null;
      }
    };

    visualizerControllerRef.current = { start, stop };
    return () => stop();
  }, []);

  // active/available is low-frequency state (play/pause, graph ready), not
  // per-frame. This effect also (re)starts or stops the pump.
  useEffect(() => {
    const available = Boolean(analyserRef.current);
    const active = available && isPlaying;
    setVisualizer({ active, available });
    if (active) {
      visualizerControllerRef.current.start();
    } else {
      visualizerControllerRef.current.stop();
    }
  }, [isPlaying]);

  const subscribeVisualizer = useCallback((callback: VisualizerSubscriber) => {
    visualizerSubscribersRef.current.add(callback);
    visualizerControllerRef.current.start();
    return () => {
      visualizerSubscribersRef.current.delete(callback);
      if (visualizerSubscribersRef.current.size === 0) {
        visualizerControllerRef.current.stop();
      }
    };
  }, []);

  const startStation = async (station: StationLite): Promise<PlayStationResult> => {
    // ⚠ Deliberately NOT clearing a foreign token here — because it would be
    // dead code, not because a second guard would be wrong.
    //
    // A clear did live here, and while it did, deleting the identity check in
    // `toggle` left all eight wiring tests green: two guards, and the tests
    // could only see one. The lesson is about the TESTS (the truth table now
    // lives in `canSpendRecoveryToken`, where neither can hide the other), not
    // an argument against defence in depth.
    //
    // Nothing needs clearing, because `beginPlaybackSession()` below is what
    // makes an older debt inert — every reader goes through
    // `canSpendRecoveryToken`, and a debt naming an earlier session can neither
    // be spent nor suppress anything. That is also why a new start of station B
    // is not frozen by an unresolved debt on A.
    const audio = audioRef.current;
    if (!audio) {
      return {
        ok: false,
        error: 'Audio engine unavailable'
      };
    }
    const playbackSession = beginPlaybackSession();
    explicitlyPausedRef.current = false;

    clearReconnect();
    cleanupHls();
    clearWaitingTimeout();
    activeUrlRef.current = null;
    activeCandidateRef.current = null;
    lastErrorRef.current = null;
    candidateFailuresRef.current = [];
    requestedStationRef.current = null;
    setErrorMessage(null);
    setPlaybackFailure(null);

    pauseForSourceChange(audio);
    if ('srcObject' in audio) {
      try {
        (audio as HTMLAudioElement & { srcObject?: MediaStream | null }).srcObject = null;
      } catch {
        // ignore
      }
    }
    audio.removeAttribute('src');
    audio.currentTime = 0;
    setCurrentTime(0);
    audio.load();
    queuedInternalPausesRef.current = 0;

    let resolvedStation = station;
    const sourceUrls: string[] = [];
    buildStationStreamTargets(station).forEach((url) => pushUnique(sourceUrls, url));
    const apiBase = normalizeBase(getApiBase());
    apiBaseRef.current = apiBase;
    // T_share_fix: an http:// stream on a secure page can only play via the
    // proxy, which buildCandidates now always includes when apiBase is set. So
    // the 2.2s availability check can't change the outcome for this case —
    // skip the await so a shared deep-link plays instantly instead of stalling
    // on a cold-mount race against /health (the prod symptom: launch → 2.2s →
    // [or never]). https streams still run the check (proxy-vs-direct pref).
    const isSecureContext = typeof window !== 'undefined' && window.location.protocol === 'https:';
    const httpProxyMandatory =
      Boolean(apiBase) &&
      isSecureContext &&
      sourceUrls.length > 0 &&
      sourceUrls.every((url) => url.startsWith('http://'));
    const shouldCheckApi =
      Boolean(apiBase) && !httpProxyMandatory && needsApiAssist(station, sourceUrls);

    requestedStationRef.current = resolvedStation;
    setCurrent(null);
    // Enter pending/buffering immediately so the UI responds in <16ms even if /health is cold.
    setPending(resolvedStation);
    setStatus('buffering');
    setIsPlaying(false);

    const apiAvailable = shouldCheckApi
      ? await checkApiAvailability(apiBase, { timeoutMs: 2_200 })
      : false;
    if (!isSessionCurrent(playbackSession)) {
      return { ok: false, error: PLAYBACK_SUPERSEDED };
    }
    if (shouldCheckApi && apiBase && !apiAvailable) {
      pushEvent('api: unavailable');
      markApiUnavailable(apiBase);
      reportPlaybackEvent('audio_api_unavailable', {
        dedupeKey: `audio_api_unavailable:${apiBase}`,
        dedupeMs: 30_000,
        meta: {
          apiBase
        }
      });
    }
    const plans = sourceUrls.map((sourceUrl) =>
      buildCandidates({
        url: sourceUrl,
        apiBase,
        apiAvailable: shouldCheckApi ? apiAvailable : false
      })
    );
    const mergedCandidates: PlaybackCandidate[] = [];
    plans.forEach((plan) => {
      plan.candidates.forEach((candidate) => {
        if (!mergedCandidates.some((item) => item.url === candidate.url)) {
          mergedCandidates.push(candidate);
        }
      });
    });
    const candidatePlan: CandidatePlan = {
      candidates: mergedCandidates,
      blockedMixedContent:
        mergedCandidates.length === 0 && plans.some((plan) => plan.blockedMixedContent),
      apiUnavailable: mergedCandidates.length === 0 && plans.some((plan) => plan.apiUnavailable)
    };
    candidatePlanRef.current = candidatePlan;
    candidatesRef.current = candidatePlan.candidates;
    candidateIndexRef.current = 0;
    syncAudioDiagnosticsData();
    if (!candidatesRef.current.length) {
      if (!isSessionCurrent(playbackSession)) {
        return { ok: false, error: PLAYBACK_SUPERSEDED };
      }
      requestedStationRef.current = null;
      const failure = toPlaybackFailure('no playable candidate', {
        blockedMixedContent: candidatePlan.blockedMixedContent,
        apiUnavailable: candidatePlan.apiUnavailable
      });
      setStatus('error');
      setPlaybackFailure(failure);
      setErrorMessage(failure.message);
      reportPlaybackEvent('audio_no_playable_candidate', {
        detail: failure.message,
        dedupeKey: `audio_no_playable_candidate:${playbackSession}:${candidatePlan.blockedMixedContent ? 'mixed' : 'direct'}:${candidatePlan.apiUnavailable ? 'api' : 'online'}`,
        dedupeMs: 10_000,
        meta: {
          blockedMixedContent: candidatePlan.blockedMixedContent,
          apiUnavailable: candidatePlan.apiUnavailable,
          sourceCount: sourceUrls.length
        }
      });
      return { ok: false, error: failure.message };
    }

    const result = await playCandidateAtIndex(0, playbackSession, 'station-start');
    if (result.held && isSessionCurrent(playbackSession) && explicitlyPausedRef.current) {
      setStatus('paused');
      setIsPlaying(false);
    }
    if (result.superseded || result.held || result.error === PLAYBACK_SUPERSEDED) {
      return { ok: false, error: PLAYBACK_SUPERSEDED };
    }
    if (!result.ok) {
      requestedStationRef.current = null;
      const failure = toPlaybackFailure(result.error || lastErrorRef.current || 'no playable candidate', {
        blockedMixedContent: candidatePlan.blockedMixedContent,
        apiUnavailable: candidatePlan.apiUnavailable
      });
      setStatus('error');
      setPlaybackFailure(failure);
      setErrorMessage(failure.message);
      return { ok: false, error: failure.message, station: resolvedStation };
    }

    return {
      ok: true,
      station: resolvedStation,
      activeCandidate: result.activeCandidate ?? activeCandidateRef.current,
      startupMs: result.startupMs ?? null
    };
  };

  const playStation = async (station: StationLite): Promise<PlayStationResult> => {
    if (!audioRef.current) return { ok: false, error: 'Audio engine unavailable' };
    pwaPlaybackSessionRef.current?.acquire();
    const start = ++stationStartRef.current;
    stationStartingRef.current = true;
    try {
      return await startStation(station);
    } finally {
      if (stationStartRef.current === start) stationStartingRef.current = false;
    }
  };

  const resume = async () => {
    const audio = audioRef.current;
    // `current ?? pending`: after a total failure the station survives as
    // `pending`, and this control is the listener's way back to it.
    const target = requestedStationRef.current ?? currentRef.current ?? pending;
    if (!audio || !target) return false;
    // OS play is an idempotent command, including duplicate headphone events
    // while the live stream is connecting. Never turn it into a pause.
    if (stationStartingRef.current || playPendingRef.current) return true;
    pwaPlaybackSessionRef.current?.acquire();
    const progress = lastProgressRef.current;
    const positionMoved = Math.abs(audio.currentTime - progress.time) > 0.05;
    if (positionMoved) lastProgressRef.current = { time: audio.currentTime, at: Date.now() };
    const frozenForMs = Date.now() - Math.max(progress.at, candidateStartedAtRef.current);
    let pendingResume = unresolvedRecoveryDebt();
    // A hidden Play can arrive before visibility has recorded a recovery debt.
    // Preserve the explicit frozen-stream repair for an already-playing source
    // whose position has been flat for a full watchdog window, regardless of
    // page visibility. This age is deliberately ignored for paused media.
    if (!pendingResume && currentRef.current && candidateHasPlayedRef.current && !audio.paused &&
        !audio.ended && !audio.error && statusRef.current !== 'error' && !positionMoved &&
        frozenForMs >= STALL_WATCHDOG_THRESHOLD_MS) {
      backgroundResumeEligibleRef.current = {
        stationId: target.stationuuid,
        session: playbackSessionRef.current,
        cycleId: ++backgroundCycleRef.current
      };
      pendingResume = unresolvedRecoveryDebt();
    }
    // An accepted play() is not proof of sound. Once the same position has
    // stayed frozen past the normal stall threshold, an explicit OS Play may
    // spend this debt without requiring a preceding Pause. A fresh attempt or
    // measured native progress still makes repeated Play idempotent.
    const frozenRecovery = Boolean(pendingResume) && !positionMoved &&
      frozenForMs >= STALL_WATCHDOG_THRESHOLD_MS;
    if (pendingResume && !canSpendRecoveryToken(pendingResume, target.stationuuid, playbackSessionRef.current)) {
      backgroundResumeEligibleRef.current = null;
      pendingResume = null;
    } else if (pendingResume) {
      recoveryAuthorizedForRef.current = pendingResume;
    }
    if (currentRef.current && statusRef.current !== 'error' && !audio.paused &&
        !audio.ended && !audio.error && !explicitlyPausedRef.current &&
        !frozenRecovery && !audioContextNeedsResume()) return true;
    explicitlyPausedRef.current = false;

    // The pause can also precede hiding the page. An explicit background Play
    // must reopen a paused live source even if no hidden pause event arrived.
    if (audio.paused && currentRef.current && document.visibilityState === 'hidden' && !unresolvedRecoveryDebt()) {
      backgroundResumeEligibleRef.current = {
        stationId: target.stationuuid,
        session: playbackSessionRef.current,
        cycleId: ++backgroundCycleRef.current
      };
      pendingResume = unresolvedRecoveryDebt();
      if (pendingResume) recoveryAuthorizedForRef.current = pendingResume;
    }

    // Nothing is on air and nothing is attached — this is a retry of a station
    // that failed outright. Go through the public start path so the attempt is
    // a clean one with its own session, rather than poking a dead element.
    if (!currentRef.current && pending) {
      // No authorisation to grant: `playStation` mints a new session, so no
      // debt from the failed attempt can name it and nothing is suppressed.
      const retried = await playStation(pending);
      return retried.ok;
    }

    const attemptSession = playbackSessionRef.current;
    let directResumeSession: number | null = null;
    let directResumeFailureReason: Extract<TransportAttachReason, 'native-failure' | 'native-timeout'> = 'native-failure';
    try {
      // A recovery debt records uncertainty, not proof that this media source
      // is dead. Keep a healthy buffered source attached for the listener's
      // first Play; reconnect only when the source is absent/bad, or when the
      // post-attempt progress window proves that it stayed frozen.
      if (pendingResume && frozenRecovery && !audio.paused) {
        const resumed = await playCandidateAtIndex(
          candidateIndexRef.current,
          playbackSessionRef.current,
          'explicit-frozen'
        );
        return resumed.ok;
      }
      const hasBufferedCurrent = currentRef.current ? hasBufferedCurrentPosition(audio) : false;
      if (currentRef.current && !hasBufferedCurrent) {
        // Both dimensions live in `canSpendRecoveryToken`, tested as a truth
        // table because the browser cannot tell them apart (see its comment).
        if (
          !canSpendRecoveryToken(pendingResume, target.stationuuid, playbackSessionRef.current)
        ) {
          backgroundResumeEligibleRef.current = null;
        } else {
          // The listener has asked. That AUTHORISES the attempt — including
          // walking this station's candidates — but it does not prove anything
          // yet, so the debt stays open.
          //
          // ⚠ The permission names THIS debt, cycle included. A second
          // background return raises a new debt with a new `cycleId`, which
          // this permission does not cover, so the next return has to be asked
          // for again rather than inheriting this tap.
          const resumed = await playCandidateAtIndex(
            candidateIndexRef.current,
            playbackSessionRef.current,
            'resume-unbuffered'
          );
          // ⚠ The debt is NOT closed here, and `resumed.ok` is exactly why it
          // must not be: `play()` resolving means the element accepted the
          // request, not that audio exists. Production showed the difference
          // twice in one night — `paused: false` with `currentTime` frozen at 0
          // and the dock reading «Буферизация». Only movement closes it, in
          // `handleTimeUpdate`, so a resolve-without-progress leaves the next
          // Play still able to reconnect instead of degrading to a bare
          // `.play()` on a source that never produced anything.
          return resumed.ok;
        }
      }
      if (!audio.src || audio.error || audio.ended) {
        const result = await playCandidateAtIndex(
          candidateIndexRef.current,
          playbackSessionRef.current,
          'resume-unbuffered'
        );
        return result.ok;
      }
      const resumeSession = playbackSessionRef.current;
      directResumeSession = resumeSession;
      playPendingRef.current = true;
      if (!shouldUseLeanPlaybackMode() || shouldForceAudioGraph()) {
        ensureAudioGraph();
        applyEqToGraph();
        applyBalanceToGraph();
        await resumeAudioContext();
      }
      // A Pause or station change can arrive while the graph is resuming.
      if (!isSessionCurrent(resumeSession) || automaticPlaybackSuppressed()) return false;
      explicitResumeObservationRef.current = {
        stationId: target.stationuuid,
        session: resumeSession,
        candidateUrl: activeUrlRef.current || audio.src,
        startedAt: Date.now(),
        position: audio.currentTime || 0
      };
      lastProgressRef.current = { time: audio.currentTime || 0, at: Date.now() };
      setStatus('buffering');
      const positionAtAttempt = audio.currentTime || 0;
      await new Promise<void>((resolve, reject) => {
        let settled = false;
        const finish = (
          error?: Error,
          actionReason: NonNullable<PlaybackDiagnosticControl['actionReason']> = 'resolved'
        ) => {
          if (settled) return;
          settled = true;
          window.clearTimeout(timer);
          audio.removeEventListener('error', onError);
          if (cancelPendingPlayRef.current === cancel) cancelPendingPlayRef.current = null;
          if (actionReason === 'superseded' || resumeSession !== playbackSessionRef.current) {
            recordPlaybackDiagnostic('transport_play_settled', undefined, undefined, {
              actionReason: 'superseded',
              sessionSeq: Math.min(1_000_000_000, resumeSession)
            });
          } else {
            recordAudioDiagnostic('transport_play_settled', audio, audioContextRef.current, { actionReason });
          }
          if (error) reject(error); else resolve();
        };
        const cancel = (error: Error) => finish(error, 'superseded');
        const onError = () => finish(new Error(formatMediaError(audio) || 'Playback failed'), 'media-error');
        const timer = window.setTimeout(() => {
          // A delayed native promise can outlive background JS scheduling. At
          // its deadline, measured position movement is stronger evidence than
          // the promise callback; otherwise the same-station recovery below
          // first takes ownership and only then replaces this source.
          if (!audio.paused && Math.abs((audio.currentTime || 0) - positionAtAttempt) > 0.05) {
            lastProgressRef.current = { time: audio.currentTime || 0, at: Date.now() };
            backgroundResumeEligibleRef.current = null;
            recoveryAuthorizedForRef.current = null;
            explicitResumeObservationRef.current = null;
            setStatus('playing');
            setIsPlaying(true);
            finish(undefined, 'deadline-progress');
          }
          else {
            directResumeFailureReason = 'native-timeout';
            finish(new Error('Playback startup timed out'), 'timeout');
          }
        }, PLAY_REQUEST_TIMEOUT_MS);
        cancelPendingPlayRef.current = cancel;
        audio.addEventListener('error', onError);
        const resumeReason = hasBufferedCurrent ? 'buffered' : 'existing-unbuffered';
        recordAudioDiagnostic('transport_resume_native', audio, audioContextRef.current, {
          actionReason: resumeReason
        });
        try {
          audio.play().then(
            () => finish(undefined, 'resolved'),
            (error: Error) => finish(error, nativePlayRejectionReason(error))
          );
        } catch (error) {
          finish(error instanceof Error ? error : new Error('Playback failed'), nativePlayRejectionReason(error));
        }
      });
      return true;
    } catch (error) {
      if (!isSessionCurrent(attemptSession)) return false;
      const nativeAbort = error instanceof DOMException &&
        (error.name === 'AbortError' || error.name === 'NotAllowedError');
      const explicitNativeFailure = directResumeSession !== null && !nativeAbort;
      if (explicitNativeFailure) {
        if (automaticPlaybackSuppressed()) return false;
        explicitResumeObservationRef.current = null;
        pauseForSourceChange(audio);
        const recovered = await playCandidateAtIndex(
          candidateIndexRef.current,
          attemptSession,
          directResumeFailureReason
        );
        if (!isSessionCurrent(attemptSession) || recovered.superseded || recovered.held || automaticPlaybackSuppressed()) {
          return false;
        }
        if (recovered.ok) return true;
      }
      if (!isSessionCurrent(attemptSession) || automaticPlaybackSuppressed()) return false;
      pushEvent(`audio: resume failed (${error instanceof Error ? error.message : 'unknown'})`);
      setStatus('error');
      setIsPlaying(false);
      setErrorMessage('no playable candidate');
      return false;
    } finally {
      if (directResumeSession !== null && isSessionCurrent(directResumeSession)) {
        playPendingRef.current = false;
      }
    }
  };

  // Pause without tearing down the stream — keeps the current station loaded so a
  // tap on play resumes it. Used by the sleep timer and the headphone-unplug guard
  // (an explicit, intent-revealing pause vs. the toggle()/stop() paths).
  const pause = () => {
    const audio = audioRef.current;
    if (!audio) return;
    explicitlyPausedRef.current = true;
    explicitResumeObservationRef.current = null;
    // A user command may cancel startup; automatic recovery may not. Rejecting
    // that play must stop its queue walk, never be counted as a dead station.
    if (playPendingRef.current) beginPlaybackSession();
    clearReconnect();
    clearWaitingTimeout();
    // ⚠ This path revokes too, and it was the hole. `toggle()`'s pause branch
    // cleared the old boolean; this one — the sleep timer and the
    // headphone-unplug guard — did not, so «a deliberate pause withdraws the
    // permission» was simply untrue for two of the three ways to pause. The
    // consequence was not theoretical: with the permission still standing, a
    // native `error` or `ended` after the pause went through
    // `tryNextCandidate`, which was authorised, and the radio started itself
    // again — after a sleep timer, or into the phone's speaker after the
    // headphones came out.
    //
    // The debt is untouched: a deliberate pause does not prove that the source
    // is alive. The next Play checks its buffered position before choosing the
    // native source or the same-station reconnect path.
    recoveryAuthorizedForRef.current = null;
    audio.pause();
  };

  const toggle = async () => {
    const audio = audioRef.current;
    if (!audio) return false;
    if (!currentRef.current && pending && !playPendingRef.current) return resume();
    if (playPendingRef.current || (!explicitlyPausedRef.current &&
        (isPlayingRef.current || audio.getAttribute('data-ra-state') === 'playing' || !audio.paused))) {
      pause();
      return true;
    }
    return resume();
  };

  const stop = () => {
    const audio = audioRef.current;
    if (!audio) return;
    beginPlaybackSession();
    // Redundant against the session bump above, and kept anyway: a revocation
    // that depends on a side effect of an unrelated line is one refactor away
    // from being gone.
    recoveryAuthorizedForRef.current = null;
    pauseForSourceChange(audio);
    pwaPlaybackSessionRef.current?.release();
    if ('srcObject' in audio) {
      try {
        (audio as HTMLAudioElement & { srcObject?: MediaStream | null }).srcObject = null;
      } catch {
        // ignore
      }
    }
    audio.removeAttribute('src');
    audio.currentTime = 0;
    setCurrentTime(0);
    cleanupHls();
    clearReconnect();
    clearWaitingTimeout();
    activeUrlRef.current = null;
    activeCandidateRef.current = null;
    syncAudioDiagnosticsData();
    lastErrorRef.current = null;
    requestedStationRef.current = null;
    setCurrent(null);
    setPending(null);
    setIsPlaying(false);
    setStatus('idle');
    setErrorMessage(null);
    setPlaybackFailure(null);
  };

  return {
    current,
    pending,
    status,
    isPlaying,
    failure: playbackFailure,
    volume,
    balance,
    currentTime,
    eq: {
      enabled: eqEnabled,
      preamp: eqPreamp,
      bands: eqBands
    } as PlayerEqState,
    visualizer,
    subscribeVisualizer,
    errorMessage,
    transport: {
      activeCandidate: activeCandidateRef.current,
      recentFailures: candidateFailuresRef.current
    } as {
      activeCandidate: PlaybackCandidate | null;
      recentFailures: PlaybackFailure[];
    },
    getRequestedStation,
    setVolume,
    setBalance: (value: number) => setBalance(clampBalance(value)),
    setEqBand,
    setEqEnabled,
    setEqPreamp: (value: number) => setEqPreamp(clampPercent(value)),
    resetEq,
    playStation,
    resume,
    toggle,
    pause,
    stop
  };
};
