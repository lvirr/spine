const STATE_KEY = 'spine/state.json';
const CONFIG_KEY = 'spine/features/config.json';
const FEATURE_IDS = ['sliderA11y', 'proTier', 'modalA11y', 'filesModal', 'mailScraper'];
const DEFAULT_FEATURES = Object.fromEntries(FEATURE_IDS.map(id => [id, {
  enabled: true, tier: id === 'proTier' ? 'pro' : 'free', label: id, description: ''
}]));
const SEED_MAIL_INBOX = [{"id":"msg_bv_001","from":"Biovicta Products <ads@biovicta.ro>","to":"Lucian.virtic@gmail.com","subject":"Biovicta product ads — Collagen Glow Serum","date":"2026-11-24T09:12:00.000Z","bodyHtml":"<!doctype html>\n<html lang=\"en\">\n<head><meta charset=\"utf-8\"><title>Biovicta — Collagen Glow Serum</title></head>\n<body style=\"margin:0;background:#f7f3ee;font-family:Arial,sans-serif;color:#26302b;\">\n  <table role=\"presentation\" width=\"100%\" cellpadding=\"0\" cellspacing=\"0\"><tr><td align=\"center\" style=\"padding:32px 12px;\">\n    <table role=\"presentation\" width=\"600\" cellpadding=\"0\" cellspacing=\"0\" style=\"max-width:600px;background:#fff;border-radius:14px;overflow:hidden;\">\n      <tr><td style=\"background:#0d5c46;color:#fff;padding:26px;text-align:center;\"><h1 style=\"margin:0;font-size:30px;\">Collagen Glow Serum</h1><p style=\"margin:8px 0 0;\">Biovicta product ads · new arrival</p></td></tr>\n      <tr><td style=\"padding:26px;\"><p style=\"font-size:16px;line-height:1.5;\">A lightweight daily serum with marine collagen and vitamin C. Made for firm, luminous skin.</p><p style=\"font-size:22px;color:#0d5c46;font-weight:bold;\">129 RON</p><a href=\"https://biovicta.ro/product/collagen-glow\" style=\"display:inline-block;background:#0d5c46;color:#fff;padding:12px 22px;border-radius:999px;text-decoration:none;\">Shop now</a></td></tr>\n    </table>\n  </td></tr></table>\n</body>\n</html>"},{"id":"msg_bv_002","from":"Biovicta Offers <promo@biovicta.ro>","to":"Lucian.virtic@gmail.com","subject":"Biovicta product ads — Matcha Ritual Kit","date":"2026-11-23T14:05:00.000Z","bodyHtml":"<!doctype html>\n<html lang=\"ro\">\n<head><meta charset=\"utf-8\"><title>Biovicta — Matcha Ritual Kit</title></head>\n<body style=\"margin:0;background:#eef5e9;font-family:Arial,sans-serif;color:#1f3324;\">\n  <div style=\"max-width:600px;margin:32px auto;background:#fff;border-radius:16px;padding:28px;\">\n    <h1 style=\"color:#2f7d42;\">Matcha Ritual Kit</h1>\n    <p>Biovicta product ads — ceremonial matcha, bamboo whisk and a ceramic bowl in one box.</p>\n    <p style=\"font-size:24px;color:#2f7d42;font-weight:bold;\">189 RON</p>\n    <a href=\"https://biovicta.ro/product/matcha-ritual\" style=\"background:#2f7d42;color:#fff;padding:12px 20px;border-radius:8px;text-decoration:none;\">Comanda acum</a>\n  </div>\n</body>\n</html>"},{"id":"msg_bv_003","from":"Biovicta News <news@biovicta.ro>","to":"Lucian.virtic@gmail.com","subject":"Biovicta product ads — Weekly digest","date":"2026-11-22T10:00:00.000Z","bodyHtml":"<p>No product template this week.</p>"},{"id":"msg_other_001","from":"Partner <hello@other-domain.com>","to":"Lucian.virtic@gmail.com","subject":"Biovicta product ads — not from Biovicta","date":"2026-11-21T08:00:00.000Z","bodyHtml":"<!doctype html>\n<html lang=\"en\">\n<head><meta charset=\"utf-8\"><title>Biovicta — Collagen Glow Serum</title></head>\n<body style=\"margin:0;background:#f7f3ee;font-family:Arial,sans-serif;color:#26302b;\">\n  <table role=\"presentation\" width=\"100%\" cellpadding=\"0\" cellspacing=\"0\"><tr><td align=\"center\" style=\"padding:32px 12px;\">\n    <table role=\"presentation\" width=\"600\" cellpadding=\"0\" cellspacing=\"0\" style=\"max-width:600px;background:#fff;border-radius:14px;overflow:hidden;\">\n      <tr><td style=\"background:#0d5c46;color:#fff;padding:26px;text-align:center;\"><h1 style=\"margin:0;font-size:30px;\">Collagen Glow Serum</h1><p style=\"margin:8px 0 0;\">Biovicta product ads · new arrival</p></td></tr>\n      <tr><td style=\"padding:26px;\"><p style=\"font-size:16px;line-height:1.5;\">A lightweight daily serum with marine collagen and vitamin C. Made for firm, luminous skin.</p><p style=\"font-size:22px;color:#0d5c46;font-weight:bold;\">129 RON</p><a href=\"https://biovicta.ro/product/collagen-glow\" style=\"display:inline-block;background:#0d5c46;color:#fff;padding:12px 22px;border-radius:999px;text-decoration:none;\">Shop now</a></td></tr>\n    </table>\n  </td></tr></table>\n</body>\n</html>"},{"id":"msg_bv_004","from":"Biovicta News <news@biovicta.ro>","to":"Lucian.virtic@gmail.com","subject":"Weekly newsletter","date":"2026-11-20T10:00:00.000Z","bodyHtml":"<!doctype html><html><body><h1>Biovicta weekly newsletter</h1></body></html>"}];

