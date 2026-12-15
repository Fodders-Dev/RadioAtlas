import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode
} from 'react';
import {
  getTelegramThemeParams,
  subscribeTelegramSdkReady,
  subscribeTelegramThemeChange,
  type TelegramThemeParams
} from '../lib/telegram';
import { DEFAULT_RADIOATLAS_THEMES, DEFAULT_THEME_ID } from '../lib/theme/defaults';
import { CALM_PREVIEW } from '../lib/calmPreview';

const CALM_DEFAULT_THEME_ID = 'journal';
import { themeRuntimeVars, themeSurfaceVars, themeTextVars } from '../lib/theme/runtime';
import { readableTextColors } from '../lib/theme/contrast';
import { parseCssColors } from '../lib/theme/previewContrast';
import {
  deleteStoredAsset,
  deleteStoredTheme,
  getStoredAssets,
  listStoredThemeManifests,
  saveStoredAsset,
  saveStoredTheme
} from '../lib/theme/storage';
import {
  buildTelegramThemeVars,
  telegramParamsHaveMappedKeys,
  TELEGRAM_AUTO_THEME,
  TELEGRAM_AUTO_THEME_ID
} from '../lib/theme/telegramAuto';
import type { RadioAtlasTheme, ThemeAsset, ThemeAssetInput, ThemeDraftInput } from '../lib/theme/types';
import { useLocalStorage } from '../lib/useLocalStorage';
import { useSession } from './SessionContext';

type ThemeContextValue = {
  currentTheme: RadioAtlasTheme;
  currentThemeId: string;
  availableThemes: RadioAtlasTheme[];
  customThemes: RadioAtlasTheme[];
  ready: boolean;
  // T_share_4: false for a `locked` theme the current user hasn't earned the
  // `referral-theme` entitlement for. True for every free theme always.
  isThemeUnlocked: (theme: RadioAtlasTheme) => boolean;
  applyTheme: (themeId: string) => boolean;
  saveDraft: (theme: ThemeDraftInput) => Promise<RadioAtlasTheme>;
  saveDraftAndApply: (theme: ThemeDraftInput) => Promise<RadioAtlasTheme>;
  removeTheme: (themeId: string) => Promise<void>;
  saveAsset: (asset: ThemeAssetInput) => Promise<ThemeAsset>;
  removeAsset: (assetId: string) => Promise<void>;
  ensureThemeAssets: (assetIds: string[]) => Promise<void>;
  getAssetUrl: (assetId: string) => string | null;
};

const ThemeContext = createContext<ThemeContextValue | null>(null);
const CURRENT_THEME_KEY = 'radio:theme-current:v1';
// True once the listener has picked a theme in Theme Studio (any theme, Classic
// included). Without it a stored 'classic' cannot be told apart from «never
// chose», which is why an explicit Classic used to become telegram-auto — and
// «Журнал» in the calm preview. Old sessions without the flag keep the old
// automatic behaviour; nothing is guessed for them.
const THEME_CHOSEN_KEY = 'radio:theme-chosen:v1';

const isBundledThemeId = (themeId: string) =>
  DEFAULT_RADIOATLAS_THEMES.some((theme) => theme.id === themeId);

const createAssetUrls = (assets: ThemeAsset[]) => {
  if (typeof URL === 'undefined' || !URL.createObjectURL) {
    return new Map<string, string>();
  }

  return new Map(assets.map((asset) => [asset.id, URL.createObjectURL(asset.blob)]));
};

export const collectThemeAssetIds = (theme: RadioAtlasTheme | null | undefined) => {
  if (!theme) return [];
  const ids = new Set<string>();
  const backgroundAssetId =
    theme.layers.background?.kind === 'image' ? theme.layers.background.assetId : null;
  if (backgroundAssetId) ids.add(backgroundAssetId);
  const iconLayer = theme.layers.icons;
  if (iconLayer) {
    (['play', 'pause', 'next', 'prev', 'like'] as const).forEach((iconName) => {
      const assetId = iconLayer[iconName];
      if (assetId) ids.add(assetId);
    });
  }
  theme.layers.stickers?.forEach((item) => ids.add(item.assetId));
  theme.layers.gifs?.forEach((item) => ids.add(item.assetId));
  return [...ids];
};

