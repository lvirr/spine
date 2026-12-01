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
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'spine-apps-'));
  for (const file of ['server.mjs', 'index.html', 'data.json', 'features.json']) {
    fs.copyFileSync(path.join(ROOT, file), path.join(dir, file));
  }
  copyCleanSeed(ROOT, dir);
  fs.cpSync(path.join(ROOT, 'plugins'), path.join(dir, 'plugins'), { recursive: true });
  fs.cpSync(path.join(ROOT, 'dist', 'templates'), path.join(dir, 'dist', 'templates'), { recursive: true });
  const child = spawn(process.execPath, ['server.mjs'], {
    cwd: dir,
    env: { ...process.env, SPINE_PORT: String(port), SPINE_FEATURE_PRO_TIER: '1' },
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
      if (res.ok) return base;
    } catch { /* not listening yet */ }
    await new Promise(r => setTimeout(r, 50));
  }
  throw new Error('local server did not start');
}

function publish(base, payload) {
  return fetch(`${base}/api/apps`, {
    method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(payload)
  });
}
function payload(overrides = {}) {
  return {
    customer: 'Alpha Client', brand: 'Alpha Client', template: 'Brand Store',
    md: '# My app\n\nFirst version.', html: '<h1>My app</h1>', ...overrides
  };
}

test('BRAND starts empty and shows the registered login with a 1-app free limit', async (t) => {
  const base = await startServer(t);
  const me = await (await fetch(`${base}/api/members?action=me`)).json();
  assert.equal(me.member.fullName, 'lucianvirtic');
  assert.equal(me.member.username, 'lucianvirtic');
  assert.equal(me.member.email, 'lucian.virtic@gmail.com');
  assert.equal(me.usernameEditable, true);
  assert.equal(me.usernameDaysLeft, 15);
  // Pro plan allows up to 10 pages.
  assert.equal(me.maxApps, 10);
  assert.equal(me.appCount, 0);
  const listed = await (await fetch(`${base}/api/apps?list=1`)).json();
  assert.equal(listed.apps.length, 0, 'seeded demo apps are gone');

  const first = await publish(base, payload());
  assert.equal(first.status, 200);
  const created = await first.json();
  assert.equal(created.ok, true);
  assert.equal(created.edited, undefined);
  const after = await (await fetch(`${base}/api/members?action=me`)).json();
  assert.equal(after.appCount, 1);

  const second = await publish(base, payload({ brand: 'Another Brand' }));
  assert.equal(second.status, 200, 'admin is not blocked by page limit');
});

test('admin can create multiple pages and edit in place', async (t) => {
  const base = await startServer(t);
  const first = await (await publish(base, payload())).json();
  const second = await (await publish(base, payload({ brand: 'Second Brand' }))).json();
  assert.equal(second.ok, true);
  assert.notEqual(second.file, first.file);

  const edited = await publish(base, payload({
    slug: first.file, md: '# My app\n\nEdited version.', template: 'Warm Cafe'
  }));
  assert.equal(edited.status, 200);
  const body = await edited.json();
  assert.equal(body.edited, true);
  assert.equal(body.file, first.file, 'editing keeps the same app file');

  const apps = (await (await fetch(`${base}/api/apps?list=1`)).json()).apps;
  assert.equal(apps.length, 2);
  const meta = await (await fetch(`${base}/api/apps?slug=${encodeURIComponent(first.file)}&meta=1`)).json();
  assert.match(meta.source, /Edited version/);

  const others = await (await fetch(`${base}/api/apps?list=1&owner=someone%40example.com`)).json();
  assert.equal(others.apps.length, 0, 'apps are scoped to their owner');
  const mine = await (await fetch(`${base}/api/apps?list=1&owner=lucian.virtic%40gmail.com`)).json();
  assert.equal(mine.apps.length, 2);
});

test('app lists are workspace-scoped, and Pro raises the limit to 10', async (t) => {
  const base = await startServer(t);
  const made = await (await publish(base, payload({ customer: 'Beta Client', brand: 'Alpha Client' }))).json();
  const beta = await (await fetch(`${base}/api/apps?list=1&customer=beta_client`)).json();
  const alpha = await (await fetch(`${base}/api/apps?list=1&customer=alpha_client`)).json();
  assert.equal(beta.apps.length, 1);
  assert.equal(alpha.apps.length, 0, 'brand name must not leak an app into another workspace');

  const upgrade = await fetch(`${base}/api/members?action=upgrade`, {
    method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}'
  });
  // Pro gives up to 10 pages.
  assert.equal((await upgrade.json()).maxApps, 10);
  assert.equal((await publish(base, payload({ slug: made.file }))).status, 200, 'edit still works on Pro');
  assert.equal((await publish(base, payload({ brand: 'Second App' }))).status, 200, 'Pro allows more than one app');
});

test('BRAND markup shows the login and no hardcoded demo customers', () => {
  const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  assert.ok(html.includes('>CREATE PAGES</h4>'));
  assert.ok(html.includes('text-transform:uppercase'));
  assert.ok(!html.includes('class="brand__select"'), 'top customer input box removed');
  assert.ok(!html.includes('>PAGES</label>'), 'PAGES label above dropdown removed');
  assert.ok(html.includes("What's your brand page header ?"));
  assert.ok(html.includes("\${escCard(brand)}'s Store</h4>"));
  assert.ok(html.includes('function memberLogin(member)'));
  assert.ok(!html.includes("{ name:'Neon Wellness', score:92 }"), 'demo customers removed');
  assert.ok(!html.includes("{ name:'Atlas Coffee', score:87 }"), 'demo customers removed');
});

