import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { PassThrough } from 'node:stream';
import test from 'node:test';

import {
  __setSsrfAllowedHostsForTesting,
  __setSsrfDnsLookupForTesting,
  resetHttpsUpgradeMemory
} from '../src/media/shared.js';
import {
  createStreamHandler,
  createWarmStreamPool,
  type WarmPoolTimers
} from '../src/media/streamProxy.js';

const createManualTimers = () => {
  let nextId = 1;
  const tasks = new Map<number, () => void>();
  const timers: WarmPoolTimers = {
    set: (cb) => {
      const id = nextId++;
      tasks.set(id, cb);
      return id as unknown as ReturnType<typeof setTimeout>;
    },
    clear: (handle) => {
      tasks.delete(handle as unknown as number);
    }
  };
  return {
    timers,
    flushAll: () => {
      for (const [id, cb] of [...tasks.entries()]) {
        tasks.delete(id);
        cb();
      }
    },
    pendingCount: () => tasks.size
  };
};

test('createWarmStreamPool bounds capacity, supports single-consumer take, and destroys expired/evicted streams', () => {
  const manual = createManualTimers();
  const pool = createWarmStreamPool({
    maxEntries: 2,
    ttlMs: 10_000,
    timers: manual.timers
  });

  const makeEntry = () => {
    const sourceStream = new PassThrough();
    const bufferStream = new PassThrough();
    sourceStream.pipe(bufferStream);
    return {
      status: 200,
      contentType: 'audio/mpeg',
      length: null,
      contentRange: null,
      acceptRanges: null,
      sourceStream,
      bufferStream
    };
  };

  const first = makeEntry();
  const second = makeEntry();
  const third = makeEntry();

  pool.put('http://station-1.example/live', first);
  pool.put('http://station-2.example/live', second);
  assert.equal(pool.size(), 2);
  assert.equal(pool.has('http://station-1.example/live'), true);

  // Adding a 3rd entry evicts the oldest entry and destroys its streams.
  pool.put('http://station-3.example/live', third);
  assert.equal(pool.size(), 2);
  assert.equal(pool.has('http://station-1.example/live'), false);
  assert.equal(first.sourceStream.destroyed, true);
  assert.equal(first.bufferStream.destroyed, true);

  // Single-consumer take returns the live entry without destroying its streams,
  // and a second take returns null.
  const taken = pool.take('http://station-2.example/live');
  assert.ok(taken);
  assert.equal(taken.sourceStream.destroyed, false);
  assert.equal(pool.take('http://station-2.example/live'), null);
  taken.sourceStream.destroy();
  taken.bufferStream.destroy();

  // TTL expiry destroys remaining warm entries cleanly.
  assert.equal(pool.has('http://station-3.example/live'), true);
  manual.flushAll();
  assert.equal(pool.has('http://station-3.example/live'), false);
  assert.equal(third.sourceStream.destroyed, true);
  assert.equal(third.bufferStream.destroyed, true);
  assert.equal(pool.size(), 0);
});