const APP_FILE_RE = /^(?:app_[a-z0-9_]+(?:\.html|\.md)|[a-z0-9_]+\/app_\d{2}_\d{2}\.html|[a-z0-9_]+\/app\.md|[a-z0-9_]+_app\.(?:html|md))$/;
const SENDER_DOMAIN = 'biovicta.ro';
const MAILBOX = 'Lucian.virtic@gmail.com';
const AD_SUBJECT_RE = /(biovicta|product|produs|promo|oferta|pret|price|\bads?\b|reclam|campaign|\bnou\b|\bnew\b)/i;

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, PUT, PATCH, DELETE, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, x-admin-token',
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
  'X-Frame-Options': 'SAMEORIGIN'
};

function seed() {
  const now = Date.now();
  const ago = h => new Date(now - h * 3600_000).toISOString();
  return {
    active: 'neon_wellness',
    workspaces: [
      { slug: 'neon_wellness', name: 'Neon Wellness' },
      { slug: 'atlas_coffee', name: 'Atlas Coffee' }
    ],
    counters: { booking: 1002, invoice: 1045, draft: 1 },
    bookings: [
      { id: 'bk_1001', workspace: 'neon_wellness', hour: 10, status: 'pending', amount: 120, customerName: 'Neon Wellness', createdAt: ago(1), invoiceId: null },
      { id: 'bk_1002', workspace: 'neon_wellness', hour: 13, status: 'approved', amount: 120, customerName: 'Neon Wellness', createdAt: ago(26), invoiceId: 'inv_1042' },
      { id: 'bk_2001', workspace: 'atlas_coffee', hour: 11, status: 'pending', amount: 90, customerName: 'Atlas Coffee', createdAt: ago(2), invoiceId: null }
    ],
    invoices: [
      { id: 'inv_1042', workspace: 'neon_wellness', number: '#1042', amount: 120, currency: 'RON', status: 'paid', customerName: 'Neon Wellness', createdAt: ago(26), bookingId: 'bk_1002' },
      { id: 'inv_1043', workspace: 'neon_wellness', number: '#1043', amount: 85, currency: 'RON', status: 'unpaid', customerName: 'Neon Wellness', createdAt: ago(50), bookingId: null },
      { id: 'inv_1044', workspace: 'neon_wellness', number: '#1044', amount: 230, currency: 'RON', status: 'paid', customerName: 'Neon Wellness', createdAt: ago(74), bookingId: null },
      { id: 'inv_1045', workspace: 'neon_wellness', number: '#1045', amount: 60, currency: 'RON', status: 'unpaid', customerName: 'Neon Wellness', createdAt: ago(98), bookingId: null },
      { id: 'inv_2041', workspace: 'atlas_coffee', number: '#2041', amount: 90, currency: 'RON', status: 'paid', customerName: 'Atlas Coffee', createdAt: ago(30), bookingId: null }
    ],
    drafts: [
      { id: 'cmp_1', workspace: 'neon_wellness', template: 'Neon Promo', budget: 50, currency: 'RON', days: 'Mon,Wed,Fri', platforms: { instagram: true, meta: true }, appUrl: '', status: 'draft', createdAt: ago(5) }
    ],
    activity: [
      { id: 'ev_1', workspace: 'neon_wellness', agent: 'booki', text: 'Booking created · 10:00 · pending QC', createdAt: ago(1) },
      { id: 'ev_4', workspace: 'neon_wellness', agent: 'marki', text: 'Campaign draft saved · Neon Promo', createdAt: ago(5) },
      { id: 'ev_2', workspace: 'neon_wellness', agent: 'shopi', text: 'Invoice #1042 paid · 120 RON', createdAt: ago(26) },
      { id: 'ev_3', workspace: 'neon_wellness', agent: 'brandi', text: 'App published · Neon Wellness', createdAt: ago(30) },
      { id: 'ev_5', workspace: 'atlas_coffee', agent: 'booki', text: 'Booking created · 11:00 · pending QC', createdAt: ago(2) }
    ],
    apps: [{
      file: 'neon_wellness/app_0001.html', mdFile: 'neon_wellness/app_0001.md',
      customer: 'neon_wellness', brand: 'Neon Wellness', template: 'Brand Store', theme: 'spine',
      ts: Math.floor(now / 1000), source: '# Neon Wellness\n\nSeeded customer app.',
      answers: {}, sections: [], collections: []
    }],
    instagramPosts: [],
    mailInbox: SEED_MAIL_INBOX,
    mailProductLine: [],
    mailTemplates: [],
    memberPlan: 'free'
  };
}

