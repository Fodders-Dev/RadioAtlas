import assert from 'node:assert/strict';
import { once } from 'node:events';
import express from 'express';
import type { AddressInfo } from 'node:net';
import test from 'node:test';
import { registerSharePassportRoutes } from '../src/sharePassportRoutes.js';

const TINY_VALID_PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
  'base64'
);

test('sharePassportRoutes validates PNG magic bytes, stores image in cache, and serves it back', async () => {
  const app = express();
  app.use(express.json({ limit: '5mb' }));
  registerSharePassportRoutes(app, {
    telegramBotToken: '',
    publicBaseUrl: 'https://radioatlas.test'
  });

  const server = app.listen(0, '127.0.0.1');
  try {
    await once(server, 'listening');
    const { port } = server.address() as AddressInfo;
    const baseUrl = `http://127.0.0.1:${port}`;

    const badRes = await fetch(`${baseUrl}/share/passport-image`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ imageBase64: Buffer.from('not-a-png-file-at-all-123456').toString('base64') })
    });
    assert.equal(badRes.status, 400);

    const okRes = await fetch(`${baseUrl}/share/passport-image`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        imageBase64: `data:image/png;base64,${TINY_VALID_PNG.toString('base64')}`,
        caption: 'My RadioAtlas passport'
      })
    });
    assert.equal(okRes.status, 200);
    const data = (await okRes.json()) as { token: string; imageUrl: string; sentToBot: boolean };
    assert.match(data.token, /^[a-f0-9]{32}$/);
    assert.equal(data.imageUrl, `https://radioatlas.test/api/share/passport-card/${data.token}.png`);
    assert.equal(data.sentToBot, false);

    const imgRes = await fetch(`${baseUrl}/share/passport-card/${data.token}.png`);
    assert.equal(imgRes.status, 200);
    assert.equal(imgRes.headers.get('content-type'), 'image/png');
    const fetchedBytes = Buffer.from(await imgRes.arrayBuffer());
    assert.deepEqual(fetchedBytes, TINY_VALID_PNG);

    const missingRes = await fetch(`${baseUrl}/share/passport-card/00000000000000000000000000000000.png`);
    assert.equal(missingRes.status, 404);
  } finally {
    server.closeAllConnections?.();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});

test('sharePassportRoutes enforces per-IP rate limit with 429', async () => {
  const app = express();
  app.use(express.json({ limit: '5mb' }));
  registerSharePassportRoutes(app, {
    telegramBotToken: '',
    publicBaseUrl: 'https://radioatlas.test',
    rateLimitMax: 2,
    rateLimitWindowMs: 60_000
  });

  const server = app.listen(0, '127.0.0.1');
  try {
    await once(server, 'listening');
    const { port } = server.address() as AddressInfo;
    const baseUrl = `http://127.0.0.1:${port}`;
    const body = JSON.stringify({
      imageBase64: `data:image/png;base64,${TINY_VALID_PNG.toString('base64')}`
    });

    const r1 = await fetch(`${baseUrl}/share/passport-image`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body
    });
    const r2 = await fetch(`${baseUrl}/share/passport-image`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body
    });
    const r3 = await fetch(`${baseUrl}/share/passport-image`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body
    });
    assert.equal(r1.status, 200);
    assert.equal(r2.status, 200);
    assert.equal(r3.status, 429);
    assert.deepEqual(await r3.json(), { error: 'too many share requests' });
  } finally {
    server.closeAllConnections?.();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});
