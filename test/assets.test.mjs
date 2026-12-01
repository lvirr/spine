import assert from 'node:assert/strict';
import { test } from 'node:test';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import net from 'node:net';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { copyCleanSeed } from './clean-state.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

async function freePort() {
  return new Promise((resolve, reject) => {
    const s = net.createServer();
    s.once('error', reject);
    s.listen(0, '127.0.0.1', () => {
      const { port } = s.address();
      s.close(() => resolve(port));
    });
  });
}

async function startServer(t, extraEnv = {}) {
  const port = await freePort();
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'spine-assets-'));
  for (const file of ['server.mjs', 'index.html', 'data.json', 'features.json']) {
    fs.copyFileSync(path.join(ROOT, file), path.join(dir, file));
  }
  copyCleanSeed(ROOT, dir);
  fs.cpSync(path.join(ROOT, 'plugins'), path.join(dir, 'plugins'), { recursive: true });
  const child = spawn(process.execPath, ['server.mjs'], {
    cwd: dir,
    env: { ...process.env, SPINE_PORT: String(port), ...extraEnv },
    stdio: ['ignore', 'pipe', 'pipe']
  });
  t.after(() => {
    child.kill();
    fs.rmSync(dir, { recursive: true, force: true });
  });
  const base = `http://127.0.0.1:${port}`;
  for (let i = 0; i < 50; i++) {
    try {
      const res = await fetch(`${base}/api/members?action=me`);
      if (res.ok) return { base, dir };
    } catch { /* not listening yet */ }
    await new Promise(r => setTimeout(r, 50));
  }
  throw new Error('local server did not start');
}

function upload(base, payload, extraHeaders = {}) {
  return fetch(`${base}/api/assets`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...extraHeaders },
    body: JSON.stringify(payload)
  });
}

test('customer assets round-trip on localhost (upload, list, bytes, meta, delete)', async (t) => {
  const { base, dir } = await startServer(t);
  const bytes = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><text>hi</text></svg>');
  const created = await upload(base, {
    name: 'logo.svg', contentType: 'image/svg+xml', data: bytes.toString('base64')
  });
  assert.equal(created.status, 201);
  const body = await created.json();
  assert.equal(body.ok, true);
  assert.match(body.asset.id, /^as_[a-z0-9]+$/);
  assert.equal(body.asset.name, 'logo.svg');
  assert.equal(body.asset.size, bytes.length);
  assert.equal(body.asset.workspace, 'lucianvirtic_pages');
  assert.equal(body.url, `/api/assets/${body.asset.id}`);

  const listed = await (await fetch(`${base}/api/assets`)).json();
  assert.equal(listed.assets.length, 1);
  assert.equal(listed.assets[0].id, body.asset.id);
  // Local admin (lucianvirtic) with proTier active gets unlimited assets.
  assert.equal(listed.limit, 9999);
  assert.equal(listed.sizeLimit, 50 * 1024 * 1024);
  const other = await (await fetch(`${base}/api/assets?workspace=beta_client`)).json();
  assert.equal(other.assets.length, 0, 'assets are workspace-scoped');

  const downloaded = await fetch(`${base}/api/assets/${body.asset.id}`);
  assert.equal(downloaded.status, 200);
  assert.equal(downloaded.headers.get('content-type'), 'image/svg+xml');
  assert.deepEqual(Buffer.from(await downloaded.arrayBuffer()), bytes);

  const meta = await (await fetch(`${base}/api/assets/${body.asset.id}/meta`)).json();
  assert.equal(meta.asset.name, 'logo.svg');
  assert.equal(meta.asset.size, bytes.length);

  const stored = path.join(dir, '.storage', 'assets', ...body.asset.key.split('/'));
  assert.ok(fs.existsSync(stored), 'bytes written under the local storage directory');

  const removed = await fetch(`${base}/api/assets/${body.asset.id}`, { method: 'DELETE' });
  assert.equal((await removed.json()).deleted, true);
  assert.equal(fs.existsSync(stored), false, 'delete removes the stored object');
  assert.equal((await fetch(`${base}/api/assets/${body.asset.id}`)).status, 404);
});

test('raw byte uploads work and names cannot escape the storage root', async (t) => {
  const { base, dir } = await startServer(t);
  const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3]);
  const res = await fetch(`${base}/api/assets`, {
    method: 'POST',
    headers: { 'content-type': 'image/png', 'x-asset-name': '../../hero.png' },
    body: png
  });
  assert.equal(res.status, 201);
  const { asset } = await res.json();
  assert.equal(asset.name, 'hero.png');
  const stored = path.join(dir, '.storage', 'assets', ...asset.key.split('/'));
  assert.ok(stored.startsWith(path.join(dir, '.storage', 'assets') + path.sep));
  assert.deepEqual(fs.readFileSync(stored), png);

  const bad = await upload(base, { name: 'x.txt', contentType: 'text/plain', data: 'not base64!' });
  assert.equal(bad.status, 400);
  assert.equal((await bad.json()).error, 'invalid_data');
});

test('free tier enforces asset count and size; Pro raises the count limit', async (t) => {
  const { base } = await startServer(t);
  // Simulate a non-admin free member by disabling proTier.
  await fetch(`${base}/api/features/proTier`, {
    method: 'PUT', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ enabled: false })
  });
  const me = await (await fetch(`${base}/api/members?action=me`)).json();
  assert.equal(me.maxAssets, 10);
  assert.equal(me.maxAssetBytes, 5 * 1024 * 1024);

  for (let i = 0; i < 10; i++) {
    const res = await upload(base, { name: `f${i}.txt`, contentType: 'text/plain', data: Buffer.from('x').toString('base64') });
    assert.equal(res.status, 201);
  }
  const refused = await upload(base, { name: 'f11.txt', contentType: 'text/plain', data: Buffer.from('x').toString('base64') });
  assert.equal(refused.status, 403);
  assert.equal((await refused.json()).error, 'asset_limit');

  const oversized = await upload(base, {
    name: 'big.bin', contentType: 'application/octet-stream',
    data: Buffer.alloc(5 * 1024 * 1024 + 1).toString('base64')
  });
  assert.equal(oversized.status, 413);
  assert.equal((await oversized.json()).error, 'asset_too_large');

  // Re-enable proTier: admin becomes Pro with unlimited assets.
  await fetch(`${base}/api/features/proTier`, {
    method: 'PUT', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ enabled: true })
  });
  const proLimits = await (await fetch(`${base}/api/assets`)).json();
  assert.equal(proLimits.limit, 9999);
  const eleventh = await upload(base, { name: 'f11.txt', contentType: 'text/plain', data: Buffer.from('x').toString('base64') });
  assert.equal(eleventh.status, 201);
});

test('asset uploads are protected by the same CSRF check as other mutations', async (t) => {
  const { base } = await startServer(t);
  const res = await upload(base, {
    name: 'evil.txt', contentType: 'text/plain', data: Buffer.from('x').toString('base64')
  }, { origin: 'https://evil.example' });
  assert.equal(res.status, 403);
  assert.equal((await res.json()).error, 'csrf_rejected');
  const listed = await (await fetch(`${base}/api/assets`)).json();
  assert.equal(listed.assets.length, 0);
});