async function saveState(env, state) {
  await env.SPINE.put(STATE_KEY, JSON.stringify(state));
}

async function getState(env) {
  const obj = await env.SPINE.get(STATE_KEY);
  if (obj) {
    const state = await obj.json();
    for (const key of ['apps', 'instagramPosts', 'mailInbox', 'mailProductLine', 'mailTemplates']) {
      if (!Array.isArray(state[key])) state[key] = [];
    }
    return state;
  }
  const state = seed();
  await saveState(env, state);
  return state;
}

async function getConfig(env) {
  const obj = await env.SPINE.get(CONFIG_KEY);
  if (!obj) return { version: 1, features: DEFAULT_FEATURES, updatedAt: null, updatedBy: 'defaults', source: 'default' };
  try {
    const config = await obj.json();
    const features = {};
    for (const id of FEATURE_IDS) features[id] = { ...(DEFAULT_FEATURES[id] || {}), ...((config.features || {})[id] || {}) };
    return { ...config, version: 1, features, source: 'r2' };
  } catch {
    return { version: 1, features: DEFAULT_FEATURES, updatedAt: null, updatedBy: 'defaults', source: 'default' };
  }
}

async function isEnabled(env, id) {
  const config = await getConfig(env);
  return !!(config.features[id] && config.features[id].enabled);
}

async function setFeature(env, id, enabled) {
  const config = await getConfig(env);
  config.features[id] = { ...(config.features[id] || {}), enabled: !!enabled };
  config.updatedAt = new Date().toISOString();
  config.updatedBy = 'spine-backend';
  await env.SPINE.put(CONFIG_KEY, JSON.stringify(config));
  return config;
}

async function memberLimits(env, state) {
  const pro = (await isEnabled(env, 'proTier')) && state.memberPlan === 'pro';
  return {
    plan: pro ? 'pro' : 'free',
    maxBrands: pro ? 10 : 2,
    maxWorkspaces: pro ? 10 : 2,
    priorityPublishing: pro,
    instagramScheduling: pro,
    activityHistory: pro ? 200 : 50
  };
}

