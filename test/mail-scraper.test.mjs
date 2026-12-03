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
  copyCleanSeed(ROOT, dir);
  fs.cpSync(path.join(ROOT, 'plugins'), path.join(dir, 'plugins'), { recursive: true });
  // Stub the scraper's outbound fetch so the test does not depend on the live
  // biovicta.ro rate limiter; the fixture mirrors a real product page.
  fs.writeFileSync(path.join(dir, 'biovicta-fixture.html'), `<!doctype html>
<html><head>
<title>Ceai matcha pulbere BIO 100g | Biovicta</title>
<meta property="og:title" content="Ceai matcha pulbere BIO 100g | Biovicta">
<meta property="og:description" content="Ceai matcha eco pulbere, 100g.">
<meta property="og:image" content="https://biovicta.ro/image/cache/catalog/matcha/matcha-ritual-01-1000x1000.jpg">
<meta property="product:price:amount" content="45">
<meta property="product:price:currency" content="RON">
</head><body><div>-15%</div></body></html>`);
  const child = spawn(process.execPath, ['server.mjs'], {
    cwd: dir,
    env: {
      ...process.env, SPINE_PORT: String(port), SPINE_FEATURE_PRO_TIER: '0',
      SPINE_TEST_BIOVICTA_FIXTURE: path.join(dir, 'biovicta-fixture.html'),
      ...extraEnv
    },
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
    body: JSON.stringify({ messageId: 'msg_bv_001', workspace: 'lucianvirtic_pages' })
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
  const listed = list.templates.find(t => t.id === saved.template.id);
  assert.ok(listed, 'newly saved template appears in the list');
  assert.ok(list.templates.length >= 1);
  assert.equal(listed.rawHtml, undefined, 'list response should not embed the raw HTML');
});

test('Market sync scrapes a Biovicta product and local /api/apps publishes it', async (t) => {
  const base = await startServer(t);
  const scraped = await fetch(`${base}/api/products/scrape`, {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ url: 'https://biovicta.ro/products/ceai-matcha-eco-pulbere-100g' })
  });
  assert.equal(scraped.status, 200);
  const product = (await scraped.json()).product;
  assert.match(product.name, /matcha/i);
  assert.match(product.image, /^https:\/\/biovicta\.ro\//);
  assert.ok(product.price > 0);
  assert.ok(product.discount >= 0);

  const rejected = await fetch(`${base}/api/products/scrape`, {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ url: 'https://example.com/products/matcha' })
  });
  assert.equal(rejected.status, 400);

  const published = await fetch(`${base}/api/apps`, {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      customer: 'Alpha Client', brand: 'Alpha Client', md: '# Alpha Client\nHello',
      html: '<!doctype html><html><body><h1>Alpha Client</h1></body></html>',
      template: 'Spine', theme: 'spine', collections: []
    })
  });
  assert.equal(published.status, 200, 'local save & publish must not return 405');
  const app = await published.json();
  assert.equal(app.ok, true);
  const list = await (await fetch(`${base}/api/apps?list=1&customer=alpha_client`)).json();
  assert.ok(list.apps.some(a => a.file === app.file));
  assert.equal((await fetch(`${base}${app.url}`)).status, 200);

  const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  assert.match(html, /id="marketSyncBtn"/);
  assert.match(html, /id="marketProductUrl"/);
  assert.match(html, /addScrapedProductToCollection/);
  assert.match(html, /data-item-public/);
});

test('self-hosted Matcha ad and styled public list are served locally', async (t) => {
  const base = await startServer(t);
  const matcha = await fetch(`${base}/matcha-ritual`);
  assert.equal(matcha.status, 200);
  assert.match(matcha.headers.get('content-type'), /text\/html/);
  const matchaHtml = await matcha.text();
  assert.match(matchaHtml, /Matcha Ritual/);
  assert.match(matchaHtml, /matcha-ritual-01\.png/, 'self-hosted landing page hero image');
  assert.doesNotMatch(matchaHtml, /^\{/, 'must not be JSON');

  // Demo ads are gone from the seed — create one so the styled list has data.
  await fetch(`${base}/api/mail/scrape`, {
    method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}'
  });
  await fetch(`${base}/api/mail/templates`, {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ messageId: 'msg_bv_002', workspace: 'lucianvirtic_pages' })
  });
  const list = await fetch(`${base}/shop/lucianvirtic_pages`);
  const listHtml = await list.text();
  assert.match(listHtml, /<style>/);
  assert.match(listHtml, /\.grid\{/);
  assert.match(listHtml, /class="card"/);
});

