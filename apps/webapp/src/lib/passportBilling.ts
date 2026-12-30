import type { SessionProfile } from '../domain/contracts';

export const COLLECTOR_PASSPORT_PRODUCT_ID = 'passport-collector';
export const COLLECTOR_PASSPORT_STARS_PRICE = 75;

const SESSION_STORAGE_KEY = 'radio:session:v1';

export type CollectorCheckoutOutcome =
  | 'paid'
  | 'already-owned'
  | 'cancelled'
  | 'opened'
  | 'auth-required'
  | 'unavailable';

export type CollectorCheckoutResult = {
  outcome: CollectorCheckoutOutcome;
  purchaseId?: string;
  profile?: SessionProfile;
};

export type CollectorPurchaseStatusResult = {
  unlocked: boolean;
  status: 'pending' | 'paid' | 'unknown';
  profile?: SessionProfile;
};

export const hasCollectorPassportAccess = (profile: SessionProfile | null | undefined): boolean => {
  if (!profile) return false;
  // Do NOT check profile.isPremium — that reflects Telegram Premium on the identity,
  // not RadioAtlas Premium or a purchased collector passport entitlement.
  return Boolean(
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
  fetchImpl = fetch
}: {
  apiBase: string;
  fetchImpl?: typeof fetch;
}): Promise<CollectorCheckoutResult> => {
  const token = readStoredToken();
  if (!token) return { outcome: 'auth-required' };
  if (!apiBase) return { outcome: 'unavailable' };

  try {
    const response = await fetchImpl(`${apiBase}/billing/telegram/create-invoice`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`
      },
      body: JSON.stringify({ productId: COLLECTOR_PASSPORT_PRODUCT_ID })
    });
    if (response.status === 401) return { outcome: 'auth-required' };
    if (response.status === 409) {
      const data = (await response.json().catch(() => ({}))) as {
        code?: string;
        profile?: SessionProfile;
      };
      return { outcome: 'already-owned', profile: data.profile };
    }
    if (!response.ok) return { outcome: 'unavailable' };
    const data = (await response.json()) as { invoiceLink?: string; purchaseId?: string };
    const invoiceLink = typeof data.invoiceLink === 'string' ? data.invoiceLink.trim() : '';
    const purchaseId = typeof data.purchaseId === 'string' ? data.purchaseId.trim() : undefined;
    if (!invoiceLink) return { outcome: 'unavailable' };

    const tg = (typeof window !== 'undefined'
      ? (window as unknown as { Telegram?: { WebApp?: TelegramInvoiceBridge } }).Telegram?.WebApp
      : undefined);

    if (tg && typeof tg.openInvoice === 'function') {
      return await new Promise<CollectorCheckoutResult>((resolve) => {
        try {
          tg.openInvoice!(invoiceLink, (status) => {
            if (status === 'paid') resolve({ outcome: 'paid', purchaseId });
            else if (status === 'cancelled' || status === 'canceled') resolve({ outcome: 'cancelled', purchaseId });
            else resolve({ outcome: 'opened', purchaseId });
          });
        } catch {
          resolve({ outcome: 'unavailable', purchaseId });
        }
      });
    }

    if (typeof window !== 'undefined') {
      window.open(invoiceLink, '_blank', 'noopener,noreferrer');
      return { outcome: 'opened', purchaseId };
    }
    return { outcome: 'unavailable', purchaseId };
  } catch {
    return { outcome: 'unavailable' };
  }
};

export const pollCollectorPurchaseStatus = async ({
  apiBase,
  purchaseId,
  reconcile = false,
  fetchImpl = fetch
}: {
  apiBase: string;
  purchaseId: string;
  reconcile?: boolean;
  fetchImpl?: typeof fetch;
}): Promise<CollectorPurchaseStatusResult> => {
  const token = readStoredToken();
  if (!token || !apiBase || !purchaseId) {
    return { unlocked: false, status: 'unknown' };
  }
  try {
    const query = reconcile ? '?reconcile=1' : '';
    const response = await fetchImpl(
      `${apiBase}/billing/telegram/purchase/${encodeURIComponent(purchaseId)}${query}`,
      {
        headers: { Authorization: `Bearer ${token}` }
      }
    );
    if (!response.ok) return { unlocked: false, status: 'unknown' };
    const data = (await response.json()) as {
      unlocked?: boolean;
      purchase?: { status?: string };
      profile?: SessionProfile;
    };
    const status = data.purchase?.status === 'paid' ? 'paid' : data.purchase?.status === 'pending' ? 'pending' : 'unknown';
    return {
      unlocked: Boolean(data.unlocked) || hasCollectorPassportAccess(data.profile),
      status,
      profile: data.profile
    };
  } catch {
    return { unlocked: false, status: 'unknown' };
  }
};

export const restoreCollectorPassportAccess = async ({
  apiBase,
  fetchImpl = fetch
}: {
  apiBase: string;
  fetchImpl?: typeof fetch;
}): Promise<{ unlocked: boolean; profile?: SessionProfile; error?: 'auth-required' | 'unavailable' }> => {
  const token = readStoredToken();
  if (!token) return { unlocked: false, error: 'auth-required' };
  if (!apiBase) return { unlocked: false, error: 'unavailable' };
  try {
    const response = await fetchImpl(`${apiBase}/billing/telegram/restore`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`
      },
      body: JSON.stringify({ productId: COLLECTOR_PASSPORT_PRODUCT_ID })
    });
    if (response.status === 401) return { unlocked: false, error: 'auth-required' };
    if (!response.ok) return { unlocked: false, error: 'unavailable' };
    const data = (await response.json()) as { unlocked?: boolean; profile?: SessionProfile };
    return {
      unlocked: Boolean(data.unlocked) || hasCollectorPassportAccess(data.profile),
      profile: data.profile
    };
  } catch {
    return { unlocked: false, error: 'unavailable' };
  }
};