test('prewarm=1 warms live audio stream and hands off buffered + ongoing bytes on next GET /stream without second upstream fetch', async () => {
  resetHttpsUpgradeMemory();
  __setSsrfAllowedHostsForTesting(['radio.prewarm.test']);
  __setSsrfDnsLookupForTesting(async () => [{ address: '8.8.8.8', family: 4 }]);

  const upstreamCalls: string[] = [];
  const handler = createStreamHandler(
    {
      userAgent: 'stream-prewarm-test',
      extractorUrl: '',
      metadataCacheTtlMs: 0,
      upstreamTimeoutMs: 2_000,
      streamStallTimeoutMs: 0,
      streamRateLimitPerWindow: 100,
      rateLimitWindowMs: 60_000
    },
    {
      fetchCandidate: (async (candidate: { url: URL; speculative?: boolean }) => {
        upstreamCalls.push(candidate.url.toString());
        if (candidate.speculative) {
          throw new Error('TLS handshake refused on Icecast port');
        }
        let chunkIndex = 0;
        const body = new ReadableStream<Uint8Array>({
          pull(controller) {
            if (chunkIndex >= 4) {
              controller.close();
              return;
            }
            controller.enqueue(new Uint8Array(4096).fill(0x41 + chunkIndex));
            chunkIndex += 1;
          }
        });
        return new Response(body, {
          status: 200,
          headers: { 'content-type': 'audio/mpeg' }
        });
      }) as never
    }
  );

  const server = createServer((incoming, outgoing) => {
    incoming.resume();
    const parsed = new URL(incoming.url || '/', 'http://127.0.0.1');
    Object.assign(incoming, {
      query: Object.fromEntries(parsed.searchParams),
      protocol: 'http',
      get: (name: string) => incoming.headers[name.toLowerCase()]
    });
    Object.assign(outgoing, {
      status(status: number) {
        outgoing.statusCode = status;
        return outgoing;
      },
      send(body: unknown) {
        outgoing.end(body);
        return outgoing;
      },
      json(body: unknown) {
        outgoing.setHeader('content-type', 'application/json');
        outgoing.end(JSON.stringify(body));
        return outgoing;
      }
    });
    void handler(incoming as never, outgoing as never).catch((error: unknown) => {
      if (!outgoing.headersSent) outgoing.writeHead(500);
      outgoing.destroy(error instanceof Error ? error : undefined);
    });
  });

  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  const targetUrl = 'http://radio.prewarm.test:8000/live.mp3';

  try {
    // 1. Prewarm request pays the speculative https failure + http connect ahead of time.
    const prewarmRes = await fetch(
      `${baseUrl}/stream?url=${encodeURIComponent(targetUrl)}&prewarm=1`
    );
    assert.equal(prewarmRes.status, 200);
    const prewarmJson = (await prewarmRes.json()) as {
      ok: boolean;
      warm: boolean;
      kind: string;
      cached: boolean;
    };
    assert.deepEqual(prewarmJson, {
      ok: true,
      warm: true,
      kind: 'stream',
      cached: false
    });
    assert.deepEqual(upstreamCalls, [
      'https://radio.prewarm.test:8000/live.mp3',
      'http://radio.prewarm.test:8000/live.mp3'
    ]);

    // A duplicate prewarm while still warm is a cheap cached hit with zero upstream traffic.
    upstreamCalls.length = 0;
    const cachedPrewarm = await fetch(
      `${baseUrl}/stream?url=${encodeURIComponent(targetUrl)}&prewarm=1`
    );
    assert.equal(cachedPrewarm.status, 200);
    assert.equal(((await cachedPrewarm.json()) as { cached: boolean }).cached, true);
    assert.deepEqual(upstreamCalls, []);

    // 2. Real playback request consumes the warm stream with ZERO new upstream calls
    //    and receives the exact byte sequence without corruption or dropped prefix chunks.
    const playRes = await fetch(`${baseUrl}/stream?url=${encodeURIComponent(targetUrl)}`);
    assert.equal(playRes.status, 200);
    assert.equal(playRes.headers.get('content-type'), 'audio/mpeg');
    const audioBytes = Buffer.from(await playRes.arrayBuffer());
    assert.deepEqual(upstreamCalls, [], 'real play consumed the warm stream without re-fetching');
    assert.equal(audioBytes.byteLength, 4 * 4096);
    assert.equal(audioBytes[0], 0x41);
    assert.equal(audioBytes[4096], 0x42);
    assert.equal(audioBytes[8192], 0x43);
    assert.equal(audioBytes[12288], 0x44);

    // 3. After the single consumer took the warm entry, a subsequent cold play
    //    skips the speculative https probe because prewarm already remembered the host!
    const secondPlay = await fetch(`${baseUrl}/stream?url=${encodeURIComponent(targetUrl)}`);
    assert.equal(secondPlay.status, 200);
    await secondPlay.arrayBuffer();
    assert.deepEqual(
      upstreamCalls,
      ['http://radio.prewarm.test:8000/live.mp3'],
      'failed speculative https upgrade remembered from prewarm'
    );
  } finally {
    server.closeAllConnections();
    await new Promise<void>((resolve) => server.close(() => resolve()));
    __setSsrfDnsLookupForTesting(null);
    __setSsrfAllowedHostsForTesting(null);
    resetHttpsUpgradeMemory();
  }
});

