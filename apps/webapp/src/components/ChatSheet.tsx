import {
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type ChangeEvent,
  type FormEvent,
  type KeyboardEvent
} from 'react';
import { createPortal } from 'react-dom';
import { useDialog } from '../lib/useDialog';
import { getProxiedAssetUrl } from '../lib/assetUrl';
import { StationArtwork } from './StationArtwork';
import type { StationLite } from '../types';
import { localizedCountry } from '../lib/countryName';
import { formatLocalizedStationTags } from '../lib/musicShowcaseFilter';
import { normalizeStationName } from '../lib/stationUtils';
import { liraOpeningLine, liraOpeningPieces, liraOpeningStations } from '../lib/liraOpening';
import { detectLiraInsight } from '../lib/liraInsights';
import { readLiraQuietMode, saveLiraQuietMode } from '../lib/liraQuietMode';
import {
  captureChatSessionGuard,
  latestSuggestedStationIds,
  postChatMessage,
  type ChatHistoryTurn,
  type ChatActionReceipt,
  type ChatServiceLink,
  type ChatSource,
  type ChatStationRef,
  type ChatUserTaste
} from '../lib/aiChat';
import { executeAgentActions } from '../lib/agentActions';
import { useLocale } from '../state/LocaleContext';
import { useSession } from '../state/SessionContext';
import { useCatalog } from '../state/CatalogContext';
import { useLibrary, usePlayback, useShell } from '../state/RadioContext';
import { CALM_PREVIEW } from '../lib/calmPreview';
import { triggerHaptic, triggerSelectionHaptic } from '../lib/telegram';
import { withFavoriteTasteBoosts, type TasteProfileV2 } from '../lib/tasteProfile';
import { LiraMark } from './LiraMark';
import { CalmLiraFace } from './CalmLiraFace';
import './ChatSheet.css';

type ChatMessage = {
  id: number;
  role: 'user' | 'assistant';
  text: string;
  /** A local transport failure, NOT something Лира said. Never sent back as
      history (the model was literally being told it had apologised for a network
      error) and never persisted; carries the draft so the user can retry. */
  errorFor?: string;
  stations?: ChatStationRef[];
  serviceLinks?: ChatServiceLink[];
  sources?: ChatSource[];
  actionReceipts?: ChatActionReceipt[];
  fallbackProvider?: 'deepseek';
};

type PendingProviderFallback = {
  token: string;
  request: { message: string; history: ChatHistoryTurn[]; options: Parameters<typeof postChatMessage>[2] };
  contextKey: string;
  sessionIsCurrent: () => boolean;
};

type ChatSheetProps = {
  open: boolean;
  onClose: () => void;
  // A question another screen asks on the listener's behalf (the calm Globe's
  // «Лира» on a source). Sent once per `id` as the user's own turn; the reply is
  // whatever the real assistant answers.
  // An optional source supplies suggestions without submitting a message.
  prompt?: { text: string; id: number; station?: StationLite } | null;
};

import { pickChatPrompts, type ChatPromptSpec } from '../lib/chatPrompts';

const HISTORY_LIMIT = 10;
const STORED_MESSAGE_LIMIT = 40;
const CHAT_STORAGE_KEY = 'radio:lira-thread:v1';
const TASTE_SCORE_LIMIT = 24;
const FAVORITE_ID_LIMIT = 60;
const RECENT_ID_LIMIT = 30;
const AVOID_ID_LIMIT = 80;
const LAST_RECOMMENDED_ID_LIMIT = 20;
const NEGATIVE_STATION_SCORE_THRESHOLD = -4;
const SERVICE_LINK_PREVIEW_COUNT = 3;

type ActionFeedbackSpec = {
  key: string;
  tone: 'success' | 'neutral' | 'danger';
};

const actionFeedbackForReceipt = (receipt: ChatActionReceipt): ActionFeedbackSpec | null => {
  if (receipt.status === 'failed') return { key: 'chat.actionFailed', tone: 'danger' };
  if (receipt.status === 'executed') {
    if (receipt.kind === 'play') return { key: 'chat.actionPlayed', tone: 'success' };
    if (receipt.kind === 'pause') return { key: 'chat.actionPaused', tone: 'success' };
    if (receipt.kind === 'enqueue') return { key: 'chat.actionQueued', tone: 'success' };
    if (receipt.kind === 'set-favorite') return { key: 'chat.actionFavoriteUpdated', tone: 'success' };
  }
  if (receipt.status === 'skipped' && receipt.detail === 'already_queued') {
    return { key: 'chat.actionAlreadyQueued', tone: 'neutral' };
  }
  if (receipt.status === 'skipped' && receipt.detail === 'buffering') {
    return { key: 'queue.editPending', tone: 'neutral' };
  }
  if (receipt.status === 'skipped' && receipt.detail === 'already_in_desired_state') {
    return { key: 'chat.actionAlreadyDone', tone: 'neutral' };
  }
  return null;
};

const ServiceLinkChip = ({ link, messageId }: { link: ChatServiceLink; messageId: number }) => (
  <a
    key={`${messageId}-${link.service}`}
    className="chat-service-chip"
    href={link.url}
    target="_blank"
    rel="noopener noreferrer"
  >
    {link.label}<span aria-hidden="true">↗</span>
  </a>
);

const isRecord = (value: unknown): value is Record<string, unknown> =>
  Boolean(value) && typeof value === 'object';