function addEvent(state, workspace, agent, text) {
  state.activity.unshift({
    id: `ev_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    workspace, agent, text, createdAt: new Date().toISOString()
  });
  if (state.activity.length > 200) state.activity.length = 200;
}

function slugFile(value) {
  return String(value || '')
    .normalize('NFKD').replace(/[\u0300-\u036f]/g, '')
    .replace(/[^\p{L}\p{N} _-]/gu, '')
    .trim().replace(/[\s-]+/g, '_').toLowerCase().slice(0, 40) || 'brand';
}

function escapeHtml(value) {
  return String(value ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;')
    .replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

function senderAddress(from = '') {
  const match = String(from).match(/<([^>]+)>/);
  return (match ? match[1] : from).trim().toLowerCase();
}

function extractHtmlTemplate(body) {
  const source = String(body || '');
  const start = source.search(/<!doctype\s+html|<html[\s>]/i);
  return start < 0 ? null : source.slice(start);
}

function productName(subject) {
  const parts = String(subject || '').trim().split(/\s*[—–:]\s*/);
  let name = parts.length > 1 ? parts.slice(1).join(' — ') : parts[0];
  name = name.replace(/^(?:biovicta\s+)?(?:product\s+)?(?:ads?|promo|oferta|nou|new)\s*/i, '').trim();
  return name.slice(0, 90) || 'Biovicta product';
}

function scrapeMailbox(state) {
  const products = [], skipped = [], seen = new Set();
  for (const message of state.mailInbox) {
    const id = String(message.id || '').trim();
    if (!id || seen.has(id)) { skipped.push({ id, reason: 'duplicate' }); continue; }
    if (!senderAddress(message.from).endsWith(`@${SENDER_DOMAIN}`)) { skipped.push({ id, reason: 'sender_domain' }); continue; }
    if (!AD_SUBJECT_RE.test(String(message.subject || ''))) { skipped.push({ id, reason: 'subject' }); continue; }
    const html = extractHtmlTemplate(message.bodyHtml || message.body || message.html);
    if (!html) { skipped.push({ id, reason: 'no_html_template' }); continue; }
    seen.add(id);
    products.push({
      id, name: productName(message.subject), subject: String(message.subject || ''),
      sender: String(message.from || ''), date: String(message.date || ''),
      hasHtml: true, html, source: 'mailbox', mailbox: MAILBOX
    });
  }
  return { mailbox: MAILBOX, senderDomain: SENDER_DOMAIN, products, skipped };
}

function publicMailTemplate(template) {
  const { rawHtml, ...rest } = template;
  return { ...rest, hasHtml: true, savedAsIs: true, free: true };
}

function workspaceOf(request, body, state) {
  const url = new URL(request.url);
  const slug = url.searchParams.get('workspace') || body.workspace || state.active;
  return state.workspaces.find(w => w.slug === slug) || null;
}

function json(obj, status = 200, extra = {}) {
  return new Response(JSON.stringify(obj), {
    status,
    headers: { ...CORS, 'Content-Type': 'application/json; charset=utf-8', ...extra }
  });
}

function text(body, status = 200, contentType = 'text/plain; charset=utf-8') {
  return new Response(body, { status, headers: { ...CORS, 'Content-Type': contentType } });
}

async function bodyOf(request) {
  if (!['POST', 'PUT', 'PATCH'].includes(request.method)) return {};
  const raw = await request.text();
  if (!raw) return {};
  try { return JSON.parse(raw); } catch { return {}; }
}

function contentTypeFor(file) {
  if (file.endsWith('.html')) return 'text/html; charset=utf-8';
  if (file.endsWith('.md')) return 'text/markdown; charset=utf-8';
  if (file.endsWith('.svg')) return 'image/svg+xml';
  if (file.endsWith('.png')) return 'image/png';
  if (/\.jpe?g$/i.test(file)) return 'image/jpeg';
  if (file.endsWith('.json')) return 'application/json; charset=utf-8';
  return 'application/octet-stream';
}

function dashboardHtml(state, customer) {
  const apps = state.apps.filter(a => !customer || a.customer === customer || slugFile(a.brand) === customer);
  const rows = apps.length
    ? apps.map(a => `<li><a href="/customers/${encodeURIComponent(a.file)}">${escapeHtml(a.brand)}</a> · ${escapeHtml(a.template || a.theme || 'app')}</li>`).join('')
    : '<li>No published apps yet.</li>';
  return `<!doctype html><html><head><meta charset="utf-8"><title>Spine customer apps</title></head><body style="font-family:Arial,sans-serif;max-width:760px;margin:40px auto;padding:0 16px;"><h1>Spine customer apps</h1><p>Workspace: ${escapeHtml(customer || state.active)}</p><ul>${rows}</ul></body></html>`;
}

// POST /api/feature is a toggle alias for clients that cannot send PUT.
function featureToggleInput(url, body, pathId) {
  const nested = body && body.feature && typeof body.feature === 'object' ? body.feature : {};
  const id = pathId || body.id || body.feature || body.featureId || body.name || nested.id
    || url.searchParams.get('id') || url.searchParams.get('feature');
  let enabled;
  for (const value of [body.enabled, nested.enabled, body.value, body.on]) {
    if (typeof value === 'boolean') { enabled = value; break; }
  }
  if (enabled === undefined) {
    const raw = url.searchParams.get('enabled');
    if (raw === 'true' || raw === '1' || raw === 'on') enabled = true;
    else if (raw === 'false' || raw === '0' || raw === 'off') enabled = false;
  }
  return { id, enabled };
}

async function toggleFeature(request, env, url, body, pathId = null) {
  const { id, enabled } = featureToggleInput(url, body || {}, pathId);
  if (typeof id !== 'string' || !FEATURE_IDS.includes(id)) {
    return json({ ok: false, error: 'unknown_feature' }, 404);
  }
  if (typeof enabled !== 'boolean') {
    return json({ ok: false, error: 'invalid_enabled' }, 400);
  }
  const config = await setFeature(env, id, enabled);
  return json({ ok: true, id, enabled, source: config.source });
}

async function handleApi(request, env, state, url, body) {
  const p = url.pathname;

  if (p === '/api/features' && request.method === 'GET') {
    return json({ ok: true, ...await getConfig(env) });
  }
  if (p.startsWith('/api/features/') && request.method === 'PUT') {
    const id = decodeURIComponent(p.split('/')[3]);
    if (!FEATURE_IDS.includes(id)) return json({ ok: false, error: 'unknown_feature' }, 404);
    if (typeof body.enabled !== 'boolean') return json({ ok: false, error: 'invalid_enabled' }, 400);
    const config = await setFeature(env, id, body.enabled);
    return json({ ok: true, id, enabled: body.enabled, source: config.source });
  }
  if (request.method === 'POST' && (
    p === '/api/feature' || p === '/api/features'
    || p.startsWith('/api/feature/') || p.startsWith('/api/features/')
  )) {
    const pathId = p.startsWith('/api/feature/') || p.startsWith('/api/features/')
      ? decodeURIComponent(p.split('/')[3]) : null;
    return toggleFeature(request, env, url, body, pathId);
  }

  if (p === '/api/workspaces' && request.method === 'GET') {
    return json({ ok: true, workspaces: state.workspaces, active: state.workspaces.find(w => w.slug === state.active) });
  }
  if (p === '/api/workspaces/active' && request.method === 'POST') {
    const ws = state.workspaces.find(w => w.slug === body.slug);
    if (!ws) return json({ ok: false, error: 'unknown_workspace' }, 400);
    state.active = ws.slug;
    addEvent(state, ws.slug, 'brainy', `Workspace switched · ${ws.name}`);
    await saveState(env, state);
    return json({ ok: true, active: ws });
  }

  if (p === '/api/members') {
    const action = url.searchParams.get('action') || 'me';
    const ws = state.workspaces.find(w => w.slug === state.active) || state.workspaces[0];
    const member = { fullName: 'Spine Operator', email: 'operator@spine.moda', customerName: ws.name };
    if (action === 'upgrade' && request.method === 'POST') {
      if (!(await isEnabled(env, 'proTier'))) return json({ ok: false, error: 'feature_disabled' }, 404);
      state.memberPlan = 'pro';
      await saveState(env, state);
      return json({ ok: true, demo: true, member, brandCount: 1, ...await memberLimits(env, state) });
    }
    if (['me', 'login', 'register'].includes(action)) {
      return json({ ok: true, member, brandCount: 1, ...await memberLimits(env, state) });
    }
    if (action === 'logout') return json({ ok: true });
  }

  if (p === '/api/apps' && request.method === 'POST') {
    const customer = body.customer || body.brand || 'Brand';
    const folder = slugFile(customer);
    const brand = slugFile(body.brand || customer);
    const stamp = Date.now().toString(36);
    const file = `app_${brand}_${stamp}.html`;
    const mdFile = `app_${brand}_${stamp}.md`;
    if (!APP_FILE_RE.test(file) || !APP_FILE_RE.test(mdFile)) {
      return json({ ok: false, error: 'invalid_file' }, 400);
    }
    const source = String(body.md || '');
    const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>${escapeHtml(body.brand || customer)}</title></head><body><main><h1>${escapeHtml(body.brand || customer)}</h1><pre style="white-space:pre-wrap">${escapeHtml(source)}</pre></main></body></html>`;
    await Promise.all([
      env.SPINE.put(`customers/${file}`, html, { httpMetadata: { contentType: 'text/html; charset=utf-8' } }),
      env.SPINE.put(`customers/${mdFile}`, source, { httpMetadata: { contentType: 'text/markdown; charset=utf-8' } })
    ]);
    const app = {
      file, mdFile, customer: folder, brand: String(body.brand || customer),
      template: String(body.template || 'default'), theme: String(body.theme || 'spine'),
      ts: Math.floor(Date.now() / 1000), source,
      answers: body.answers || {}, sections: Array.isArray(body.sections) ? body.sections : [],
      collections: Array.isArray(body.collections) ? body.collections : []
    };
    state.apps.unshift(app);
    addEvent(state, folder, 'brandi', `App published · ${app.brand}`);
    await saveState(env, state);
    return json({
      ok: true, file: app.file, mdFile: app.mdFile, source: app.source,
      template: app.template, theme: app.theme, answers: app.answers,
      sections: app.sections, collections: app.collections,
      url: `/customers/${app.file}`, mdUrl: `/customers/${app.mdFile}`
    }, 201);
  }

  if (p === '/api/apps' && request.method === 'GET') {
    const list = url.searchParams.get('list');
    if (list) {
      const customer = slugFile(url.searchParams.get('customer') || '');
      const apps = state.apps
        .filter(a => !customer || slugFile(a.customer) === customer || slugFile(a.brand) === customer)
        .slice().sort((a, b) => (b.ts || 0) - (a.ts || 0))
        .map(({ source, ...rest }) => rest);
      return json({ ok: true, apps });
    }
    const slug = url.searchParams.get('slug') || '';
    if (!APP_FILE_RE.test(slug)) return json({ ok: false, error: 'invalid_slug' }, 400);
    const app = state.apps.find(a => a.file === slug || a.mdFile === slug);
    if (url.searchParams.get('meta') === '1') {
      if (!app) return json({ ok: false, error: 'app_not_found' }, 404);
      return json({
        ok: true, file: app.file, mdFile: app.mdFile, brand: app.brand,
        customer: app.customer, template: app.template, theme: app.theme,
        source: app.source || '', answers: app.answers || {},
        sections: app.sections || [], collections: app.collections || []
      });
    }
    if (app) return text(app.source || '', 200, contentTypeFor(slug));
    const obj = await env.SPINE.get(`customers/${slug}`);
    if (!obj) return json({ ok: false, error: 'app_not_found' }, 404);
    return text(await obj.text(), 200, contentTypeFor(slug));
  }

  if (p === '/api/templates' && request.method === 'GET') {
    const templates = [
      'Bold Portfolio', 'Minimal Agency', 'Warm Cafe', 'Fresh Fitness', 'Elegant Wedding',
      'Tech Startup', 'Organic Store', 'Travel Blog', 'Beauty Studio', 'Education Course', 'Brand Store'
    ].map((name, i) => ({ id: `tpl_${i + 1}`, name, file: `/templates/canva/${slugFile(name)}.html` }));
    return json({ ok: true, templates });
  }

  if (p === '/api/instagram') {
    if (env.ADMIN_TOKEN && request.headers.get('x-admin-token') !== env.ADMIN_TOKEN) {
      return json({ ok: false, error: 'unauthorized' }, 401);
    }
    if (request.method === 'GET') return json({ ok: true, token: true, posts: state.instagramPosts || [] });
    if (request.method === 'POST') {
      const post = {
        id: `ig_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
        ...body, createdAt: new Date().toISOString()
      };
      state.instagramPosts.unshift(post);
      addEvent(state, state.active, 'marki', `Instagram post queued · ${post.type || 'photo'}`);
      await saveState(env, state);
      return json({ ok: true, media_id: post.id, id: post.id });
    }
    if (request.method === 'DELETE') {
      state.instagramPosts = [];
      await saveState(env, state);
      return json({ ok: true });
    }
  }

  const ws = workspaceOf(request, body, state);
  if (!ws) return json({ ok: false, error: 'unknown_workspace' }, 400);

  if (p.startsWith('/api/mail/') && !(await isEnabled(env, 'mailScraper'))) {
    return json({ ok: false, error: 'feature_disabled' }, 404);
  }
  if (p === '/api/mail/scrape' && request.method === 'POST') {
    const result = scrapeMailbox(state);
    state.mailProductLine = result.products;
    addEvent(state, ws.slug, 'brandi', `Biovicta product line scanned · ${result.products.length} products`);
    await saveState(env, state);
    return json({ ok: true, free: true, ...result });
  }
  if (p === '/api/mail/products' && request.method === 'GET') {
    const products = state.mailProductLine.length ? state.mailProductLine : scrapeMailbox(state).products;
    return json({ ok: true, free: true, mailbox: MAILBOX, senderDomain: SENDER_DOMAIN, products });
  }
  if (p === '/api/mail/templates' && request.method === 'GET') {
    return json({
      ok: true, free: true,
      templates: state.mailTemplates
        .filter(t => t.workspace === ws.slug || t.workspace === '*')
        .map(publicMailTemplate)
    });
  }
  if (p === '/api/mail/templates' && request.method === 'POST') {
    const product = state.mailProductLine.find(item => item.id === body.messageId)
      || scrapeMailbox(state).products.find(item => item.id === body.messageId);
    if (!product || !product.html) return json({ ok: false, error: 'product_not_found' }, 404);
    const template = {
      id: `mtpl_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
      workspace: ws.slug, name: product.name, subject: product.subject,
      sourceMailbox: MAILBOX, sender: product.sender, rawHtml: product.html,
      createdAt: new Date().toISOString()
    };
    state.mailTemplates.unshift(template);
    addEvent(state, ws.slug, 'brandi', `Biovicta product template saved as-is · ${template.name}`);
    await saveState(env, state);
    return json({ ok: true, template: publicMailTemplate(template) }, 201);
  }
  if (p.startsWith('/api/mail/templates/') && p.endsWith('/html') && request.method === 'GET') {
    const id = decodeURIComponent(p.split('/')[4]);
    const template = state.mailTemplates.find(t => t.id === id && (t.workspace === ws.slug || t.workspace === '*'));
    if (!template) return json({ ok: false, error: 'template_not_found' }, 404);
    return text(template.rawHtml, 200, 'text/html; charset=utf-8');
  }

  if (p === '/api/bookings' && request.method === 'GET') {
    return json({ ok: true, bookings: state.bookings.filter(b => b.workspace === ws.slug) });
  }
  if (p === '/api/bookings' && request.method === 'POST') {
    const hour = Number(body.hour);
    if (!Number.isInteger(hour) || hour < 9 || hour > 16) return json({ ok: false, error: 'invalid_hour' }, 400);
    const clash = state.bookings.find(b => b.workspace === ws.slug && Number(b.hour) === hour && b.status !== 'cancelled');
    if (clash) return json({ ok: false, error: 'slot_taken', booking: clash }, 409);
    const booking = {
      id: `bk_${++state.counters.booking}`, workspace: ws.slug, hour,
      status: 'pending', amount: Number(body.amount) || 120,
      customerName: ws.name, createdAt: new Date().toISOString(), invoiceId: null
    };
    state.bookings.push(booking);
    addEvent(state, ws.slug, 'booki', `Booking created · ${String(hour).padStart(2, '0')}:00 · pending QC`);
    await saveState(env, state);
    return json({ ok: true, booking }, 201);
  }
  if (p.startsWith('/api/bookings/') && p.endsWith('/approve') && request.method === 'POST') {
    const id = decodeURIComponent(p.split('/')[3]);
    const booking = state.bookings.find(b => b.id === id && b.workspace === ws.slug);
    if (!booking) return json({ ok: false, error: 'booking_not_found' }, 404);
    if (booking.invoiceId) {
      return json({ ok: true, invoice: state.invoices.find(i => i.id === booking.invoiceId), alreadyApproved: true });
    }
    const amount = Number(body.amount) || booking.amount || 120;
    const number = `#${++state.counters.invoice}`;
    const invoice = {
      id: `inv_${state.counters.invoice}`, workspace: ws.slug, number, amount,
      currency: 'RON', status: 'unpaid', customerName: ws.name,
      createdAt: new Date().toISOString(), bookingId: booking.id
    };
    booking.status = 'approved';
    booking.invoiceId = invoice.id;
    booking.amount = amount;
    state.invoices.unshift(invoice);
    addEvent(state, ws.slug, 'booki', `Booking approved · ${String(booking.hour).padStart(2, '0')}:00`);
    addEvent(state, ws.slug, 'shopi', `Invoice ${number} created · ${amount} RON`);
    await saveState(env, state);
    return json({ ok: true, invoice });
  }

  if (p === '/api/invoices' && request.method === 'GET') {
    return json({ ok: true, invoices: state.invoices.filter(i => i.workspace === ws.slug) });
  }
  if (p.startsWith('/api/invoices/') && p.endsWith('/pay') && request.method === 'POST') {
    const id = decodeURIComponent(p.split('/')[3]);
    const invoice = state.invoices.find(i => i.id === id && i.workspace === ws.slug);
    if (!invoice) return json({ ok: false, error: 'invoice_not_found' }, 404);
    invoice.status = 'paid';
    addEvent(state, ws.slug, 'shopi', `Invoice ${invoice.number} paid · ${invoice.amount} RON`);
    await saveState(env, state);
    return json({ ok: true, invoice });
  }

  if (p === '/api/campaigns/drafts' && request.method === 'GET') {
    return json({ ok: true, drafts: state.drafts.filter(d => d.workspace === ws.slug) });
  }
  if (p === '/api/campaigns/drafts' && request.method === 'POST') {
    const draft = {
      id: `cmp_${++state.counters.draft}`, workspace: ws.slug,
      template: body.template || 'Canva Clean', budget: Number(body.budget) || 50,
      currency: body.currency || 'RON', days: body.days || '(not set)',
      platforms: body.platforms || { instagram: true, meta: true },
      appUrl: body.appUrl || '', status: 'draft', createdAt: new Date().toISOString()
    };
    state.drafts.unshift(draft);
    addEvent(state, ws.slug, 'marki', `Campaign draft saved · ${draft.template}`);
    await saveState(env, state);
    return json({ ok: true, draft }, 201);
  }

  if (p === '/api/activity' && request.method === 'GET') {
    const limits = await memberLimits(env, state);
    const events = state.activity
      .filter(e => e.workspace === ws.slug)
      .slice().sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt))
      .slice(0, limits.activityHistory);
    return json({ ok: true, activity: events, limit: limits.activityHistory, plan: limits.plan });
  }

  return json({ ok: false, error: 'not_found' }, 404);
}

