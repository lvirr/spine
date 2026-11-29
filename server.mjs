import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  FEATURE_IDS,
  configScript,
  isEnabled,
  listFeatures,
  setFeature
} from './plugins/feature-config.mjs';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const DATA_FILE = path.join(ROOT, 'data.json');
const PAGE_FILE = path.join(ROOT, 'index.html');
const UPSTREAM = 'https://spine.moda';
const PORT = Number(process.env.SPINE_PORT || 8787);
const MAILBOX = process.env.SPINE_MAILBOX || 'Lucian.virtic@gmail.com';
const SENDER_DOMAIN = 'biovicta.ro';
const AD_SUBJECT_RE = /(biovicta|product|produs|promo|oferta|pret|price|\bads?\b|reclam|campaign|\bnou\b|\bnew\b)/i;
const MBOX_PATH = process.env.SPINE_MAIL_MBOX_PATH || '';

function seed() {
  const now = Date.now();
  const ago = h => new Date(now - h * 3600_000).toISOString();
  const workspaces = [
    { slug: 'neon_wellness', name: 'Neon Wellness' },
    { slug: 'atlas_coffee', name: 'Atlas Coffee' }
  ];
  return {
    active: 'neon_wellness',
    workspaces,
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
    mailInbox: [],
    mailProductLine: [],
    mailTemplates: []
  };
}

let data;
try {
  data = JSON.parse(fs.readFileSync(DATA_FILE, 'utf8'));
} catch {
  data = seed();
  fs.writeFileSync(DATA_FILE, JSON.stringify(data, null, 2));
}
const save = () => fs.writeFileSync(DATA_FILE, JSON.stringify(data, null, 2));

// Mail-scraper state migration: older prototypes had no mailbox fields.
let mailStateChanged = false;
for (const key of ['mailInbox', 'mailProductLine', 'mailTemplates']) {
  if (!Array.isArray(data[key])) { data[key] = seed()[key]; mailStateChanged = true; }
}
if (mailStateChanged) save();

// Local prototype only: a demo plan flag, never billing or a live-site change.
// The Pro unit is an on/off plugin; SPINE_FEATURE_PRO_TIER=0 still disables it.
async function memberLimits() {
  const pro = (await isEnabled('proTier')) && data.memberPlan === 'pro';
  return {
    plan: pro ? 'pro' : 'free',
    maxBrands: pro ? 10 : 2,
    maxWorkspaces: pro ? 10 : 2,
    priorityPublishing: pro,
    instagramScheduling: pro,
    activityHistory: pro ? 200 : 50
  };
}