test('Range: bytes=0- hits warmPool and joins inFlightPrewarms, while non-zero Range bypasses warmPool', async () => {
  resetHttpsUpgradeMemory();
  __setSsrfAllowedHostsForTesting(['radio.range.test']);
  __setSsrfDnsLookupForTesting(async () => [{ address: '8.8.8.8', family: 4 }]);

  const upstreamCalls: Array<{ url: string; range: string | null }> = [];
  let releaseInFlight!: () => void;
  let holdNextConnect = false;

  const handler = createStreamHandler(
    {
      userAgent: 'stream-prewarm-range-test',
      extractorUrl: '',
      metadataCacheTtlMs: 0,
      upstreamTimeoutMs: 2_000,
      streamStallTimeoutMs: 0,
      streamRateLimitPerWindow: 100,
      rateLimitWindowMs: 60_000
    },
    {
      fetchCandidate: (async (candidate: { url: URL; speculative?: boolean }, init?: { headers?: Record<string, string> }) => {
        if (candidate.speculative) {
          throw new Error('no tls');
        }
        const headers = init?.headers;
        const range = headers?.range ?? headers?.Range ?? null;
        upstreamCalls.push({ url: candidate.url.toString(), range });
        if (holdNextConnect) {
          holdNextConnect = false;
          await new Promise<void>((resolve) => {
            releaseInFlight = resolve;
          });
        }
        const body = new ReadableStream<Uint8Array>({
          start(controller) {
            controller.enqueue(new Uint8Array(2048).fill(0x5a));
            controller.close();
          }
        });
        return new Response(body, {
          status: range ? 206 : 200,
          headers: { 'content-type': 'audio/mpeg' }
        });
      }) as never
    }
  );

  const server = createServer((incoming, outgoing) => {
    incoming.resume();
    const parsed = new URL(incoming.url || '/', 'http://127.0.0.1');
    Object.assign(incoming, {
      query: Object.fromEntries(parsed.searchParams),
      protocol: 'http',
      get: (name: string) => incoming.headers[name.toLowerCase()]
    });
    Object.assign(outgoing, {
      status(status: number) {
        outgoing.statusCode = status;
        return outgoing;
      },
      send(body: unknown) {
        outgoing.end(body);
        return outgoing;
      },
      json(body: unknown) {
        outgoing.setHeader('content-type', 'application/json');
        outgoing.end(JSON.stringify(body));
        return outgoing;
      }
    });
    void handler(incoming as never, outgoing as never).catch((error: unknown) => {
      if (!outgoing.headersSent) outgoing.writeHead(500);
      outgoing.destroy(error instanceof Error ? error : undefined);
    });
  });

  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  const targetUrl = 'http://radio.range.test:8000/live.mp3';

  try {
    // 1. Prewarm fills the warm pool, then Range: bytes=0- consumes it with zero extra upstream call.
    const prewarmRes = await fetch(`${baseUrl}/stream?url=${encodeURIComponent(targetUrl)}&prewarm=1`);
    assert.equal(prewarmRes.status, 200);
    await prewarmRes.json();
    assert.equal(upstreamCalls.length, 1);

    upstreamCalls.length = 0;
    const rangeZeroPlay = await fetch(`${baseUrl}/stream?url=${encodeURIComponent(targetUrl)}`, {
      headers: { Range: 'bytes=0-' }
    });
    assert.equal(rangeZeroPlay.status, 200);
    const rangeZeroBytes = Buffer.from(await rangeZeroPlay.arrayBuffer());
    assert.equal(rangeZeroBytes.byteLength, 2048);
    assert.equal(rangeZeroBytes[0], 0x5a);
    assert.deepEqual(upstreamCalls, [], 'Range: bytes=0- must consume warmPool without upstream fetch');

    // 2. While a prewarm is in-flight, Range: bytes=0- joins it instead of opening a second upstream fetch.
    holdNextConnect = true;
    const pendingPrewarm = fetch(`${baseUrl}/stream?url=${encodeURIComponent(targetUrl)}&prewarm=1`);
    await new Promise((resolve) => setTimeout(resolve, 40));
    const joiningPlay = fetch(`${baseUrl}/stream?url=${encodeURIComponent(targetUrl)}`, {
      headers: { Range: 'bytes=0-' }
    });
    await new Promise((resolve) => setTimeout(resolve, 40));
    releaseInFlight();
    const [prewarmDone, joinedRes] = await Promise.all([pendingPrewarm, joiningPlay]);
    assert.equal(prewarmDone.status, 200);
    assert.equal(joinedRes.status, 200);
    assert.equal((await joinedRes.arrayBuffer()).byteLength, 2048);
    assert.equal(upstreamCalls.length, 1, 'Range: bytes=0- must join inFlightPrewarms');

    // 3. A non-zero Range (bytes=4096-) bypasses warmPool and hits upstream directly.
    const warmAgain = await fetch(`${baseUrl}/stream?url=${encodeURIComponent(targetUrl)}&prewarm=1`);
    assert.equal(warmAgain.status, 200);
    await warmAgain.json();
    upstreamCalls.length = 0;
    const midRangeRes = await fetch(`${baseUrl}/stream?url=${encodeURIComponent(targetUrl)}`, {
      headers: { Range: 'bytes=4096-' }
    });
    assert.equal(midRangeRes.status, 206);
    await midRangeRes.arrayBuffer();
    assert.equal(upstreamCalls.length, 1, 'non-zero Range must bypass warmPool');
  } finally {
    server.closeAllConnections();
    await new Promise<void>((resolve) => server.close(() => resolve()));
    __setSsrfDnsLookupForTesting(null);
    __setSsrfAllowedHostsForTesting(null);
    resetHttpsUpgradeMemory();
  }
});
