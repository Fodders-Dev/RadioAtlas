import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { SessionProfile } from '../domain/contracts';
import {
  COLLECTOR_PASSPORT_PRODUCT_ID,
  hasCollectorPassportAccess,
  startCollectorPassportCheckout
} from './passportBilling';

const baseProfile = (overrides: Partial<SessionProfile> = {}): SessionProfile => ({
  id: 'u1',
  displayName: 'Listener',
  username: 'listener',
  email: null,
  photoUrl: null,
  isPremium: false,
  premiumStatus: 'free',
  supporterTier: 'none',
  entitlements: [],
  billingProvider: null,
  linkedProviders: ['telegram'],
  providers: [],
  referralCount: 0,
  botOptedIn: false,
  ...overrides
});

describe('passportBilling', () => {
  beforeEach(() => {
    window.localStorage.clear();
    delete (window as unknown as { Telegram?: unknown }).Telegram;
  });

  it('grants collector access for premium status or cosmetic-pack entitlement only', () => {
    expect(hasCollectorPassportAccess(null)).toBe(false);
    expect(hasCollectorPassportAccess(baseProfile())).toBe(false);
    expect(hasCollectorPassportAccess(baseProfile({ entitlements: ['cloud-sync'] }))).toBe(false);
    expect(hasCollectorPassportAccess(baseProfile({ entitlements: ['cosmetic-pack'] }))).toBe(true);
    expect(hasCollectorPassportAccess(baseProfile({ isPremium: true }))).toBe(true);
    expect(hasCollectorPassportAccess(baseProfile({ premiumStatus: 'premium' }))).toBe(true);
  });

  it('returns auth-required when no session token is stored', async () => {
    const outcome = await startCollectorPassportCheckout({ apiBase: 'https://api.test' });
    expect(outcome).toBe('auth-required');
  });

  it('returns paid when Telegram openInvoice confirms payment for passport-collector', async () => {
    window.localStorage.setItem('radio:session:v1', 'tok-123');
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ invoiceLink: 'https://t.me/$invoice123' })
    });
    (window as unknown as { Telegram: { WebApp: { openInvoice: (url: string, cb: (s: string) => void) => void } } }).Telegram = {
      WebApp: {
        openInvoice: (url, cb) => {
          expect(url).toBe('https://t.me/$invoice123');
          cb('paid');
        }
      }
    };

    const outcome = await startCollectorPassportCheckout({
      apiBase: 'https://api.test',
      fetchImpl: fetchMock as unknown as typeof fetch
    });
    expect(outcome).toBe('paid');
    expect(fetchMock).toHaveBeenCalledWith(
      'https://api.test/billing/telegram/create-invoice',
      expect.objectContaining({
        method: 'POST',
        body: JSON.stringify({ productId: COLLECTOR_PASSPORT_PRODUCT_ID })
      })
    );
  });

  it('returns unavailable for future card providers not yet wired', async () => {
    window.localStorage.setItem('radio:session:v1', 'tok-123');
    expect(await startCollectorPassportCheckout({ apiBase: 'https://api.test', provider: 'yookassa' })).toBe('unavailable');
    expect(await startCollectorPassportCheckout({ apiBase: 'https://api.test', provider: 'robokassa' })).toBe('unavailable');
  });
});