// ---------- Free Biovicta mail scraper (plug-and-play: SPINE_FEATURE_MAIL_SCRAPER=0) ----------
function senderAddress(from = '') {
  const match = String(from).match(/<([^>]+)>/);
  return (match ? match[1] : from).trim().toLowerCase();
}
function isBiovictaSender(from) {
  return senderAddress(from).endsWith(`@${SENDER_DOMAIN}`);
}
function extractHtmlTemplate(body) {
  const source = String(body || '');
  const start = source.search(/<!doctype\s+html|<html[\s>]/i);
  if (start < 0) return null;
  return source.slice(start); // verbatim — never rewritten or sanitized for storage
}
function productName(subject) {
  const cleaned = String(subject || '').trim();
  const parts = cleaned.split(/\s*[—–:]\s*/);
  let name = parts.length > 1 ? parts.slice(1).join(' — ') : cleaned;
  name = name.replace(/^(?:biovicta\s+)?(?:product\s+)?(?:ads?|promo|oferta|nou|new)\s*/i, '').trim();
  return name.slice(0, 90) || 'Biovicta product';
}
function parseMbox(raw) {
  return raw.split(/^From \S+ /m).slice(1).map((chunk, index) => {
    const split = chunk.indexOf('\n\n');
    if (split < 0) return null;
    const head = chunk.slice(0, split);
    const body = chunk.slice(split + 2);
    const header = name => {
      const m = head.match(new RegExp(`^${name}:\\s*(.+)$`, 'im'));
      return m ? m[1].trim() : '';
    };
    return {
      id: header('Message-ID') || `mbox_${index + 1}`,
      from: header('From'), subject: header('Subject'), date: header('Date'),
      bodyHtml: body
    };
  }).filter(Boolean);
}
function messagesInInbox() {
  if (MBOX_PATH && fs.existsSync(MBOX_PATH)) return parseMbox(fs.readFileSync(MBOX_PATH, 'utf8'));
  return data.mailInbox;
}
function scrapeMailbox() {
  const products = [];
  const skipped = [];
  const seen = new Set();
  for (const message of messagesInInbox()) {
    const id = String(message.id || '').trim();
    if (!id || seen.has(id)) { skipped.push({ id, reason: 'duplicate' }); continue; }
    if (!isBiovictaSender(message.from)) { skipped.push({ id, reason: 'sender_domain' }); continue; }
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
function publicMailTemplate(t) {
  const { rawHtml, ...rest } = t;
  return { ...rest, hasHtml: true, savedAsIs: true, free: true };
}

function addEvent(workspace, agent, text) {
  data.activity.unshift({ id: `ev_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`, workspace, agent, text, createdAt: new Date().toISOString() });
  if (data.activity.length > 200) data.activity.length = 200;
}
function workspaceOf(req, body = {}) {
  const url = new URL(req.url, `http://localhost:${PORT}`);
  const slug = url.searchParams.get('workspace') || body.workspace || data.active;
  const found = data.workspaces.find(w => w.slug === slug);
  return found || null;
}
const MUTATING_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);
function securityHeaders() {
  return {
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'no-referrer',
    'X-Frame-Options': 'SAMEORIGIN'
  };
}
function csrfAllowed(req) {
  if (!MUTATING_METHODS.has(req.method)) return true;
  const origin = req.headers.origin;
  if (!origin) return true; // curl/health checks have no browser Origin
  try {
    const expected = new URL(`http://${req.headers.host || `localhost:${PORT}`}`).origin;
    return new URL(origin).origin === expected;
  } catch {
    return false;
  }
}
function sendJson(res, status, obj) {
  const payload = Buffer.from(JSON.stringify(obj));
  res.writeHead(status, { ...securityHeaders(), 'Content-Type': 'application/json; charset=utf-8', 'Content-Length': payload.length });
  res.end(payload);
}
function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on('data', c => {
      size += c.length;
      if (size > 1_000_000) { reject(new Error('body too large')); req.destroy(); return; }
      chunks.push(c);
    });
    req.on('end', () => {
      const raw = Buffer.concat(chunks);
      if (!raw.length) return resolve({ raw, json: {} });
      try { resolve({ raw, json: JSON.parse(raw.toString('utf8')) }); }
      catch { reject(new Error('invalid JSON body')); }
    });
    req.on('error', reject);
  });
}

async function proxy(req, res, url, rawBody = null) {
  const target = `${UPSTREAM}${url.pathname}${url.search}`;
  const headers = {};
  for (const [k, v] of Object.entries(req.headers)) {
    if (['host', 'connection', 'content-length', 'accept-encoding'].includes(k.toLowerCase())) continue;
    headers[k] = Array.isArray(v) ? v.join(', ') : v;
  }
  const init = { method: req.method, headers, redirect: 'follow' };
  if (!['GET', 'HEAD'].includes(req.method) && rawBody && rawBody.length) {
    init.body = rawBody;
  }
  try {
    const upstream = await fetch(target, init);
    const buf = Buffer.from(await upstream.arrayBuffer());
    const out = {};
    for (const [k, v] of Object.entries(upstream.headers)) {
      if (['content-encoding', 'transfer-encoding', 'content-length', 'connection'].includes(k.toLowerCase())) continue;
      out[k] = v;
    }
    for (const [k, v] of Object.entries(securityHeaders())) {
      if (!(k.toLowerCase() in out)) out[k] = v;
    }
    res.writeHead(upstream.status, out);
    res.end(buf);
  } catch (err) {
    sendJson(res, 502, { ok: false, error: 'upstream_unavailable', detail: err.message });
  }
}

// Accept the same toggle through POST /api/feature for clients that only send
// POST mutations. Body may carry { id, enabled } or { feature, enabled }; the id
// can also be a path segment or a query parameter. The PUT contract is unchanged.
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
async function toggleFeature(req, res, url, body, pathId = null) {
  const { id, enabled } = featureToggleInput(url, body || {}, pathId);
  if (typeof id !== 'string' || !FEATURE_IDS.includes(id)) {
    return sendJson(res, 404, { ok: false, error: 'unknown_feature' });
  }
  if (typeof enabled !== 'boolean') {
    return sendJson(res, 400, { ok: false, error: 'invalid_enabled' });
  }
  const config = await setFeature(id, enabled);
  return sendJson(res, 200, { ok: true, id, enabled, source: config.source });
}