const readStoredMessages = (): ChatMessage[] => {
  if (typeof window === 'undefined') return [];
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(CHAT_STORAGE_KEY) || '[]');
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (item) =>
          isRecord(item) &&
          (item.role === 'user' || item.role === 'assistant') &&
          typeof item.text === 'string' &&
          item.text.trim()
      )
      .slice(-STORED_MESSAGE_LIMIT)
      .map((item, index) => ({
        id: typeof item.id === 'number' && Number.isFinite(item.id) ? item.id : Date.now() + index,
        role: item.role as ChatMessage['role'],
        text: String(item.text).slice(0, 12_000),
        stations: Array.isArray(item.stations) ? (item.stations as ChatStationRef[]) : undefined,
        serviceLinks: Array.isArray(item.serviceLinks)
          ? (item.serviceLinks as ChatServiceLink[])
          : undefined,
        sources: Array.isArray(item.sources) ? (item.sources as ChatSource[]) : undefined,
        fallbackProvider: item.fallbackProvider === 'deepseek' ? 'deepseek' : undefined,
        actionReceipts: Array.isArray(item.actionReceipts)
          ? (item.actionReceipts as ChatActionReceipt[])
          : undefined
      }));
  } catch {
    return [];
  }
};

const sourceHost = (url: string) => {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return '';
  }
};

const compactScoreMap = (scores: Record<string, number> | null | undefined) =>
  Object.fromEntries(
    Object.entries(scores || {})
      .filter(([key, value]) => key.trim() && Number.isFinite(value) && Math.abs(value) >= 0.05)
      .sort((left, right) => Math.abs(right[1]) - Math.abs(left[1]) || left[0].localeCompare(right[0]))
      .slice(0, TASTE_SCORE_LIMIT)
  );

const buildChatUserTaste = (
  tasteProfile: TasteProfileV2,
  favorites: ReturnType<typeof useLibrary>['favorites'],
  recent: ReturnType<typeof useLibrary>['recent'],
  messages: ChatMessage[],
  listeningPattern?: string
): ChatUserTaste | undefined => {
  const effectiveTaste = withFavoriteTasteBoosts(tasteProfile, favorites);
  const favoriteStationIds = favorites
    .map((station) => station.stationuuid)
    .filter(Boolean)
    .slice(0, FAVORITE_ID_LIMIT);
  const recentStationIds = recent
    .map((station) => station.stationuuid)
    .filter(Boolean)
    .slice(0, RECENT_ID_LIMIT);
  const hiddenStationIds = (effectiveTaste.hiddenStationIds || []).filter(Boolean).slice(0, AVOID_ID_LIMIT);
  const negativeStationIds = Object.entries(effectiveTaste.stationScores || {})
    .filter(([stationId, score]) => stationId && Number.isFinite(score) && score <= NEGATIVE_STATION_SCORE_THRESHOLD)
    .sort((left, right) => left[1] - right[1] || left[0].localeCompare(right[0]))
    .map(([stationId]) => stationId)
    .slice(0, AVOID_ID_LIMIT);
  const lastRecommendedStationIds = messages
    .slice()
    .reverse()
    .flatMap((message) => message.stations || [])
    .map((station) => station.stationuuid)
    .filter((stationId, index, all) => Boolean(stationId) && all.indexOf(stationId) === index)
    .slice(0, LAST_RECOMMENDED_ID_LIMIT);
  const lastSuggestedStationIds = latestSuggestedStationIds(messages);
  const stationScores = compactScoreMap(effectiveTaste.stationScores);
  const tagScores = compactScoreMap(effectiveTaste.tagScores);
  const countryScores = compactScoreMap(effectiveTaste.countryScores);
  const languageScores = compactScoreMap(effectiveTaste.languageScores);
  const normalizedPattern = listeningPattern?.trim() || undefined;
  if (
    !favoriteStationIds.length &&
    !recentStationIds.length &&
    !hiddenStationIds.length &&
    !negativeStationIds.length &&
    !lastRecommendedStationIds.length &&
    !normalizedPattern &&
    !Object.keys(stationScores).length &&
    !Object.keys(tagScores).length &&
    !Object.keys(countryScores).length &&
    !Object.keys(languageScores).length
  ) {
    return undefined;
  }
  return {
    favoriteStationIds,
    recentStationIds,
    hiddenStationIds,
    negativeStationIds,
    lastRecommendedStationIds,
    lastSuggestedStationIds,
    ...(normalizedPattern ? { listeningPattern: normalizedPattern } : {}),
    stationScores,
    tagScores,
    countryScores,
    languageScores
  };
};

