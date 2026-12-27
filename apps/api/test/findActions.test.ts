import assert from 'node:assert/strict';
import express from 'express';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';

process.env.OBSERVABILITY_STORE_PATH = join(tmpdir(), `radioatlas-find-actions-${process.pid}.json`);
const { allowedClientEvents, installObservability, validateFindActionMeta } = await import('../src/observability.js');
const { DAILY_COUNTER_KEYS } = await import('../src/observabilityStore.js');

test('find action metadata is bounded and the day 1–7 aggregate is retained', () => {
  assert.ok(allowedClientEvents().includes('find_action'));
  assert.deepEqual(validateFindActionMeta({
    action: 'service', surface: 'list', ageBucket: 'day_1_7', sessionId: 'session-123'
  }), { action: 'service', surface: 'list', ageBucket: 'day_1_7', sessionId: 'session-123' });
  assert.equal(validateFindActionMeta({
    action: 'service', surface: 'list', ageBucket: 'day_1_7', sessionId: 'session-123', track: 'private'
  }), null);
  assert.equal(validateFindActionMeta({
    action: 'service', surface: 'list', ageBucket: 'yesterday', sessionId: 'session-123'
  }), null);
  assert.ok(DAILY_COUNTER_KEYS.has('find_action:day_1_7'));
});

test('the client endpoint accepts its full payload, stores safe metadata, and counts older return', async () => {
  const app = express();
  app.use(express.json());
  installObservability(app, { internalToken: 'find-actions-test' });
  const server = app.listen(0);
  await new Promise((resolve) => server.once('listening', resolve));
  const { port } = server.address() as AddressInfo;
  const base = `http://127.0.0.1:${port}`;
  try {
    const accepted = await fetch(`${base}/observability/client-event`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'find_action', detail: 'must-not-be-retained', meta: {
        sessionId: 'session-123', action: 'station', surface: 'list', ageBucket: 'day_1_7'
      } })
    });
    assert.equal(accepted.status, 200);
    const rejected = await fetch(`${base}/observability/client-event`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'find_action', detail: null, meta: {
        sessionId: 'session-123', action: 'station', surface: 'list', ageBucket: 'day_1_7', country: 'private'
      } })
    });
    assert.equal(rejected.status, 400);
    const snapshot = await fetch(`${base}/observability`, { headers: { 'x-internal-token': 'find-actions-test' } });
    const body = await snapshot.json() as { counters: Record<string, number>; clientEvents: Array<{ meta: unknown; detail: string | null }> };
    assert.equal(body.counters['client_event:find_action'], 1);
    assert.equal(body.counters['find_action:day_1_7'], 1);
    assert.deepEqual(body.clientEvents[0]?.meta, {
      sessionId: 'session-123', action: 'station', surface: 'list', ageBucket: 'day_1_7'
    });
    assert.equal(body.clientEvents[0]?.detail, null);
  } finally {
    await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  }
});