async function handleApi(req, res, url, body, rawBody = null) {
  const p = url.pathname;

  // Plugin switches: the browser reads this at boot and operators can flip one
  // unit at a time. Writes are protected by the same local CSRF check as other mutations.
  if (p === '/api/features' && req.method === 'GET') {
    return sendJson(res, 200, { ok: true, ...await listFeatures() });
  }
  if (p.startsWith('/api/features/') && req.method === 'PUT') {
    const id = decodeURIComponent(p.split('/')[3]);
    if (!FEATURE_IDS.includes(id)) return sendJson(res, 404, { ok: false, error: 'unknown_feature' });
    if (typeof body.enabled !== 'boolean') return sendJson(res, 400, { ok: false, error: 'invalid_enabled' });
    const config = await setFeature(id, body.enabled);
    return sendJson(res, 200, { ok: true, id, enabled: body.enabled, source: config.source });
  }
  if (req.method === 'POST' && (
    p === '/api/feature' || p === '/api/features'
    || p.startsWith('/api/feature/') || p.startsWith('/api/features/')
  )) {
    const pathId = p.startsWith('/api/feature/') || p.startsWith('/api/features/')
      ? decodeURIComponent(p.split('/')[3]) : null;
    return toggleFeature(req, res, url, body, pathId);
  }

  if (p === '/api/workspaces' && req.method === 'GET') {
    return sendJson(res, 200, { ok: true, workspaces: data.workspaces, active: data.workspaces.find(w => w.slug === data.active) });
  }
  if (p === '/api/workspaces/active' && req.method === 'POST') {
    const ws = data.workspaces.find(w => w.slug === body.slug);
    if (!ws) return sendJson(res, 400, { ok: false, error: 'unknown_workspace' });
    data.active = ws.slug;
    addEvent(ws.slug, 'brainy', `Workspace switched · ${ws.name}`);
    save();
    return sendJson(res, 200, { ok: true, active: ws });
  }

  if (p === '/api/members') {
    const action = url.searchParams.get('action') || 'me';
    const ws = data.workspaces.find(w => w.slug === data.active) || data.workspaces[0];
    // Demo upgrade path: no payment, no account changes upstream.
    if (action === 'upgrade' && req.method === 'POST') {
      if (!(await isEnabled('proTier'))) return sendJson(res, 404, { ok: false, error: 'feature_disabled' });
      data.memberPlan = 'pro';
      save();
      return sendJson(res, 200, {
        ok: true, demo: true,
        member: { fullName: 'Spine Operator', email: 'operator@spine.moda', customerName: ws.name },
        brandCount: 1, ...await memberLimits()
      });
    }
    if (action === 'me' || action === 'login' || action === 'register') {
      return sendJson(res, 200, {
        ok: true,
        member: { fullName: 'Spine Operator', email: 'operator@spine.moda', customerName: ws.name },
        brandCount: 1, ...await memberLimits()
      });
    }
    if (action === 'logout') return sendJson(res, 200, { ok: true });
  }

  const ws = workspaceOf(req, body);
  if (!ws) return sendJson(res, 400, { ok: false, error: 'unknown_workspace' });

  // Free product-line import: no Pro check, available to every spine.moda user.
  if (p.startsWith('/api/mail/') && !(await isEnabled('mailScraper'))) {
    return sendJson(res, 404, { ok: false, error: 'feature_disabled' });
  }
  if (p === '/api/mail/scrape' && req.method === 'POST') {
    const result = scrapeMailbox();
    data.mailProductLine = result.products;
    addEvent(ws.slug, 'brandi', `Biovicta product line scanned · ${result.products.length} products`);
    save();
    return sendJson(res, 200, { ok: true, free: true, ...result });
  }
  if (p === '/api/mail/products' && req.method === 'GET') {
    const products = data.mailProductLine && data.mailProductLine.length
      ? data.mailProductLine
      : scrapeMailbox().products;
    return sendJson(res, 200, { ok: true, free: true, mailbox: MAILBOX, senderDomain: SENDER_DOMAIN, products });
  }
  if (p === '/api/mail/templates' && req.method === 'GET') {
    const templates = data.mailTemplates
      .filter(t => t.workspace === ws.slug || t.workspace === '*')
      .map(publicMailTemplate);
    return sendJson(res, 200, { ok: true, free: true, templates });
  }
  if (p === '/api/mail/templates' && req.method === 'POST') {
    const product = data.mailProductLine.find(item => item.id === body.messageId)
      || scrapeMailbox().products.find(item => item.id === body.messageId);
    if (!product || !product.html) return sendJson(res, 404, { ok: false, error: 'product_not_found' });
    const template = {
      id: `mtpl_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
      workspace: ws.slug,
      name: product.name,
      subject: product.subject,
      sourceMailbox: MAILBOX,
      sender: product.sender,
      rawHtml: product.html, // stored exactly as received from the email
      createdAt: new Date().toISOString()
    };
    data.mailTemplates.unshift(template);
    addEvent(ws.slug, 'brandi', `Biovicta product template saved as-is · ${template.name}`);
    save();
    return sendJson(res, 201, { ok: true, template: publicMailTemplate(template) });
  }
  if (p.startsWith('/api/mail/templates/') && p.endsWith('/html') && req.method === 'GET') {
    const id = decodeURIComponent(p.split('/')[4]);
    const template = data.mailTemplates.find(t => t.id === id && (t.workspace === ws.slug || t.workspace === '*'));
    if (!template) return sendJson(res, 404, { ok: false, error: 'template_not_found' });
    const payload = Buffer.from(template.rawHtml);
    res.writeHead(200, { ...securityHeaders(), 'Content-Type': 'text/html; charset=utf-8', 'Content-Length': payload.length });
    return res.end(payload);
  }

  if (p === '/api/bookings' && req.method === 'GET') {
    return sendJson(res, 200, { ok: true, bookings: data.bookings.filter(b => b.workspace === ws.slug) });
  }
  if (p === '/api/bookings' && req.method === 'POST') {
    const hour = Number(body.hour);
    if (!Number.isInteger(hour) || hour < 9 || hour > 16) return sendJson(res, 400, { ok: false, error: 'invalid_hour' });
    const clash = data.bookings.find(b => b.workspace === ws.slug && Number(b.hour) === hour && b.status !== 'cancelled');
    if (clash) return sendJson(res, 409, { ok: false, error: 'slot_taken', booking: clash });
    const booking = {
      id: `bk_${++data.counters.booking}`, workspace: ws.slug, hour,
      status: 'pending', amount: Number(body.amount) || 120,
      customerName: ws.name, createdAt: new Date().toISOString(), invoiceId: null
    };
    data.bookings.push(booking);
    addEvent(ws.slug, 'booki', `Booking created · ${String(hour).padStart(2, '0')}:00 · pending QC`);
    save();
    return sendJson(res, 201, { ok: true, booking });
  }
  if (p.startsWith('/api/bookings/') && p.endsWith('/approve') && req.method === 'POST') {
    const id = decodeURIComponent(p.split('/')[3]);
    const booking = data.bookings.find(b => b.id === id && b.workspace === ws.slug);
    if (!booking) return sendJson(res, 404, { ok: false, error: 'booking_not_found' });
    if (booking.invoiceId) {
      const existing = data.invoices.find(i => i.id === booking.invoiceId);
      return sendJson(res, 200, { ok: true, invoice: existing, alreadyApproved: true });
    }
    const amount = Number(body.amount) || booking.amount || 120;
    const number = `#${++data.counters.invoice}`;
    const invoice = {
      id: `inv_${data.counters.invoice}`, workspace: ws.slug, number, amount,
      currency: 'RON', status: 'unpaid', customerName: ws.name,
      createdAt: new Date().toISOString(), bookingId: booking.id
    };
    booking.status = 'approved';
    booking.invoiceId = invoice.id;
    booking.amount = amount;
    data.invoices.unshift(invoice);
    addEvent(ws.slug, 'booki', `Booking approved · ${String(booking.hour).padStart(2, '0')}:00`);
    addEvent(ws.slug, 'shopi', `Invoice ${number} created · ${amount} RON`);
    save();
    return sendJson(res, 200, { ok: true, invoice });
  }

  if (p === '/api/invoices' && req.method === 'GET') {
    return sendJson(res, 200, { ok: true, invoices: data.invoices.filter(i => i.workspace === ws.slug) });
  }
  if (p.startsWith('/api/invoices/') && p.endsWith('/pay') && req.method === 'POST') {
    const id = decodeURIComponent(p.split('/')[3]);
    const invoice = data.invoices.find(i => i.id === id && i.workspace === ws.slug);
    if (!invoice) return sendJson(res, 404, { ok: false, error: 'invoice_not_found' });
    invoice.status = 'paid';
    addEvent(ws.slug, 'shopi', `Invoice ${invoice.number} paid · ${invoice.amount} RON`);
    save();
    return sendJson(res, 200, { ok: true, invoice });
  }

  if (p === '/api/campaigns/drafts' && req.method === 'GET') {
    return sendJson(res, 200, { ok: true, drafts: data.drafts.filter(d => d.workspace === ws.slug) });
  }
  if (p === '/api/campaigns/drafts' && req.method === 'POST') {
    const draft = {
      id: `cmp_${++data.counters.draft}`, workspace: ws.slug,
      template: body.template || 'Canva Clean',
      budget: Number(body.budget) || 50,
      currency: body.currency || 'RON',
      days: body.days || '(not set)',
      platforms: body.platforms || { instagram: true, meta: true },
      appUrl: body.appUrl || '',
      status: 'draft', createdAt: new Date().toISOString()
    };
    data.drafts.unshift(draft);
    addEvent(ws.slug, 'marki', `Campaign draft saved · ${draft.template}`);
    save();
    return sendJson(res, 201, { ok: true, draft });
  }

  if (p === '/api/activity' && req.method === 'GET') {
    const limits = await memberLimits();
    const events = data.activity
      .filter(e => e.workspace === ws.slug)
      .slice()
      .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt))
      .slice(0, limits.activityHistory);
    return sendJson(res, 200, { ok: true, activity: events, limit: limits.activityHistory, plan: limits.plan });
  }

  // Everything else (apps, templates, instagram, ...) still goes to spine.moda.
  return proxy(req, res, url, rawBody);
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://localhost:${PORT}`);
  if (!csrfAllowed(req)) return sendJson(res, 403, { ok: false, error: 'csrf_rejected' });
  try {
    if (url.pathname === '/' || url.pathname === '/index.html') {
      const page = fs.readFileSync(PAGE_FILE);
      res.writeHead(200, { ...securityHeaders(), 'Content-Type': 'text/html; charset=utf-8', 'Content-Length': page.length });
      return res.end(page);
    }
    if (url.pathname === '/plugins/config.js') {
      const js = Buffer.from(await configScript());
      res.writeHead(200, { ...securityHeaders(), 'Content-Type': 'application/javascript; charset=utf-8', 'Content-Length': js.length });
      return res.end(js);
    }
    if (url.pathname.startsWith('/plugins/')) {
      const name = path.basename(url.pathname);
      if (!/^[a-z0-9-]+\.js$/.test(name) || url.pathname !== `/plugins/${name}`) {
        return sendJson(res, 404, { ok: false, error: 'unknown_plugin' });
      }
      const pluginPath = path.join(ROOT, 'plugins', name);
      if (!fs.existsSync(pluginPath)) return sendJson(res, 404, { ok: false, error: 'unknown_plugin' });
      const js = fs.readFileSync(pluginPath);
      res.writeHead(200, { ...securityHeaders(), 'Content-Type': 'application/javascript; charset=utf-8', 'Content-Length': js.length });
      return res.end(js);
    }
    if (url.pathname.startsWith('/api/')) {
      const parsed = ['POST', 'PUT', 'PATCH'].includes(req.method) ? await readBody(req) : null;
      const body = parsed ? parsed.json : {};
      const rawBody = parsed ? parsed.raw : null;
      return await handleApi(req, res, url, body, rawBody);
    }
    return await proxy(req, res, url);
  } catch (err) {
    console.error(err);
    if (!res.headersSent) sendJson(res, 500, { ok: false, error: err.message });
    else res.end();
  }
});

server.listen(PORT, () => console.log(`Spine local dev server: http://localhost:${PORT}`));