test('registration autofills username from the email prefix and allows one edit in 15 days', async (t) => {
  const base = await startServer(t);
  const reg = await fetch(`${base}/api/members?action=register`, {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ fullName: 'spinemoda', email: 'Lucian.Virtic@Gmail.com', password: 'password123' })
  });
  assert.equal(reg.status, 201);
  const created = await reg.json();
  assert.equal(created.member.username, 'lucianvirtic');
  assert.equal(created.usernameEditable, true);

  const change = await fetch(`${base}/api/members?action=set-username`, {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ username: 'brandnew' })
  });
  assert.equal((await change.json()).member.username, 'brandnew');
  const locked = await fetch(`${base}/api/members?action=set-username`, {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ username: 'anotherone' })
  });
  assert.equal(locked.status, 403);
  assert.equal((await locked.json()).error, 'username_locked');

  const app = await (await publish(base, payload({ brand: 'My Shop' }))).json();
  assert.ok(app.file.startsWith('brandnew/'), 'new pages use the current username');
});

test('pages live at /<username>/<app-name>-<date>-<HHmm> with -backup.html', async (t) => {
  const base = await startServer(t);
  const app = await (await publish(base, payload({ brand: 'Alpha Client Store' }))).json();
  assert.match(app.file, /^lucianvirtic\/alpha-client-store-\d{2}-\d{2}-\d{2}-\d{4}$/);
  assert.equal(app.backupFile, `${app.file}-backup.html`);
  assert.equal(app.url, `/${app.file}`);
  assert.equal(app.backupUrl, `/${app.backupFile}`);
  const page = await fetch(`${base}${app.url}`);
  assert.equal(page.status, 200);
  assert.match(page.headers.get('content-type'), /text\/html/);
  assert.match(await page.text(), /<h1>My app<\/h1>/);
  const backup = await fetch(`${base}${app.backupUrl}`);
  assert.equal(backup.status, 200);
});

test('proTier thumb uses the Pages PRO label and dashboard works at /<username>/', async (t) => {
  const base = await startServer(t);
  const registry = fs.readFileSync(path.join(ROOT, 'plugins', 'registry.js'), 'utf8');
  assert.ok(registry.includes("title.textContent = '1/10 Pages PRO'"));
  assert.ok(!registry.includes('1/10 brands'));

  const app = await (await publish(base, payload({ brand: 'Alpha Client Store' }))).json();
  const dash = await fetch(`${base}/lucianvirtic/dashboard.html`);
  assert.equal(dash.status, 200);
  const body = await dash.text();
  assert.match(body, /lucianvirtic's PAGES/);
  assert.ok(body.includes(app.url), 'dashboard links to the new page URL');
  assert.ok(!body.includes('/customers/'), 'dashboard uses the new routing');
});

test('template previews and theme backgrounds load locally with image content types', async (t) => {
  const base = await startServer(t);
  const svg = await fetch(`${base}/templates/canva/minimal-agency.svg`);
  assert.equal(svg.status, 200);
  assert.match(svg.headers.get('content-type'), /image\/svg\+xml/);
  assert.match(await svg.text(), /<svg/);
  const jpeg = await fetch(`${base}/templates/glow-hex-dragon.jpeg`);
  assert.equal(jpeg.status, 200);
  assert.match(jpeg.headers.get('content-type'), /image\/jpeg/);
  const png = await fetch(`${base}/templates/canva/matcha-ritual-01.png`);
  assert.equal(png.status, 200);
  assert.match(png.headers.get('content-type'), /image\/png/);
  assert.equal((await fetch(`${base}/templates/canva/missing.svg`)).status, 404);
});

test('template slides render H1/H2 mockups, mock images and menu variants', () => {
  const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  assert.ok(html.includes('const TEMPLATE_MOCKUPS'));
  assert.ok(html.includes("'Elegant Wedding':  { h1: 'Elegant Wedding',  h2: 'Event'"));
  assert.ok(html.includes('m-center-menu'));
  assert.ok(html.includes('m-toggle'));
  assert.ok(html.includes('class="m-h1"'));
  assert.ok(html.includes('class="m-h2"'));
  assert.ok(html.includes('matcha-ritual-01.png'));
  assert.ok(html.includes('${templateMockupHtml(t)}'));
});

test('BRAND page list has a per-page Edit Page pencil and a selection-only EDIT PAGE button', () => {
  const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  assert.ok(html.includes('id="brandPreviewBtn" data-preview'));
  assert.ok(html.includes('function updateBrandPreviewBtn(selected)'));
  assert.ok(html.includes("btn.textContent = 'EDIT PAGE'"));
  assert.ok(html.includes("btn.style.display = selected ? '' : 'none';"));
  assert.ok(html.includes('brand__pages-edit') && html.includes('title="Edit Page"'));
  assert.ok(html.includes('bootstrapEdit(file)'));
  assert.ok(html.includes("const BRANDI_MENU = ['QUIZ', 'PAGE', 'CREATOR']"));
  assert.ok(html.includes('updateBrandPreviewBtn(true);'));
  assert.ok(html.includes('updateBrandPreviewBtn(false);'));
});
