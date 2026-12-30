import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { SessionProfile } from '../domain/contracts';
import {
  COLLECTOR_PASSPORT_PRODUCT_ID,
  hasCollectorPassportAccess,
  pollCollectorPurchaseStatus,
  restoreCollectorPassportAccess,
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

  it('grants collector access for RadioAtlas premium status or cosmetic-pack entitlement only (not Telegram isPremium)', () => {
    expect(hasCollectorPassportAccess(null)).toBe(false);
    expect(hasCollectorPassportAccess(baseProfile())).toBe(false);
    expect(hasCollectorPassportAccess(baseProfile({ isPremium: true, premiumStatus: 'supporter', entitlements: ['cloud-sync', 'collections'] }))).toBe(false);
    expect(hasCollectorPassportAccess(baseProfile({ entitlements: ['cloud-sync'] }))).toBe(false);
    expect(hasCollectorPassportAccess(baseProfile({ entitlements: ['cosmetic-pack'] }))).toBe(true);
    expect(hasCollectorPassportAccess(baseProfile({ premiumStatus: 'premium' }))).toBe(true);
  });

  it('returns auth-required when no session token is stored', async () => {
    const result = await startCollectorPassportCheckout({ apiBase: 'https://api.test' });
    expect(result.outcome).toBe('auth-required');
  });

  it('returns paid and purchaseId when Telegram openInvoice confirms payment', async () => {
    window.localStorage.setItem('radio:session:v1', 'tok-123');
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ invoiceLink: 'https://t.me/$invoice123', purchaseId: 'p-123' })
    });
    (window as unknown as { Telegram: { WebApp: { openInvoice: (url: string, cb: (s: string) => void) => void } } }).Telegram = {
      WebApp: {
        openInvoice: (url, cb) => {
          expect(url).toBe('https://t.me/$invoice123');
          cb('paid');
        }
      }
    };

    const result = await startCollectorPassportCheckout({
      apiBase: 'https://api.test',
      fetchImpl: fetchMock as unknown as typeof fetch
    });
    expect(result).toEqual({ outcome: 'paid', purchaseId: 'p-123' });
    expect(fetchMock).toHaveBeenCalledWith(
      'https://api.test/billing/telegram/create-invoice',
      expect.objectContaining({
        method: 'POST',
        body: JSON.stringify({ productId: COLLECTOR_PASSPORT_PRODUCT_ID })
      })
    );
  });

  it('returns already-owned when create-invoice replies 409', async () => {
    window.localStorage.setItem('radio:session:v1', 'tok-123');
    const ownedProfile = baseProfile({ entitlements: ['cosmetic-pack'] });
    const fetchMock = vi.fn().mockResolvedValue({
      ok: false,
      status: 409,
      json: async () => ({ code: 'already_owned', profile: ownedProfile })
    });

    const result = await startCollectorPassportCheckout({
      apiBase: 'https://api.test',
      fetchImpl: fetchMock as unknown as typeof fetch
    });
    expect(result.outcome).toBe('already-owned');
    expect(result.profile?.entitlements).toContain('cosmetic-pack');
  });

  it('polls purchase status and restores access via backend endpoints', async () => {
    window.localStorage.setItem('radio:session:v1', 'tok-123');
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({ unlocked: false, purchase: { status: 'pending' }, profile: baseProfile() })
      })
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          unlocked: true,
          purchase: { status: 'paid' },
          profile: baseProfile({ entitlements: ['cosmetic-pack'] })
        })
      })
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          unlocked: true,
          profile: baseProfile({ entitlements: ['cosmetic-pack'] })
        })
      });

    const first = await pollCollectorPurchaseStatus({
      apiBase: 'https://api.test',
      purchaseId: 'p-1',
      fetchImpl: fetchMock as unknown as typeof fetch
    });
    expect(first.unlocked).toBe(false);
    expect(first.status).toBe('pending');

    const second = await pollCollectorPurchaseStatus({
      apiBase: 'https://api.test',
      purchaseId: 'p-1',
      reconcile: true,
      fetchImpl: fetchMock as unknown as typeof fetch
    });
    expect(second.unlocked).toBe(true);
    expect(second.status).toBe('paid');

    const restored = await restoreCollectorPassportAccess({
      apiBase: 'https://api.test',
      fetchImpl: fetchMock as unknown as typeof fetch
    });
    expect(restored.unlocked).toBe(true);
  });
});