test('collection form is simplified and items have edit/delete controls', () => {
  const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  assert.match(html, />ADD</);
  assert.match(html, /Collection Title<\/label>/);
  assert.match(html, /id="shopFormCollapse"/);
  assert.match(html, /data-shop-rename=/);
  assert.match(html, /data-item-del=/);
  assert.ok(!html.includes('id="shopPrice"'), 'price field removed');
  assert.ok(!html.includes('id="shopAffiliate"'), 'affiliate program removed');
  assert.ok(!html.includes('CREATE COLLECTION &amp; PRODUCT PAGE'));
  const card = html.slice(html.indexOf('  const card = (c) => {'), html.indexOf('  const form = `'));
  assert.match(card, /item\$\{count === 1 \? '' : 's'\} in this collection/);
  assert.ok(!card.includes('AFFILIATE'), 'affiliate badge removed from collection title');
  assert.ok(!card.includes('data-shop-open='), 'OPEN button removed from collection card');
  assert.ok(!card.includes('data-shop-copy='), 'COPY button removed from collection card');
  assert.ok(!card.includes('Ceremonial matcha'), 'collection card no longer shows product ad copy');
  assert.ok(!card.includes('${money(c)}'), 'collection card no longer shows price details');
});

test('free members get 1 collection and Pro members get 10', () => {
  const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  const start = html.indexOf('function shopCollectionLimit() {');
  const end = html.indexOf('\n}', start) + 2;
  const source = html.slice(start, end);
  const limitFor = plan => new Function('spineMember', `${source}\nreturn shopCollectionLimit();`)({ plan });
  assert.equal(limitFor('free'), 1, 'spinemoda / lucian.virtic@gmail.com on free gets one collection');
  assert.equal(limitFor('pro'), 10);
  assert.match(html, /brandState\.collections\.length = limit;/);
});

test('local dev renders the existing /shop/<brand>/<slug> product ad page', async (t) => {
  const base = await startServer(t);
  await fetch(`${base}/api/mail/scrape`, {
    method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}'
  });
  const saved = await (await fetch(`${base}/api/mail/templates`, {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ messageId: 'msg_bv_001', workspace: 'lucianvirtic_pages' })
  })).json();
  assert.ok(saved.ad && saved.ad.slug, 'saving an ad returns its shop slug');

  const list = await fetch(`${base}/shop/lucianvirtic_pages`);
  assert.equal(list.status, 200);
  assert.match(await list.text(), new RegExp(`/shop/lucianvirtic_pages/${saved.ad.slug}`));

  const page = await fetch(`${base}/shop/lucianvirtic_pages/${saved.ad.slug}`);
  assert.equal(page.status, 200);
  assert.match(page.headers.get('content-type'), /text\/html/);
  const html = await page.text();
  assert.match(html, /Collagen Glow Serum/);
  assert.match(html, /background-image:linear-gradient/, 'hero image is the page background');
  assert.match(html, /Shop now/);
});

test('inbox API returns the latest 3 unread emails and has its own flag', async (t) => {
  const base = await startServer(t);
  const res = await fetch(`${base}/api/mail/inbox?limit=3`);
  assert.equal(res.status, 200);
  const data = await res.json();
  assert.equal(data.unread, 3);
  assert.equal(data.messages.length, 3);
  assert.match(data.messages[0].from, /@biovicta\.ro/);
  assert.ok(data.messages[0].preview.length > 0);

  const disabled = await startServer(t, { SPINE_FEATURE_INBOX: '0' });
  assert.equal((await fetch(`${disabled}/api/mail/inbox`)).status, 404);
});

