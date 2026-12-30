import type { SessionProfile } from '../domain/contracts';

export const COLLECTOR_PASSPORT_PRODUCT_ID = 'passport-collector';
export const COLLECTOR_PASSPORT_STARS_PRICE = 75;

const SESSION_STORAGE_KEY = 'radio:session:v1';

// Provider-agnostic interface so YooKassa / Robokassa bank-card checkout can be
// plugged in later without touching MusicalPassportView or entitlement checks.
export type CollectorCheckoutProvider = 'telegram-stars' | 'yookassa' | 'robokassa';

export type CollectorCheckoutOutcome =
  | 'paid'
  | 'cancelled'
  | 'opened'
  | 'auth-required'
  | 'unavailable';

export const hasCollectorPassportAccess = (profile: SessionProfile | null | undefined): boolean => {
  if (!profile) return false;
  return Boolean(
    profile.isPremium ||
    profile.premiumStatus === 'premium' ||
    profile.entitlements.includes('cosmetic-pack')
  );
};

const readStoredToken = (): string => {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return '';
    return window.localStorage.getItem(SESSION_STORAGE_KEY) || '';
  } catch {
    return '';
  }
};

type TelegramInvoiceBridge = {
  openInvoice?: (url: string, callback?: (status: string) => void) => void;
};

export const startCollectorPassportCheckout = async ({
  apiBase,
  provider = 'telegram-stars',
  fetchImpl = fetch
}: {
  apiBase: string;
  provider?: CollectorCheckoutProvider;
  fetchImpl?: typeof fetch;
}): Promise<CollectorCheckoutOutcome> => {
  if (provider !== 'telegram-stars') {
    // Reserved for future YooKassa / Robokassa bank-card checkout.
    return 'unavailable';
  }
  const token = readStoredToken();
  if (!token) return 'auth-required';
  if (!apiBase) return 'unavailable';

  try {
    const response = await fetchImpl(`${apiBase}/billing/telegram/create-invoice`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`
      },
      body: JSON.stringify({ productId: COLLECTOR_PASSPORT_PRODUCT_ID })
    });
    if (response.status === 401) return 'auth-required';
    if (!response.ok) return 'unavailable';
    const data = (await response.json()) as { invoiceLink?: string };
    const invoiceLink = typeof data.invoiceLink === 'string' ? data.invoiceLink.trim() : '';
    if (!invoiceLink) return 'unavailable';

    const tg = (typeof window !== 'undefined'
      ? (window as unknown as { Telegram?: { WebApp?: TelegramInvoiceBridge } }).Telegram?.WebApp
      : undefined);

    if (tg && typeof tg.openInvoice === 'function') {
      return await new Promise<CollectorCheckoutOutcome>((resolve) => {
        try {
          tg.openInvoice!(invoiceLink, (status) => {
            if (status === 'paid') resolve('paid');
            else if (status === 'cancelled' || status === 'canceled') resolve('cancelled');
            else resolve('opened');
          });
        } catch {
          resolve('unavailable');
        }
      });
    }

    if (typeof window !== 'undefined') {
      window.open(invoiceLink, '_blank', 'noopener,noreferrer');
      return 'opened';
    }
    return 'unavailable';
  } catch {
    return 'unavailable';
  }
};
