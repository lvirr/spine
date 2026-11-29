import assert from 'node:assert/strict';
import { test } from 'node:test';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import net from 'node:net';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const seedData = JSON.parse(fs.readFileSync(path.join(ROOT, 'data.json'), 'utf8'));
const expectedHtml = seedData.mailInbox.find(m => m.id === 'msg_bv_001').bodyHtml;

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
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'spine-mail-'));
  for (const file of ['server.mjs', 'index.html', 'data.json', 'features.json']) {
    fs.copyFileSync(path.join(ROOT, file), path.join(dir, file));
  }
  fs.cpSync(path.join(ROOT, 'plugins'), path.join(dir, 'plugins'), { recursive: true });
  const child = spawn(process.execPath, ['server.mjs'], {
    cwd: dir,
    env: { ...process.env, SPINE_PORT: String(port), SPINE_FEATURE_PRO_TIER: '0', ...extraEnv },
    stdio: ['ignore', 'pipe', 'pipe']
  });
  t.after(() => {
    child.kill();
    fs.rmSync(dir, { recursive: true, force: true });
  });
  const base = `http://127.0.0.1:${port}`;
  let ready = false;
  for (let i = 0; i < 50; i++) {
    try {
      const res = await fetch(`${base}/api/members?action=me`);
      if (res.ok) { ready = true; break; }
    } catch { /* not listening yet */ }
    await new Promise(r => setTimeout(r, 50));
  }
  assert.ok(ready, 'local server did not start');
  return base;
}

test('scraper keeps only @biovicta.ro product ads that contain an HTML template', async (t) => {
  const base = await startServer(t);
  const scanned = await (await fetch(`${base}/api/mail/scrape`, {
    method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}'
  })).json();

  assert.equal(scanned.mailbox, 'Lucian.virtic@gmail.com');
  assert.equal(scanned.senderDomain, 'biovicta.ro');
  assert.equal(scanned.free, true);
  assert.equal(scanned.products.length, 2);
  assert.deepEqual(scanned.products.map(p => p.name), ['Collagen Glow Serum', 'Matcha Ritual Kit']);
  const reasons = scanned.skipped.map(s => s.reason);
  assert.ok(reasons.includes('sender_domain'), 'non-Biovicta sender must be skipped');
  assert.ok(reasons.includes('subject'), 'non-ad subject must be skipped');
  assert.ok(reasons.includes('no_html_template'), 'email without HTML template must be skipped');
  assert.equal(scanned.products[0].html, expectedHtml, 'HTML must be stored verbatim');
});

test('saved product template is free, as-is, and served as raw HTML', async (t) => {
  const base = await startServer(t);
  await fetch(`${base}/api/mail/scrape`, {
    method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}'
  });
  const savedRes = await fetch(`${base}/api/mail/templates`, {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ messageId: 'msg_bv_001', workspace: 'neon_wellness' })
  });
  assert.equal(savedRes.status, 201);
  const saved = await savedRes.json();
  assert.equal(saved.template.free, true);
  assert.equal(saved.template.savedAsIs, true);
  assert.equal(saved.template.sourceMailbox, 'Lucian.virtic@gmail.com');
  assert.equal(saved.template.name, 'Collagen Glow Serum');

  const rawRes = await fetch(`${base}/api/mail/templates/${saved.template.id}/html`);
  assert.equal(rawRes.status, 200);
  assert.match(rawRes.headers.get('content-type'), /text\/html/);
  assert.equal(await rawRes.text(), expectedHtml, 'served HTML must be byte-for-byte the email HTML');

  const list = await (await fetch(`${base}/api/mail/templates`)).json();
  assert.equal(list.templates.length, 1);
  assert.equal(list.templates[0].rawHtml, undefined, 'list response should not embed the raw HTML');
});

test('mail scraper can be disabled as a merge flag', async (t) => {
  const base = await startServer(t, { SPINE_FEATURE_MAIL_SCRAPER: '0' });
  const res = await fetch(`${base}/api/mail/products`);
  assert.equal(res.status, 404);
  assert.deepEqual(await res.json(), { ok: false, error: 'feature_disabled' });
});
