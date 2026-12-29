import assert from 'node:assert/strict';
import express from 'express';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { brotliDecompressSync, gunzipSync } from 'node:zlib';
import test from 'node:test';

import { registerCatalogRoutes } from '../src/catalogRoutes.js';

test('catalog JSON endpoints compress large payloads with br/gzip and set Vary: Accept-Encoding', async () => {
  const app = express();
  const points = Array.from({ length: 240 }, (_, index) => ({
    id: `station-${index}`,
    lat: 55.75 + index * 0.01,
    lon: 37.61 + index * 0.01,
    country: 'Russia',
    state: 'Moscow',
    name: `Radio Station ${index} Ambient Jazz`
  }));
  const fakeStations = points.map((p) => ({
    stationuuid: p.id,
    name: p.name,
    url: `https://example.test/${p.id}.mp3`,
    url_resolved: `https://example.test/${p.id}.mp3`,
    homepage: 'https://example.test',
    favicon: '',
    country: p.country,
    countrycode: 'RU',
    state: p.state,
    tags: 'ambient,jazz',
    votes: 100,
    clicktrend: 10,
    clickcount: 1000,
    bitrate: 128,
    codec: 'MP3',
    language: 'russian',
    geo_lat: p.lat,
    geo_long: p.lon
  }));

  registerCatalogRoutes(app, {
    getCatalog: async () => fakeStations,
    withStationProfiles: async (stations) => stations
  });

  const server = createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;

  try {
    const requestRaw = (acceptEncoding: string) =>
      new Promise<{ status: number; headers: Record<string, string | string[] | undefined>; body: Buffer }>((resolve, reject) => {
        import('node:http').then(({ get }) => {
          const req = get(
            `${baseUrl}/catalog/points`,
            { headers: acceptEncoding ? { 'Accept-Encoding': acceptEncoding } : {} },
            (res) => {
              const chunks: Buffer[] = [];
              res.on('data', (chunk: Buffer) => chunks.push(chunk));
              res.on('end', () => {
                resolve({
                  status: res.statusCode ?? 0,
                  headers: res.headers,
                  body: Buffer.concat(chunks)
                });
              });
            }
          );
          req.on('error', reject);
        });
      });

    const plain = await requestRaw('');
    assert.equal(plain.status, 200);
    assert.match(String(plain.headers['content-type']), /application\/json/);
    assert.match(String(plain.headers.vary), /Accept-Encoding/i);
    assert.equal(plain.headers['content-encoding'], undefined);
    assert.equal(JSON.parse(plain.body.toString('utf8')).items.length, points.length);

    const br = await requestRaw('gzip, deflate, br');
    assert.equal(br.status, 200);
    assert.equal(br.headers['content-encoding'], 'br');
    assert.match(String(br.headers['content-type']), /application\/json/);
    assert.match(String(br.headers.vary), /Accept-Encoding/i);
    assert.ok(br.body.byteLength < plain.body.byteLength / 3, `expected br (${br.body.byteLength}) << plain (${plain.body.byteLength})`);
    assert.equal(JSON.parse(brotliDecompressSync(br.body).toString('utf8')).items.length, points.length);

    const gz = await requestRaw('gzip');
    assert.equal(gz.status, 200);
    assert.equal(gz.headers['content-encoding'], 'gzip');
    assert.ok(gz.body.byteLength < plain.body.byteLength / 2, `expected gz (${gz.body.byteLength}) << plain (${plain.body.byteLength})`);
    assert.equal(JSON.parse(gunzipSync(gz.body).toString('utf8')).items.length, points.length);
  } finally {
    server.closeAllConnections();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});