export const ThemeProvider = ({ children }: { children: ReactNode }) => {
  const [currentThemeId, setCurrentThemeId] = useLocalStorage(CURRENT_THEME_KEY, DEFAULT_THEME_ID);
  const [themeChosen, setThemeChosen] = useLocalStorage(THEME_CHOSEN_KEY, false);
  const [customThemes, setCustomThemes] = useState<RadioAtlasTheme[]>([]);
  const [assetUrls, setAssetUrls] = useState<Map<string, string>>(() => new Map());
  const [ready, setReady] = useState(false);
  const assetUrlsRef = useRef(assetUrls);

  // T_share_4: the referral reward is delivered as the `referral-theme`
  // entitlement on the session profile; locked themes unlock when it's present.
  const { profile } = useSession();
  const hasReferralTheme = Boolean(profile?.entitlements.includes('referral-theme'));
  const isThemeUnlocked = useCallback(
    (theme: RadioAtlasTheme) => !theme.locked || hasReferralTheme,
    [hasReferralTheme]
  );

  // T1.3: Telegram themeParams as the lowest-priority theme layer.
  // null means either "outside Telegram client" or "SDK has no
  // themeParams field" — both fall through to whatever the user
  // picked (default = 'classic'). On themeChanged we re-snapshot;
  // the SDK mutates the same object in place between events so we
  // MUST clone in getTelegramThemeParams() for setState to fire.
  const [telegramThemeParams, setTelegramThemeParams] =
    useState<TelegramThemeParams | null>(() => getTelegramThemeParams());
  useEffect(() => {
    let unsubscribeThemeChange = () => {};
    const bindTelegramTheme = () => {
      unsubscribeThemeChange();
      setTelegramThemeParams(getTelegramThemeParams());
      unsubscribeThemeChange = subscribeTelegramThemeChange(() => {
        setTelegramThemeParams(getTelegramThemeParams());
      });
    };

    bindTelegramTheme();
    const unsubscribeSdkReady = subscribeTelegramSdkReady(bindTelegramTheme);
    return () => {
      unsubscribeSdkReady();
      unsubscribeThemeChange();
    };
  }, []);

  useEffect(() => {
    assetUrlsRef.current = assetUrls;
  }, [assetUrls]);

  useEffect(() => {
    let cancelled = false;
    void listStoredThemeManifests()
      .then((themes) => {
        if (cancelled) return;
        setCustomThemes(themes.filter((theme) => !theme.builtin));
      })
      .finally(() => {
        if (!cancelled) {
          setReady(true);
        }
      });

    return () => {
      cancelled = true;
    };
  }, []);

  const ensureThemeAssets = useCallback(async (assetIds: string[]) => {
    const missingIds = [...new Set(assetIds)].filter(
      (assetId) => assetId && !assetUrlsRef.current.has(assetId)
    );
    if (!missingIds.length) return;

    const assets = await getStoredAssets(missingIds);
    if (!assets.length) return;
    const nextUrls = createAssetUrls(assets);
    setAssetUrls((prev) => {
      const next = new Map(prev);
      nextUrls.forEach((url, assetId) => {
        const previousUrl = next.get(assetId);
        if (previousUrl && previousUrl !== url) {
          URL.revokeObjectURL?.(previousUrl);
        }
        next.set(assetId, url);
      });
      return next;
    });
  }, []);

  useEffect(
    () => () => {
      assetUrlsRef.current.forEach((url) => URL.revokeObjectURL?.(url));
    },
    []
  );

  const availableThemes = useMemo(() => {
    const customById = new Map(customThemes.map((theme) => [theme.id, theme]));
    // The synthetic Telegram-auto theme is render-only (PB-3) — NOT
    // included here so the Theme Studio picker never shows it as a
    // selectable option. currentTheme resolves it separately below.
    return [
      ...DEFAULT_RADIOATLAS_THEMES,
      ...Array.from(customById.values()).sort((a, b) => b.updatedAt - a.updatedAt)
    ];
  }, [customThemes]);

  // T1.3: the effective theme id used for rendering. Differs from
  // `currentThemeId` only when ALL of the following hold:
  //   - user has NOT picked an explicit theme (predicate:
  //     `currentThemeId === DEFAULT_THEME_ID`, i.e. stored 'classic')
  //   - we are inside the Telegram client (strict initData gate;
  //     getTelegramThemeParams returns null on standalone web)
  //   - at least one of our 4 mapped source keys is present in
  //     themeParams (synthesis floor; see telegramAuto.ts)
  //
  // An explicit Classic (THEME_CHOSEN_KEY, 2026-09-11) is Classic: neither the
  // Telegram palette nor the calm preview's «Журнал» may override a choice.
  const effectiveThemeId = useMemo(() => {
    if (currentThemeId !== DEFAULT_THEME_ID || themeChosen) return currentThemeId;
    // The calm preview (A4 «Журнал») opens on its own warm paper instead of the
    // dark default — only while nothing has been chosen.
    if (CALM_PREVIEW) return CALM_DEFAULT_THEME_ID;
    if (telegramParamsHaveMappedKeys(telegramThemeParams)) return TELEGRAM_AUTO_THEME_ID;
    return DEFAULT_THEME_ID;
  }, [currentThemeId, themeChosen, telegramThemeParams]);

  const currentTheme = useMemo(() => {
    if (effectiveThemeId === TELEGRAM_AUTO_THEME_ID) return TELEGRAM_AUTO_THEME;
    const fallback =
      availableThemes.find((theme) => theme.id === DEFAULT_THEME_ID) ||
      DEFAULT_RADIOATLAS_THEMES[0];
    const resolved =
      availableThemes.find((theme) => theme.id === effectiveThemeId) || fallback;
    // T_share_4: a locked theme must never RENDER without the entitlement (e.g.
    // it was selected on a device that had it, then opened on one that doesn't,
    // or the grant was revoked) — fall back to the default.
    if (resolved.locked && !hasReferralTheme) return fallback;
    return resolved;
  }, [availableThemes, effectiveThemeId, hasReferralTheme]);
  const currentThemeAssetIds = useMemo(() => collectThemeAssetIds(currentTheme), [currentTheme]);

  useEffect(() => {
    void ensureThemeAssets(currentThemeAssetIds);
  }, [currentThemeAssetIds, ensureThemeAssets]);

  useLayoutEffect(() => {
    const root = document.documentElement;
    // For telegram-auto we bypass themeRuntimeVars and pull the 5
    // CSS-var values directly from the Telegram themeParams payload.
    // Same shape, different source — write side stays identical so
    // theme switches (telegram-auto → user-picked or vice versa)
    // always rewrite all 5 vars and leave no zombies.
    const vars =
      effectiveThemeId === TELEGRAM_AUTO_THEME_ID && telegramThemeParams
        ? buildTelegramThemeVars(telegramThemeParams)
        : themeRuntimeVars(currentTheme, (assetId) => assetUrls.get(assetId) || null);

    root.dataset.theme = effectiveThemeId;
    // P1: drive the chrome surface mode. Default 'dark' (telegram-auto + every
    // existing bundled theme) is a no-op — the light surface block only applies
    // under data-theme-mode='light'.
    root.dataset.themeMode = currentTheme.mode === 'light' ? 'light' : 'dark';
    root.style.setProperty('--theme-accent', vars.accent);
    root.style.setProperty('--theme-accent-2', vars.accent2);
    // --accent-ink: a glyph/ink colour with WCAG-AA contrast ON the resolved
    // accent (a dark accent needs light ink, a light accent dark ink). Used by
    // any accent-filled chip/button (e.g. the chat user bubble + send button) so
    // their text/icon never vanishes on a dark accent. Works for both the hsl()
    // accents themeRuntimeVars emits and the hex accents from telegram-auto.
    const accentRgb = parseCssColors(vars.accent)[0]?.rgb;
    root.style.setProperty('--accent-ink', accentRgb ? readableTextColors(accentRgb).text : '#08121d');
    root.style.setProperty('--theme-bg-image', vars.background);
    // Is that background a PICTURE or a gradient? The player bar needs to know,
    // and it is the only difference that matters to it.
    //
    // MiniPlayerDock.css paints --theme-bg-image over the whole bar and turns
    // its backdrop-filter off, because an opaque photo makes a blur a filter
    // pass with nothing to show — correct, and tests/mobile.spec.ts pins it:
    // with a Theme Studio print active the bar's computed backgroundImage must
    // contain 'blob:'. But every bundled theme, and the default, is a gradient,
    // so the bar was opaque for a picture that was not there — which is most of
    // why the app reads as having no glass at all.
    root.dataset.themeBackdrop = /url\(/i.test(vars.background) ? 'image' : 'flat';
    root.style.setProperty('--theme-font-family', vars.font);
    root.style.setProperty('--theme-icon-radius', vars.iconRadius);

    // P1b: accent-tinted chrome surfaces for dark themes. For light themes
    // (surfaces === null) we REMOVE the inline vars so the light surface block in
    // styles.css applies (inline styles would otherwise win over it).
    const surfaces =
      effectiveThemeId === TELEGRAM_AUTO_THEME_ID ? null : themeSurfaceVars(currentTheme);
    const surfaceMap: Record<string, string | undefined> = {
      '--theme-bg': surfaces?.bg,
      '--theme-bg-2': surfaces?.bg2,
      '--theme-surface': surfaces?.surface,
      '--theme-surface-2': surfaces?.surface2,
      '--theme-border': surfaces?.border
    };
    for (const [key, value] of Object.entries(surfaceMap)) {
      if (value) {
        root.style.setProperty(key, value);
      } else {
        root.style.removeProperty(key);
      }
    }

    // P1: luminance-aware secondary-text colours, guaranteed WCAG AA against the
    // theme's actual surface. Only for dark custom/preset themes — light themes
    // keep the fixed dark ink from the :root[data-theme-mode='light'] block (all
    // light themes share one fixed light surface, so it's already AA), and
    // telegram-auto inherits the client's own palette.
    const textColors =
      effectiveThemeId === TELEGRAM_AUTO_THEME_ID || currentTheme.mode === 'light'
        ? null
        : themeTextVars(currentTheme);
    if (textColors) {
      root.style.setProperty('--theme-text', textColors.text);
      root.style.setProperty('--theme-muted', textColors.muted);
    } else {
      root.style.removeProperty('--theme-text');
      root.style.removeProperty('--theme-muted');
    }
  }, [assetUrls, currentTheme, effectiveThemeId, telegramThemeParams]);

  const applyTheme = useCallback(
    (themeId: string) => {
      const target = availableThemes.find((theme) => theme.id === themeId);
      if (!target) {
        return false;
      }
      // T_share_4: refuse to apply a locked theme without the entitlement. The UI
      // shows it as locked, but guard here too so no code path can select it.
      if (target.locked && !hasReferralTheme) {
        return false;
      }
      setCurrentThemeId(themeId);
      setThemeChosen(true);
      return true;
    },
    [availableThemes, hasReferralTheme, setCurrentThemeId, setThemeChosen]
  );

  const saveDraft = useCallback(async (theme: ThemeDraftInput) => {
    const saved = await saveStoredTheme(theme);
    setCustomThemes((prev) => {
      const next = [saved, ...prev.filter((item) => item.id !== saved.id && !item.builtin)];
      return next.sort((a, b) => b.updatedAt - a.updatedAt);
    });
    return saved;
  }, []);

  const saveDraftAndApply = useCallback(
    async (theme: ThemeDraftInput) => {
      const saved = await saveDraft(theme);
      await ensureThemeAssets(collectThemeAssetIds(saved));
      setCurrentThemeId(saved.id);
      setThemeChosen(true);
      return saved;
    },
    [ensureThemeAssets, saveDraft, setCurrentThemeId, setThemeChosen]
  );

  const removeTheme = useCallback(
    async (themeId: string) => {
      if (isBundledThemeId(themeId)) return;
      await deleteStoredTheme(themeId);
      setCustomThemes((prev) => prev.filter((theme) => theme.id !== themeId));
      if (currentThemeId === themeId) {
        setCurrentThemeId(DEFAULT_THEME_ID);
      }
    },
    [currentThemeId, setCurrentThemeId]
  );

  const saveAsset = useCallback(async (asset: ThemeAssetInput) => {
    const saved = await saveStoredAsset(asset);
    if (typeof URL !== 'undefined' && URL.createObjectURL) {
      const nextUrl = URL.createObjectURL(saved.blob);
      setAssetUrls((prev) => {
        const previousUrl = prev.get(saved.id);
        if (previousUrl) {
          URL.revokeObjectURL?.(previousUrl);
        }
        const next = new Map(prev);
        next.set(saved.id, nextUrl);
        return next;
      });
    }
    return saved;
  }, []);

  const removeAsset = useCallback(async (assetId: string) => {
    await deleteStoredAsset(assetId);
    setAssetUrls((prev) => {
      const previousUrl = prev.get(assetId);
      if (previousUrl) {
        URL.revokeObjectURL?.(previousUrl);
      }
      const next = new Map(prev);
      next.delete(assetId);
      return next;
    });
  }, []);

  const getAssetUrl = useCallback((assetId: string) => assetUrlsRef.current.get(assetId) || null, []);

  const value = useMemo<ThemeContextValue>(
    () => ({
      currentTheme,
      // T1.3: expose the STORED user pick (not currentTheme.id) so the
      // Theme Studio picker keeps highlighting the user's choice even
      // when rendering is overridden by the synthetic Telegram-auto
      // theme. Previous behavior was `currentTheme.id` which would
      // never have collided with the picker (every render id WAS a
      // selectable theme); now telegram-auto is render-only and the
      // picker must continue to reflect localStorage truth.
      currentThemeId:
        effectiveThemeId === TELEGRAM_AUTO_THEME_ID ? currentThemeId : effectiveThemeId,
      availableThemes,
      customThemes,
      ready,
      isThemeUnlocked,
      applyTheme,
      saveDraft,
      saveDraftAndApply,
      removeTheme,
      saveAsset,
      removeAsset,
      ensureThemeAssets,
      getAssetUrl
    }),
    [
      applyTheme,
      availableThemes,
      currentTheme,
      currentThemeId,
      customThemes,
      effectiveThemeId,
      getAssetUrl,
      ensureThemeAssets,
      isThemeUnlocked,
      ready,
      removeAsset,
      removeTheme,
      saveAsset,
      saveDraftAndApply,
      saveDraft
    ]
  );

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
};

export const useTheme = () => {
  const context = useContext(ThemeContext);
  if (!context) {
    throw new Error('useTheme must be used inside ThemeProvider');
  }
  return context;
};