async function handleCustomers(request, env, state, url) {
  const p = url.pathname;
  if (p === '/customers/dashboard.html') {
    return text(dashboardHtml(state, url.searchParams.get('customer') || ''), 200, 'text/html; charset=utf-8');
  }
  const file = decodeURIComponent(p.slice('/customers/'.length));
  if (!file || file.includes('..') || file.includes('\\')) return json({ ok: false, error: 'invalid_file' }, 400);
  const obj = await env.SPINE.get(`customers/${file}`);
  if (obj) return text(await obj.text(), 200, contentTypeFor(file));
  const app = state.apps.find(a => a.file === file || a.mdFile === file);
  if (app) return text(app.source || '', 200, contentTypeFor(file));
  return json({ ok: false, error: 'file_not_found' }, 404);
}

export default {
  async fetch(request, env) {
    try {
      const url = new URL(request.url);
      if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });
      const state = await getState(env);
      const body = await bodyOf(request);
      if (url.pathname.startsWith('/api/')) return await handleApi(request, env, state, url, body);
      if (url.pathname.startsWith('/customers/')) return await handleCustomers(request, env, state, url);
      return json({ ok: true, service: 'spine-backend' });
    } catch (err) {
      return json({ ok: false, error: err.message || 'internal_error' }, 500);
    }
  }
};
