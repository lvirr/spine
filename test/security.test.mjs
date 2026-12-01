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
const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');

function extractFunction(source, name) {
  const start = source.indexOf(`function ${name}(`);
  assert.notEqual(start, -1, `missing ${name}()`);
  let i = source.indexOf('{', start);
  let depth = 0;
  for (; i < source.length; i++) {
    if (source[i] === '{') depth++;
    else if (source[i] === '}') {
      depth--;
      if (depth === 0) return source.slice(start, i + 1);
    }
  }
  throw new Error(`unterminated ${name}()`);
}

test('HTML escapers encode attribute-breaking characters', () => {
  const src = [
    extractFunction(html, 'escCard'),
    extractFunction(html, 'escapeHtml'),
    extractFunction(html, 'escapeAttr')
  ].join('\n');
  const { escCard, escapeHtml, escapeAttr } = new Function(
    `${src}\nreturn { escCard, escapeHtml, escapeAttr };`
  )();

  assert.equal(escCard('a" onmouseover="alert(1)'), 'a&quot; onmouseover=&quot;alert(1)');
  assert.equal(escCard("it's <b>&</b>"), 'it&#39;s &lt;b&gt;&amp;&lt;/b&gt;');
  assert.equal(escapeHtml('"\'<>&'), '&quot;&#39;&lt;&gt;&amp;');
  assert.equal(escapeAttr('x" onerror="alert(1)'), 'x&quot; onerror=&quot;alert(1)');
});

test('dynamic URL and filename interpolation uses escaped attributes', () => {
  assert.ok(html.includes('id="appSourcePreviewBtn" title="Source · ${escCard(mdFile)}"'));
  assert.ok(html.includes('id="appRestoreBtn" title="Restore from backup · ${escCard(mdFile)}"'));
  assert.ok(html.includes('<span id="editFile">${escapeHtml(mdFile)}</span>'));
  assert.ok(html.includes('placeholder="Save &amp; publish to create ${escapeAttr(mdFile)}"'));
  assert.ok(html.includes('href="${escapeAttr(dash)}"'));
});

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

test('local server rejects cross-origin mutations and sets defensive headers', async (t) => {
  const port = await freePort();
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'spine-sec-'));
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
  let ready = false;
  for (let i = 0; i < 50; i++) {
    try {
      const res = await fetch(`${base}/`);
      if (res.ok) { ready = true; break; }
    } catch { /* not listening yet */ }
    await new Promise(r => setTimeout(r, 50));
  }
  assert.ok(ready, 'local server did not start');

  const page = await fetch(`${base}/`);
  assert.equal(page.headers.get('x-content-type-options'), 'nosniff');
  assert.equal(page.headers.get('referrer-policy'), 'no-referrer');
  assert.equal(page.headers.get('x-frame-options'), 'SAMEORIGIN');

  const evil = await fetch(`${base}/api/campaigns/drafts`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', origin: 'https://evil.example' },
    body: '{}'
  });
  assert.equal(evil.status, 403);
  assert.deepEqual(await evil.json(), { ok: false, error: 'csrf_rejected' });

  const sameOrigin = await fetch(`${base}/api/campaigns/drafts`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', origin: base },
    body: JSON.stringify({ template: 'Security test' })
  });
  assert.equal(sameOrigin.status, 201);
  assert.equal((await sameOrigin.json()).ok, true);
});
