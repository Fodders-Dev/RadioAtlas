import { afterEach, describe, expect, it, vi } from 'vitest';

// Which shell a listener gets. The contract since 14.09.2026: the production
// build opens the A4 «Журнал» shell unless the address says `?calm=0` or
// `?classic=1`; the dev server and this harness keep the classic shell as
// the default and enter the new one only through `?calm=1`.
const load = async (search: string, prod: boolean, classicDefault = false) => {
  vi.resetModules();
  vi.stubEnv('PROD', prod);
  if (classicDefault) {
    vi.stubEnv('VITE_CLASSIC_DEFAULT', '1');
  }
  window.history.replaceState(null, '', `/${search}`);
  const module = await import('./calmPreview');
  return module.CALM_PREVIEW;
};

describe('CALM_PREVIEW', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    window.history.replaceState(null, '', '/');
  });

  it('is the default on both production and dev builds', async () => {
    expect(await load('', true)).toBe(true);
    expect(await load('', false)).toBe(true);
  });

  it('yields to the classic shell on ?calm=0 and ?classic=1', async () => {
    expect(await load('?calm=0', true)).toBe(false);
    expect(await load('?classic=1', true)).toBe(false);
    expect(await load('?calm=0', false)).toBe(false);
    expect(await load('?classic=1', false)).toBe(false);
  });

  it('supports VITE_CLASSIC_DEFAULT=1 for legacy e2e harness while honouring ?calm=1', async () => {
    expect(await load('', false, true)).toBe(false);
    expect(await load('?calm=1', false, true)).toBe(true);
  });
});