test('saved templates are listed for the private shopping list via the existing shop path', () => {
  const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  assert.match(html, /id="marketSyncBtn"/);
  assert.match(html, /ADD TO COLLECTION/);
  assert.ok(!html.includes('id="bioWidget"'), 'Bio-products section removed from Market');
  assert.match(html, /mentioned: \['proTier', 'inbox'\]/);
  assert.ok(!html.includes('/customer/products/'), 'no extra product page route was added');

  const plugin = fs.readFileSync(path.join(ROOT, 'plugins', 'mail-scraper.js'), 'utf8');
  assert.match(plugin, /ctx\.productAdHref/);
  const inbox = fs.readFileSync(path.join(ROOT, 'plugins', 'inbox.js'), 'utf8');
  assert.match(inbox, /id: 'inbox'/);
  assert.match(inbox, /agent-card\[data-agent="spine"\]/);
  assert.match(inbox, /spineApiFetch\('\/api\/mail\/inbox\?limit=3'\)/);
});

test('seeded ads link to live Biovicta product pages, not dead /product/ URLs', () => {
  const html = fs.readFileSync(path.join(ROOT, 'data.json'), 'utf8');
  // /products/ is the live path; the dead links were /product/<name>. A plain
  // includes('biovicta.ro/product/') would also match /products/, so anchor
  // the segment end.
  assert.ok(!/biovicta\.ro\/product\/(?!s)/.test(html), 'old demo product links must be gone');
  assert.ok(html.includes('biovicta.ro/products/colagen-hidrolizat-pulbere'));
  assert.ok(html.includes('biovicta.ro/products/ceai-matcha-eco-pulbere-100g'));
  for (const file of ['worker/index.mjs', 'pages/_worker.js']) {
    const source = fs.readFileSync(path.join(ROOT, file), 'utf8');
    assert.ok(!/biovicta\.ro\/product\/(?!s)/.test(source), `${file} still has a dead product link`);
  }
});

test('mail scraper can be disabled as a merge flag (legacy env still works)', async (t) => {
  const base = await startServer(t, { SPINE_FEATURE_MAIL_SCRAPER: '0' });
  const res = await fetch(`${base}/api/mail/products`);
  assert.equal(res.status, 404);
  assert.deepEqual(await res.json(), { ok: false, error: 'feature_disabled' });
});

test('bio-products toggle gates the mail API and the injected browser config', async (t) => {
  const base = await startServer(t);

  const configScript = await (await fetch(`${base}/plugins/config.js`)).text();
  const config = JSON.parse(configScript.replace(/^window\.SPINE_FEATURE_CONFIG=/, '').replace(/;\s*$/, ''));
  assert.equal(config.features['bio-products'].enabled, true, 'renamed plugin is on by default locally');
  assert.equal(config.features.mailScraper.enabled, true, 'legacy id mirrors the renamed flag');

  const off = await fetch(`${base}/api/features/bio-products`, {
    method: 'PUT', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ enabled: false })
  });
  assert.equal(off.status, 200);
  assert.equal((await off.json()).id, 'bio-products');

  const after = await (await fetch(`${base}/api/features`)).json();
  assert.equal(after.features['bio-products'].enabled, false);
  assert.equal(after.features.mailScraper.enabled, false, 'legacy id stays in sync');
  assert.equal((await fetch(`${base}/api/mail/products`)).status, 404, 'mail API hidden while plugin is off');

  const on = await fetch(`${base}/api/feature`, {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ id: 'mailScraper', enabled: true })
  });
  assert.equal(on.status, 200);
  assert.equal((await on.json()).id, 'bio-products', 'legacy id maps to the renamed plugin');
  assert.equal((await fetch(`${base}/api/mail/products`)).status, 200);
});

test('Market card hosts Add to Collection without the Bio-products section', () => {
  const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  const marketSection = html.slice(html.indexOf('marki: `<div style="border:1px solid rgba(94,231,255,.32)'), html.indexOf('shopi: `<div class="chart-wrap"'));
  assert.ok(!marketSection.includes('bio-widget'), 'Bio-products section was removed');
  assert.match(marketSection, /id="marketSyncBtn"/);
  assert.match(marketSection, /id="marketProductPreview"/);
  assert.match(html, /function shopCollectionLimit\(\)/);
  assert.match(html, /spineMember && spineMember\.plan === 'pro'\) \? 10 : 1/);
  assert.match(html, /brandState\.collections\.length = limit; \/\/ keep only the first\/default collection/);
  assert.match(html, /name: 'BRAND', key: 'brandi'/, 'agent card label is now Brand');

  const plugin = fs.readFileSync(path.join(ROOT, 'plugins', 'mail-scraper.js'), 'utf8');
  assert.match(plugin, /id: 'bio-products'/);
  assert.match(plugin, /featureToggle/);
});