export const ChatSheet = ({ open, onClose, prompt }: ChatSheetProps) => {
  const { t, locale } = useLocale();
  const { status: sessionStatus, profile: sessionProfile } = useSession();
  const { fetchStationById, summary } = useCatalog();
  const { player, queue, nowPlaying, playStation } = usePlayback();
  const { favorites, recent, knownStations, trackHistory, tasteProfile, toggleFavorite, isFavorite } = useLibrary();
  const { setGlobeFocusStationId, setActiveSection } = useShell();
  // «Показать на глобусе» from a recommended source: the calm Globe lands on
  // its dot when the catalogue has coordinates, on its country otherwise.
  const showOnGlobe = (stationuuid: string) => {
    onClose();
    setGlobeFocusStationId(stationuuid);
    setActiveSection('globe');
  };
  const rootRef = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const composerRef = useRef<HTMLTextAreaElement>(null);
  const idRef = useRef(Date.now());
  const titleId = useId();
  const inputId = useId();
  const [messages, setMessages] = useState<ChatMessage[]>(readStoredMessages);
  const [pendingFallback, setPendingFallback] = useState<PendingProviderFallback | null>(null);
  const chatRequestGeneration = useRef(0);
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  const [quietMode, setQuietMode] = useState<boolean>(readLiraQuietMode);
  const toggleQuietMode = (next?: boolean) => {
    const resolved = typeof next === 'boolean' ? next : !quietMode;
    triggerSelectionHaptic();
    setQuietMode(resolved);
    saveLiraQuietMode(resolved);
  };

  // Advance the rotation each time the welcome screen appears, NOT each render:
  // chips that reshuffle under a finger are worse than chips that repeat.
  const promptSeedRef = useRef(0);
  const welcomeVisible = open && messages.length === 0;
  const contextStation = prompt?.station ?? player.current ?? player.pending;
  const contextTrack = contextStation?.stationuuid === player.current?.stationuuid ? nowPlaying : undefined;
  const fallbackContextKey = JSON.stringify({
    promptId: prompt?.id ?? null,
    sourceStationId: contextStation?.stationuuid ?? null,
    isPlaying: player.isPlaying,
    queueStationIds: queue.items.map((station) => station.stationuuid).filter(Boolean),
    favoriteStationIds: favorites.map((station) => station.stationuuid).filter(Boolean).sort()
  });
  const fallbackContextKeyRef = useRef(fallbackContextKey);
  fallbackContextKeyRef.current = fallbackContextKey;
  const chatOpenRef = useRef(open);
  chatOpenRef.current = open;
  const requestIsCurrent = (generation: number, sessionIsCurrent: () => boolean, contextKey?: string) =>
    generation === chatRequestGeneration.current && chatOpenRef.current && sessionIsCurrent() &&
    (contextKey === undefined || contextKey === fallbackContextKeyRef.current);
  useEffect(() => {
    if (pendingFallback && (!open || pendingFallback.contextKey !== fallbackContextKey || !pendingFallback.sessionIsCurrent())) {
      setPendingFallback(null);
    }
  }, [open, fallbackContextKey, pendingFallback]);
  useEffect(() => {
    chatRequestGeneration.current += 1;
    setPendingFallback(null);
    setSending(false);
  }, [sessionStatus, sessionProfile?.id]);
  useEffect(() => {
    if (open) return;
    chatRequestGeneration.current += 1;
    setPendingFallback(null);
    setSending(false);
  }, [open]);
  useEffect(() => () => { chatRequestGeneration.current += 1; }, []);
  useEffect(() => {
    if (welcomeVisible) promptSeedRef.current += 1;
  }, [welcomeVisible]);
  const contextCountry = contextStation?.country ? localizedCountry(contextStation, locale) : undefined;
  const quickPrompts = useMemo(
    () =>
      pickChatPrompts({
        seed: promptSeedRef.current,
        hour: new Date().getHours(),
        station: contextStation?.name?.trim() || undefined,
        track: contextTrack?.trim() || undefined,
        country: contextCountry || undefined
      }),
    [welcomeVisible, contextStation?.stationuuid, contextStation?.name, contextTrack, contextCountry]
  );
  // Under the calm preview Лира is a SECTION, not a modal: the nav and the mini
  // player stay reachable, so nothing traps focus or inerts the shell.
  useDialog(rootRef, { isOpen: open && !CALM_PREVIEW, onClose });

  // Keep the selected source and offer music from the catalogue. The opening
  // names only genres supported by tags; a selection is not proof of playback.
  const onAirStation = contextStation ?? null;
  const catalogPool = useMemo(
    () => [...(summary?.catalogPool || []), ...(summary?.topVoted || [])],
    [summary]
  );
  const liraInsight = useMemo(() => {
    if (!CALM_PREVIEW) return null;
    return detectLiraInsight({
      trackHistory,
      knownStations,
      catalogPool,
      currentStation: onAirStation,
      locale
    });
  }, [trackHistory, knownStations, catalogPool, onAirStation, locale]);
  const openingCards = useMemo(() => {
    if (!CALM_PREVIEW) return [];
    return liraOpeningStations(onAirStation, catalogPool).map(station => ({
      station,
      note: station.stationuuid === onAirStation?.stationuuid
        ? t(player.isPlaying && station.stationuuid === player.current?.stationuuid ? 'journal.liraOnAir' : 'mapExplorer.selected')
        : ''
    }));
  }, [onAirStation, player.current?.stationuuid, player.isPlaying, catalogPool, t]);
  // One send control, placed inside the capsule under calm (the mock's
  // composer) and beside it in the classic window.
  const sendButton = (
    <button
      className="chat-send-btn"
      type="submit"
      disabled={!input.trim() || sending}
      aria-label={t('chat.send')}
    >
      <svg viewBox="0 0 24 24" aria-hidden="true">
        {CALM_PREVIEW
          ? <path d="M12 19V5m-6 6 6-6 6 6" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
          : <path d="M3 11 21 3l-8 18-2.5-7.5L3 11Zm7.8 1.1 2 5.85 4.48-10.08-10.1 4.49 3.62-.26Z" />}
      </svg>
    </button>
  );
  const openingLine = useMemo(
    () =>
      liraOpeningLine(
        liraOpeningPieces(openingCards.map((card) => card.station), (genre) => t(`genre.${genre}`)),
        {
          first: (name) => t('journal.liraOpenFirst', { name }),
          second: (name) => t('journal.liraOpenSecond', { name }),
          genre: (genre) => t('journal.liraOpenGenre', { genre }),
          askTwo: t('journal.liraOpenAsk'),
          askOne: t('journal.liraOpenAskOne'),
          empty: t('journal.liraOpening')
        }
      ),
    [openingCards, t]
  );

  // The field grows with the draft. Measure the controls rather than guessing
  // a bottom offset from the empty composer; include viewport/keyboard changes.
  useEffect(() => {
    if (!CALM_PREVIEW || !open) return undefined;
    const html = document.documentElement;
    html.dataset.calmChat = 'true';
    const card = rootRef.current?.querySelector<HTMLElement>('.chat-sheet-card');
    const controls = rootRef.current?.querySelector<HTMLElement>('.chat-prompts-row');
    const form = rootRef.current?.querySelector<HTMLElement>('.chat-sheet-input');
    const measure = () => {
      const edge = controls ?? form;
      if (edge) html.style.setProperty('--lira-toast-bottom', `${Math.max(8, window.innerHeight - edge.getBoundingClientRect().top + 8)}px`);
    };
    const observer = new ResizeObserver(measure);
    // The mini player adds padding to the form, not content height.
    for (const element of [card, controls, form]) if (element) observer.observe(element, { box: 'border-box' });
    window.addEventListener('resize', measure);
    window.visualViewport?.addEventListener('resize', measure);
    measure();
    return () => {
      observer.disconnect();
      window.removeEventListener('resize', measure);
      window.visualViewport?.removeEventListener('resize', measure);
      delete html.dataset.calmChat;
      html.style.removeProperty('--lira-toast-bottom');
    };
  }, [open, quietMode]);

  // Scroll so the newest turn STARTS at the top of the view, not so the thread
  // ends at the bottom. Pinning scrollTop to scrollHeight meant a long answer
  // (the API caps replies at 3500 chars ≈ 2.8 screens) opened on its LAST line —
  // measured at 390x844, the first line of a full-length reply sat 1506px above
  // the viewport, so every good answer had to be scrolled UP to be read.
  //
  // A short answer that fits below the question changes nothing (the clamp keeps
  // it at the bottom); only replies taller than the view are re-anchored.
  useEffect(() => {
    const list = listRef.current;
    if (!list) return;
    // The opening (no turns yet) reads from its first line — never scrolled.
    if (messages.length === 0) {
      list.scrollTop = 0;
      return;
    }
    const rows = list.querySelectorAll<HTMLElement>('.chat-row');
    const latest = rows[rows.length - 1];
    const target = latest
      ? Math.min(latest.offsetTop - list.offsetTop - 8, list.scrollHeight - list.clientHeight)
      : list.scrollHeight;
    list.scrollTop = Math.max(0, target);
  }, [messages, sending]);

  useEffect(() => {
    try {
      if (messages.length) {
        localStorage.setItem(
          CHAT_STORAGE_KEY,
          // A transport error is a local UI state, not part of the conversation:
          // persisting it meant reopening the chat to an apology Лира never made.
          JSON.stringify(messages.filter((message) => !message.errorFor).slice(-STORED_MESSAGE_LIMIT))
        );
      } else {
        localStorage.removeItem(CHAT_STORAGE_KEY);
      }
    } catch {
      // Private mode / a full storage quota must never make Lira unusable.
    }
  }, [messages]);

  const nextId = () => {
    idRef.current += 1;
    return idRef.current;
  };

  const playVerified = async (stationuuid: string) => {
    const station = await fetchStationById(stationuuid).catch(() => null);
    if (station && station.url_resolved) {
      playStation(station, { sourceId: 'assistant', sourceLabel: t('chat.sourceLabel') });
    }
  };

  const send = async (override?: string) => {
    const text = (override ?? input).trim();
    if (!text || sending) return;
    const requestGeneration = ++chatRequestGeneration.current;
    const requestContextKey = fallbackContextKey;
    const sessionIsCurrent = captureChatSessionGuard();
    setPendingFallback(null);
    const history: ChatHistoryTurn[] = messages
      .filter((message) => !message.errorFor)
      .slice(-HISTORY_LIMIT)
      .map((message) => ({ role: message.role, text: message.text }));
    const userTaste = buildChatUserTaste(tasteProfile, favorites, recent, messages, liraInsight?.apiSummary);
    const actionReceipts = messages.flatMap((message) => message.actionReceipts || []).slice(-6);
    const trustedTrack = contextTrack?.trim();
    const trustedStationName = contextStation?.name?.trim();
    // The NAME alone cannot answer "tell me about this station" — the catalogue
    // is keyed by uuid, and names repeat. Sending the id lets Lira look the
    // station up for real instead of describing a string.
    const trustedStationUuid = contextStation?.stationuuid?.trim();
    setMessages((prev) => [...prev, { id: nextId(), role: 'user', text }]);
    if (override === undefined) {
      setInput('');
      if (composerRef.current) composerRef.current.style.height = '';
    }
    setSending(true);
    try {
      const requestOptions = {
        userTaste,
        agentContext: {
          isPlaying: player.isPlaying,
          queueStationIds: queue.items.map((station) => station.stationuuid).filter(Boolean).slice(0, 80)
        },
        actionReceipts,
        nowPlaying: trustedTrack || trustedStationName || trustedStationUuid
          ? {
              ...(trustedTrack ? { track: trustedTrack.slice(0, 220) } : {}),
              ...(trustedStationName ? { stationName: trustedStationName.slice(0, 120) } : {}),
              ...(trustedStationUuid ? { stationUuid: trustedStationUuid } : {})
            }
          : undefined
      };
      const response = await postChatMessage(text, history, requestOptions);
      if (!requestIsCurrent(requestGeneration, sessionIsCurrent)) return;
      if (response.providerFallback) {
        if (requestContextKey !== fallbackContextKeyRef.current) return;
        setPendingFallback({
          token: response.providerFallback.token,
          request: { message: text, history: history.map((turn) => ({ ...turn })), options: requestOptions },
          contextKey: requestContextKey,
          sessionIsCurrent
        });
        return;
      }
      const assistantMessageId = nextId();
      setMessages((prev) => [
        ...prev,
        {
          id: assistantMessageId,
          role: 'assistant',
          text: response.reply,
          stations: response.stations,
          serviceLinks: response.serviceLinks,
          sources: response.sources,
          fallbackProvider: response.provider?.fallback ? 'deepseek' : undefined
        }
      ]);
      const receipts = await executeAgentActions(response.actions, {
        resolveStation: (stationuuid) => fetchStationById(stationuuid).catch(() => null),
        play: (station) => { if (requestIsCurrent(requestGeneration, sessionIsCurrent)) playStation(station, { sourceId: 'assistant', sourceLabel: t('chat.sourceLabel') }); },
        enqueue: (station) => requestIsCurrent(requestGeneration, sessionIsCurrent) && queue.enqueue(station),
        pause: () => { if (requestIsCurrent(requestGeneration, sessionIsCurrent)) player.pause(); },
        isFavorite,
        toggleFavorite: (station) => { if (requestIsCurrent(requestGeneration, sessionIsCurrent)) toggleFavorite(station); }
      });
      if (!requestIsCurrent(requestGeneration, sessionIsCurrent)) return;
      if (receipts.some((receipt) => receipt.status === 'executed')) triggerHaptic('light');
      if (receipts.length) {
        setMessages((prev) =>
          prev.map((message) =>
            message.id === assistantMessageId ? { ...message, actionReceipts: receipts } : message
          )
        );
      }
    } catch {
      if (requestIsCurrent(requestGeneration, sessionIsCurrent)) {
        setMessages((prev) => [
          ...prev,
          { id: nextId(), role: 'assistant', text: t('chat.error'), errorFor: text }
        ]);
      }
    } finally {
      if (requestGeneration === chatRequestGeneration.current) setSending(false);
    }
  };

  const continueWithDeepSeek = async () => {
    const offer = pendingFallback;
    if (!offer || sending) return;
    if (!open || offer.contextKey !== fallbackContextKeyRef.current || !offer.sessionIsCurrent()) {
      setPendingFallback(null);
      return;
    }
    const requestGeneration = ++chatRequestGeneration.current;
    const isCurrent = () => requestIsCurrent(requestGeneration, offer.sessionIsCurrent, offer.contextKey);
    setPendingFallback(null);
    setSending(true);
    try {
      const response = await postChatMessage(offer.request.message, offer.request.history, {
        ...offer.request.options,
        fallbackToken: offer.token
      });
      if (!isCurrent() || response.providerFallback) return;
      const assistantMessageId = nextId();
      setMessages((prev) => [...prev, {
        id: assistantMessageId,
        role: 'assistant',
        text: response.reply,
        stations: response.stations,
        serviceLinks: response.serviceLinks,
        sources: response.sources,
        fallbackProvider: response.provider?.fallback ? 'deepseek' : undefined
      }]);
      const receipts = await executeAgentActions(response.actions, {
        resolveStation: (stationuuid) => fetchStationById(stationuuid).catch(() => null),
        play: (station) => { if (isCurrent()) playStation(station, { sourceId: 'assistant', sourceLabel: t('chat.sourceLabel') }); },
        enqueue: (station) => isCurrent() && queue.enqueue(station),
        pause: () => { if (isCurrent()) player.pause(); },
        isFavorite,
        toggleFavorite: (station) => { if (isCurrent()) toggleFavorite(station); }
      });
      if (!isCurrent()) return;
      if (receipts.some((receipt) => receipt.status === 'executed')) triggerHaptic('light');
      if (receipts.length) {
        setMessages((prev) => prev.map((message) =>
          message.id === assistantMessageId ? { ...message, actionReceipts: receipts } : message
        ));
      }
    } catch {
      if (isCurrent()) setMessages((prev) => [...prev, {
        id: nextId(), role: 'assistant', text: t('chat.error'), errorFor: offer.request.message
      }]);
    } finally {
      if (requestGeneration === chatRequestGeneration.current) setSending(false);
    }
  };

  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    void send();
  };

  // One send per request id — StrictMode's double effect and re-renders while
  // the answer streams in must not repeat the question.
  const sendRef = useRef(send);
  sendRef.current = send;
  const handledPromptRef = useRef<number | null>(null);
  useEffect(() => {
    if (!open || !prompt || handledPromptRef.current === prompt.id) return;
    handledPromptRef.current = prompt.id;
    if (prompt.text) void sendRef.current(prompt.text);
  }, [open, prompt]);

  const onInputChange = (event: ChangeEvent<HTMLTextAreaElement>) => {
    setInput(event.target.value);
    event.target.style.height = 'auto';
    event.target.style.height = `${Math.min(event.target.scrollHeight, 120)}px`;
  };

  const onInputKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
      event.preventDefault();
      void send();
    }
  };

  const startFresh = () => {
    if (!window.confirm(t('chat.clearChatConfirm'))) return;
    triggerSelectionHaptic();
    chatRequestGeneration.current += 1;
    setPendingFallback(null);
    setSending(false);
    setMessages([]);
    setInput('');
    if (composerRef.current) composerRef.current.style.height = '';
  };

  if (!open || typeof document === 'undefined') return null;

  return (<>
    <LiraHelpPortal open={helpOpen} titleId={titleId} onClose={() => setHelpOpen(false)} />
    {createPortal(
    <div
      ref={rootRef}
      className="chat-sheet"
      role={CALM_PREVIEW ? 'region' : 'dialog'}
      aria-modal={CALM_PREVIEW ? undefined : 'true'}
      aria-labelledby={titleId}
      data-chat-sheet
      data-calm={CALM_PREVIEW ? 'true' : undefined}
      data-lira-quiet={CALM_PREVIEW && quietMode ? 'true' : undefined}
    >
      {CALM_PREVIEW ? null : (
        <button
          className="chat-sheet-scrim"
          type="button"
          onClick={onClose}
          aria-label={t('common.close')}
          tabIndex={-1}
          data-dialog-backdrop
        />
      )}
      <div className="chat-sheet-card">
        <div className="chat-liquid-field" aria-hidden="true">
          <span />
          <span />
          <span />
        </div>

        <header className="chat-sheet-head">
          <div className="chat-identity">
            {CALM_PREVIEW ? (
              <span className="chat-lira-face" aria-hidden="true"><CalmLiraFace /></span>
            ) : (
              <span className="chat-lira-orb chat-lira-orb--header" aria-hidden="true">
                <LiraMark />
                <i />
              </span>
            )}
            <div className="chat-identity-copy">
              <span className="chat-kicker">{t('chat.kicker')}</span>
              <h1 id={titleId}>{t('chat.title')}</h1>
              <span className="chat-online">
                <i aria-hidden="true" />
                {CALM_PREVIEW
                  ? quietMode
                    ? t('journal.liraQuietStatus')
                    : t('journal.liraGuide')
                  : messages.length
                    ? t('chat.threadSaved')
                    : t('chat.status')}
              </span>
            </div>
          </div>
          <div className="chat-head-actions">
            {CALM_PREVIEW ? (
              <button
                className="chat-quiet-btn"
                type="button"
                aria-pressed={quietMode}
                aria-label={t('journal.liraQuietToggleAria')}
                onClick={() => toggleQuietMode()}
                data-lira-quiet-toggle
              >
                <svg viewBox="0 0 24 24" aria-hidden="true">
                  {quietMode ? (
                    <path d="M12 3a7.5 7.5 0 0 0-7.5 7.5c0 4.9 3.6 9.3 8.8 10.2a9 9 0 0 0 6.2-3.4 7.5 7.5 0 0 1-7.5-14.3Z" />
                  ) : (
                    <path d="M12 4.5a6.5 6.5 0 0 0-6.5 6.5v3.5l-1.5 2h16l-1.5-2V11A6.5 6.5 0 0 0 12 4.5ZM9.8 19a2.2 2.2 0 0 0 4.4 0" />
                  )}
                </svg>
                <span>{quietMode ? t('journal.liraQuietActive') : t('journal.liraQuietToggle')}</span>
              </button>
            ) : null}
            {CALM_PREVIEW ? (
              <button className="chat-help-btn" type="button" onClick={() => setHelpOpen(true)} aria-label={t('journal.liraHelp')} data-lira-help>
                <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 12h.01M12 12h.01M20 12h.01" /></svg>
              </button>
            ) : null}
            {messages.length ? (
              <button className="chat-history-btn" type="button" onClick={startFresh}>
                <svg viewBox="0 0 24 24" aria-hidden="true">
                  <path d="M9 3h6l1 2h4v2H4V5h4l1-2Zm-2 6h10l-.72 12H7.72L7 9Zm2.08 2 .48 8h1.5l-.24-8H9.08Zm4.1 0-.24 8h1.5l.48-8h-1.74Z" />
                </svg>
                <span>{t('chat.newChat')}</span>
              </button>
            ) : null}
            {CALM_PREVIEW ? null : (
              <button
                className="chat-close-btn"
                type="button"
                onClick={onClose}
                aria-label={t('common.close')}
                data-dialog-initial-focus
              >
                <svg viewBox="0 0 24 24" aria-hidden="true">
                  <path d="M6.4 5 12 10.6 17.6 5 19 6.4 13.4 12 19 17.6 17.6 19 12 13.4 6.4 19 5 17.6 10.6 12 5 6.4Z" />
                </svg>
              </button>
            )}
          </div>
        </header>

        <div
          className={`chat-sheet-thread ${messages.length ? 'has-messages' : 'is-empty'}`}
          ref={listRef}
          role="log"
          aria-live="polite"
          aria-relevant="additions"
        >
          {messages.length === 0 && CALM_PREVIEW && quietMode ? (
            <section className="chat-welcome chat-welcome--calm chat-welcome--quiet" aria-labelledby={`${titleId}-quiet`} data-lira-quiet-panel>
              <div className="lira-opening">
                <h2 id={`${titleId}-quiet`}>{t('journal.liraQuietTitle')}</h2>
              </div>
              <p className="lira-quiet-copy">{t('journal.liraQuietCopy')}</p>
              <button
                type="button"
                className="lira-quiet-resume"
                onClick={() => toggleQuietMode(false)}
                data-lira-quiet-resume
              >
                {t('journal.liraQuietResume')}
              </button>
            </section>
          ) : messages.length === 0 && CALM_PREVIEW ? (
            <section className="chat-welcome chat-welcome--calm" aria-labelledby={`${titleId}-welcome`} data-chat-opening>
              <div className="lira-opening">
                <h2 id={`${titleId}-welcome`}>{t('journal.liraAsk')}</h2>
              </div>
              {liraInsight ? (
                <div className="lira-insight-card" data-lira-insight={liraInsight.kind}>
                  <span className="lira-insight-kicker">{t('journal.liraInsightKicker')}</span>
                  <p className="lira-insight-headline">{liraInsight.headline}</p>
                  <div className="lira-insight-actions">
                    <button
                      type="button"
                      className="lira-insight-action"
                      disabled={sending}
                      onClick={() => {
                        triggerHaptic('light');
                        void send(liraInsight.actionQuery);
                      }}
                      data-lira-insight-action
                    >
                      {liraInsight.actionLabel}
                    </button>
                    <button
                      type="button"
                      className="lira-insight-quiet"
                      onClick={() => toggleQuietMode(true)}
                      data-lira-insight-quiet
                    >
                      {t('journal.liraInsightQuietBtn')}
                    </button>
                  </div>
                </div>
              ) : null}
              {!openingCards.length ? <p>{openingLine}</p> : null}
              {openingCards.length ? (
                <div className="chat-station-list">
                  {openingCards.map((card) => (
                    <div key={card.station.stationuuid} className="chat-station-item" data-chat-opening-card={card.station.stationuuid}>
                      <button
                        className="chat-station-card"
                        type="button"
                        onClick={() => {
                          triggerHaptic('light');
                          if (player.current?.stationuuid === card.station.stationuuid) void player.toggle();
                          else void playVerified(card.station.stationuuid);
                        }}
                        aria-label={player.current?.stationuuid === card.station.stationuuid && player.isPlaying ? `${t('common.pause')}: ${card.station.name}` : t('chat.playStation', { name: card.station.name })}
                      >
                        <StationArtwork station={card.station} size="sm" className="chat-station-art" />
                        <span className="chat-station-copy">
                          {card.note ? <small className="chat-station-note">{card.note}</small> : null}
                          <strong>{normalizeStationName(card.station.name)}</strong>
                          <small>
                            {[
                              localizedCountry(card.station, locale),
                              formatLocalizedStationTags(card.station.tags, locale, 2, card.station.name).join(' · ')
                            ]
                              .filter(Boolean)
                              .join(' · ')}
                          </small>
                        </span>
                        <span className="chat-station-play" aria-hidden="true">
                          {player.current?.stationuuid === card.station.stationuuid && player.isPlaying ? (
                            <svg viewBox="0 0 24 24"><path d="M7 5h4v14H7V5Zm6 0h4v14h-4V5Z" /></svg>
                          ) : (
                            <svg viewBox="0 0 24 24"><path d="m9 5 8 7-8 7V5Z" /></svg>
                          )}
                        </span>
                      </button>
                      <button type="button" className="chat-map-link" onClick={() => showOnGlobe(card.station.stationuuid)} data-chat-map-link={card.station.stationuuid}>
                        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0M3 12h18M12 3c-6 5-6 13 0 18 6-5 6-13 0-18" /></svg>
                        <span>{t('journal.sourceOnMap')}</span>
                        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h14M14 7l5 5-5 5" /></svg>
                      </button>
                    </div>
                  ))}
                </div>
              ) : null}
            </section>
          ) : messages.length === 0 ? (
            <section className="chat-welcome" aria-labelledby={`${titleId}-welcome`}>
              <div className="chat-welcome-copy">
                <span className="chat-welcome-spark" aria-hidden="true">✦</span>
                <div>
                  <h2 id={`${titleId}-welcome`}>{t('chat.welcomeTitle')}</h2>
                  <p>{t('chat.greeting')}</p>
                </div>
              </div>

              <div className="chat-prompt-grid" aria-label={t('chat.quickPrompts')}>
                {quickPrompts.map((prompt: ChatPromptSpec) => (
                  <button
                    key={prompt.id}
                    className="chat-prompt-card"
                    type="button"
                    onClick={() => {
                      triggerSelectionHaptic();
                      void send(t(prompt.queryKey, prompt.params));
                    }}
                  >
                    <span className="chat-prompt-icon" aria-hidden="true">
                      <svg viewBox="0 0 24 24"><path d={prompt.path} /></svg>
                    </span>
                    <span>{t(prompt.labelKey, prompt.labelParams)}</span>
                  </button>
                ))}
              </div>
              <p className="chat-history-note">{t('chat.historyHint')}</p>
            </section>
          ) : null}

          {messages.map((message, messageIndex) => (
            <div key={message.id} className={`chat-row chat-row--${message.role}`}>
              {message.role === 'assistant' && !CALM_PREVIEW ? (
                <span className="chat-lira-orb chat-lira-orb--message" aria-hidden="true">
                  <LiraMark />
                </span>
              ) : null}
              {message.role === 'assistant' && CALM_PREVIEW ? (
                <span className="message-byline" aria-hidden="true"><span className="lira-face"><CalmLiraFace /></span><span>{t('chat.title')}</span></span>
              ) : null}
              <div className="chat-message-stack">
                <div className={`chat-bubble chat-bubble--${message.role}`}>{message.text}</div>
                {message.fallbackProvider === 'deepseek' ? (
                  <span className="chat-provider-badge">{t('chat.deepSeekReply')}</span>
                ) : null}
                {message.actionReceipts?.some((receipt) => actionFeedbackForReceipt(receipt)) ? (
                  <div className="chat-action-feedback" role="status" aria-live="polite" aria-atomic="true">
                    {message.actionReceipts.map((receipt) => {
                      const feedback = actionFeedbackForReceipt(receipt);
                      return feedback ? (
                        <span
                          key={`${receipt.actionId}-${receipt.kind}`}
                          className={`chat-action-feedback__item is-${feedback.tone}`}
                        >
                          <i aria-hidden="true">{feedback.tone === 'success' ? '✓' : feedback.tone === 'danger' ? '!' : '•'}</i>
                          {t(feedback.key)}
                        </span>
                      ) : null;
                    })}
                  </div>
                ) : null}
                {message.errorFor ? (
                  <button
                    type="button"
                    className="chat-reject-btn chat-retry-btn"
                    onClick={() => {
                      triggerHaptic('light');
                      // Drop the failed turn AND the question it answered, then
                      // resend that same question — the composer was cleared on
                      // submit, so without this the text was simply lost.
                      const failed = message.errorFor as string;
                      setMessages((prev) => {
                        const index = prev.findIndex((item) => item.id === message.id);
                        if (index < 0) return prev;
                        const start = index > 0 && prev[index - 1]?.role === 'user' ? index - 1 : index;
                        return prev.slice(0, start);
                      });
                      void send(failed);
                    }}
                  >
                    {t('chat.retry')}
                  </button>
                ) : null}
                {message.stations && message.stations.length ? (
                  <div className="chat-station-list">
                    {message.stations.map((station) => (
                      <div key={station.stationuuid} className="chat-station-item">
                      <button
                        className="chat-station-card"
                        type="button"
                        onClick={() => {
                          triggerHaptic('light');
                          void playVerified(station.stationuuid);
                        }}
                        aria-label={t('chat.playStation', { name: station.name })}
                      >
                        {/* Owner's screenshots: most of Лира's cards were a blank
                            dark square. This surface hand-rolled its own
                            `background-image: var(--art)` — with an empty or 404
                            favicon there was no letter, no palette and no error
                            path, just a hole. Every OTHER station list already
                            uses StationArtwork, which falls back to the station's
                            initial over a deterministic palette and retires
                            broken URLs. */}
                        <StationArtwork
                          station={station as unknown as StationLite}
                          size="sm"
                          className="chat-station-art"
                        />
                        <span className="chat-station-copy">
                          <strong>{normalizeStationName(station.name)}</strong>
                          <small>
                            {[
                              localizedCountry(station, locale),
                              formatLocalizedStationTags(station.tags.join(','), locale, 2, station.name).join(' · ')
                            ]
                              .filter(Boolean)
                              .join(' · ')}
                          </small>
                        </span>
                        <span className="chat-station-play" aria-hidden="true">
                          <svg viewBox="0 0 24 24"><path d="m9 5 8 7-8 7V5Z" /></svg>
                        </span>
                      </button>
                      {CALM_PREVIEW ? (
                        <button type="button" className="chat-map-link" onClick={() => showOnGlobe(station.stationuuid)} data-chat-map-link={station.stationuuid}>
                          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0M3 12h18M12 3c-6 5-6 13 0 18 6-5 6-13 0-18" /></svg>
                          <span>{t('journal.sourceOnMap')}</span>
                          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h14M14 7l5 5-5 5" /></svg>
                        </button>
                      ) : null}
                      </div>
                    ))}
                    {messageIndex === messages.length - 1 ? (
                      <button
                        type="button"
                        className="chat-reject-btn"
                        onClick={() => {
                          triggerSelectionHaptic();
                          void send(t('chat.rejectQuery'));
                        }}
                        disabled={sending}
                      >
                        {t('chat.reject')}
                      </button>
                    ) : null}
                  </div>
                ) : null}
                {message.serviceLinks && message.serviceLinks.length ? (
                  <div className="chat-service-links">
                    <div className="chat-service-row">
                      {message.serviceLinks.slice(0, SERVICE_LINK_PREVIEW_COUNT).map((link) => (
                        <ServiceLinkChip key={`${message.id}-${link.service}`} link={link} messageId={message.id} />
                      ))}
                    </div>
                    {message.serviceLinks.length > SERVICE_LINK_PREVIEW_COUNT ? (
                      <details className="chat-service-more">
                        <summary>{t('chat.moreServices', { count: message.serviceLinks.length - SERVICE_LINK_PREVIEW_COUNT })}</summary>
                        <div className="chat-service-row">
                          {message.serviceLinks.slice(SERVICE_LINK_PREVIEW_COUNT).map((link) => (
                            <ServiceLinkChip key={`${message.id}-${link.service}`} link={link} messageId={message.id} />
                          ))}
                        </div>
                      </details>
                    ) : null}
                  </div>
                ) : null}
                {message.sources && message.sources.length ? (
                  <div className="chat-source-row" aria-label={t('chat.sources')}>
                    {message.sources.map((source, index) => (
                      <a
                        key={`${message.id}-source-${index}`}
                        className="chat-source-chip"
                        href={source.url}
                        target="_blank"
                        rel="noopener noreferrer"
                      >
                        <span className="chat-source-icon" aria-hidden="true">↗</span>
                        <span className="chat-source-copy">
                          <small>{sourceHost(source.url) || t('chat.source')}</small>
                          <strong>{source.title}</strong>
                        </span>
                      </a>
                    ))}
                  </div>
                ) : null}
              </div>
            </div>
          ))}
          {pendingFallback ? (
            <div className="chat-provider-fallback" role="status" aria-live="polite" aria-atomic="true">
              <span>{t('chat.deepSeekOfferNotice')}</span>
              <button type="button" disabled={sending} onClick={() => { triggerHaptic('light'); void continueWithDeepSeek(); }}>
                {t('chat.deepSeekOfferAction')}
              </button>
            </div>
          ) : null}
          {sending ? (
            <div className="chat-row chat-row--assistant">
              <span className="chat-lira-orb chat-lira-orb--message" aria-hidden="true">
                <LiraMark />
              </span>
              <div className="chat-bubble chat-bubble--assistant chat-bubble--typing">
                <span className="visually-hidden">{t('chat.thinking')}</span>
                <i aria-hidden="true" /><i aria-hidden="true" /><i aria-hidden="true" />
              </div>
            </div>
          ) : null}
        </div>

        {CALM_PREVIEW && !quietMode ? (
          <div className="chat-prompts-row" aria-label={t('chat.quickPrompts')} data-chat-prompts>
            {quickPrompts.map((prompt: ChatPromptSpec) => (
              <button
                key={prompt.id}
                className="chat-prompt-chip"
                type="button"
                disabled={sending}
                onClick={() => {
                  triggerSelectionHaptic();
                  void send(t(prompt.queryKey, prompt.params));
                }}
              >
                {t(prompt.labelKey, prompt.labelParams)}
              </button>
            ))}
          </div>
        ) : null}
        <form className="chat-sheet-input" onSubmit={onSubmit}>
          <div className="chat-composer-glass">
            <label className="visually-hidden" htmlFor={inputId}>{t('chat.placeholder')}</label>
            <textarea
              ref={composerRef}
              id={inputId}
              className="chat-input-field"
              value={input}
              onChange={onInputChange}
              onKeyDown={onInputKeyDown}
              placeholder={t('chat.placeholder')}
              rows={1}
              maxLength={2000}
            />
            <span className="chat-input-spark" aria-hidden="true">✦</span>
            {CALM_PREVIEW ? sendButton : null}
          </div>
          {CALM_PREVIEW ? null : sendButton}
        </form>
      </div>
    </div>,
    document.body
  )}
  </>);
};

// The help sheet is its own portal: inside the section (z 60) it would sit
// under the mini player and the nav.
const LiraHelpPortal = ({ open, titleId, onClose }: { open: boolean; titleId: string; onClose: () => void }) => {
  const { t } = useLocale();
  if (!open || typeof document === 'undefined') return null;
  return createPortal(
        <div className="lira-help" role="dialog" aria-modal="true" aria-labelledby={`${titleId}-help`} data-lira-help-sheet>
          <button className="lira-help-scrim" type="button" aria-label={t('common.close')} onClick={onClose} />
          <div className="lira-help-card">
            <div className="lira-profile">
              <span className="lira-face"><CalmLiraFace /></span>
              <h3 id={`${titleId}-help`}>{t('journal.liraHelpTitle')}</h3>
              <p>{t('journal.liraHelpCopy')}</p>
            </div>
            <p className="lira-help-footnote">{t('journal.liraHelpNote')}</p>
            <p className="lira-help-footnote">{t('journal.liraHelpQuietNote')}</p>
            <button className="lira-help-close" type="button" onClick={onClose}>{t('common.close')}</button>
          </div>
        </div>,
    document.body
  );
};
