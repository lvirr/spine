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

async function startServer(t) {
  const port = await freePort();
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'spine-feature-'));
  for (const file of ['server.mjs', 'index.html', 'data.json', 'features.json']) {
    fs.copyFileSync(path.join(ROOT, file), path.join(dir, file));
  }
  copyCleanSeed(ROOT, dir);
  fs.cpSync(path.join(ROOT, 'plugins'), path.join(dir, 'plugins'), { recursive: true });
  const child = spawn(process.execPath, ['server.mjs'], {
    cwd: dir,
    env: { ...process.env, SPINE_PORT: String(port) },
    stdio: ['ignore', 'pipe', 'pipe']
  });
  t.after(() => {
    child.kill();
    fs.rmSync(dir, { recursive: true, force: true });
  });
  const base = `http://127.0.0.1:${port}`;
  for (let i = 0; i < 50; i++) {
    try {
      const res = await fetch(`${base}/api/features`);
      if (res.ok) return base;
    } catch { /* not listening yet */ }
    await new Promise(r => setTimeout(r, 50));
  }
  throw new Error('local server did not start');
}

test('POST /api/feature toggles a feature and is reflected by GET /api/features', async (t) => {
  const base = await startServer(t);
  const res = await fetch(`${base}/api/feature`, {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ id: 'filesModal', enabled: false })
  });
  assert.equal(res.status, 200);
  const result = await res.json();
  assert.equal(result.ok, true);
  assert.equal(result.id, 'filesModal');
  assert.equal(result.enabled, false);
  assert.ok(result.source);

  const after = await (await fetch(`${base}/api/features`)).json();
  assert.equal(after.features.filesModal.enabled, false, 'existing features stay untouched');
  assert.equal(after.features.modalA11y.enabled, true);

  // The original PUT route keeps working.
  const put = await fetch(`${base}/api/features/filesModal`, {
    method: 'PUT', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ enabled: true })
  });
  assert.equal((await put.json()).enabled, true);
});

test('POST /api/feature accepts feature/id in body, path and query', async (t) => {
  const base = await startServer(t);
  const byBody = await fetch(`${base}/api/feature`, {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ feature: 'sliderA11y', enabled: false })
  });
  assert.equal((await byBody.json()).id, 'sliderA11y');

  const byPath = await fetch(`${base}/api/feature/sliderA11y`, {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ enabled: true })
  });
  assert.equal((await byPath.json()).enabled, true);

  const byQuery = await fetch(`${base}/api/feature?id=sliderA11y&enabled=false`, {
    method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}'
  });
  assert.equal((await byQuery.json()).enabled, false);

  const after = await (await fetch(`${base}/api/features`)).json();
  assert.equal(after.features.sliderA11y.enabled, false);
});

test('POST /api/feature validates input and keeps the local CSRF guard', async (t) => {
  const base = await startServer(t);
  const unknown = await fetch(`${base}/api/feature`, {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ id: 'nope', enabled: true })
  });
  assert.equal(unknown.status, 404);
  assert.deepEqual(await unknown.json(), { ok: false, error: 'unknown_feature' });

  const invalid = await fetch(`${base}/api/feature`, {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ id: 'modalA11y', enabled: 'false' })
  });
  assert.equal(invalid.status, 400);
  assert.deepEqual(await invalid.json(), { ok: false, error: 'invalid_enabled' });

  const crossOrigin = await fetch(`${base}/api/feature`, {
    method: 'POST', headers: { 'content-type': 'application/json', origin: 'https://evil.example' },
    body: JSON.stringify({ id: 'modalA11y', enabled: false })
  });
  assert.equal(crossOrigin.status, 403);
  assert.deepEqual(await crossOrigin.json(), { ok: false, error: 'csrf_rejected' });
});
