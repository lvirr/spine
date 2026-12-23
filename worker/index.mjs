const STATE_KEY = 'spine/state.json';
const CONFIG_KEY = 'spine/features/config.json';
const FEATURE_IDS = ['sliderA11y', 'proTier', 'modalA11y', 'filesModal', 'bio-products', 'inbox', 'mailScraper'];
const FEATURE_ALIASES = { mailScraper: 'bio-products' };
function canonicalFeatureId(id) {
  return FEATURE_ALIASES[id] || id;
}
const DEFAULT_FEATURES = Object.fromEntries(FEATURE_IDS.map(id => [id, {
  enabled: true, tier: id === 'proTier' ? 'pro' : 'free', label: id, description: ''
}]));
const SEED_MAIL_INBOX = [{"id":"msg_bv_001","from":"Biovicta Products <ads@biovicta.ro>","to":"Lucian.virtic@gmail.com","subject":"Biovicta product ads — Collagen Glow Serum","date":"2026-11-24T09:12:00.000Z","bodyHtml":"<!doctype html>\n<html lang=\"en\">\n<head><meta charset=\"utf-8\"><title>Biovicta — Collagen Glow Serum</title></head>\n<body style=\"margin:0;background:#f7f3ee;font-family:Arial,sans-serif;color:#26302b;\">\n  <table role=\"presentation\" width=\"100%\" cellpadding=\"0\" cellspacing=\"0\"><tr><td align=\"center\" style=\"padding:32px 12px;\">\n    <table role=\"presentation\" width=\"600\" cellpadding=\"0\" cellspacing=\"0\" style=\"max-width:600px;background:#fff;border-radius:14px;overflow:hidden;\">\n      <tr><td style=\"background:#0d5c46;color:#fff;padding:26px;text-align:center;\"><h1 style=\"margin:0;font-size:30px;\">Collagen Glow Serum</h1><p style=\"margin:8px 0 0;\">Biovicta product ads · new arrival</p></td></tr>\n      <tr><td style=\"padding:26px;\"><p style=\"font-size:16px;line-height:1.5;\">A lightweight daily serum with marine collagen and vitamin C. Made for firm, luminous skin.</p><p style=\"font-size:22px;color:#0d5c46;font-weight:bold;\">129 RON</p><a href=\"https://biovicta.ro/products/colagen-hidrolizat-pulbere\" style=\"display:inline-block;background:#0d5c46;color:#fff;padding:12px 22px;border-radius:999px;text-decoration:none;\">Shop now</a></td></tr>\n    </table>\n  </td></tr></table>\n</body>\n</html>"},{"id":"msg_bv_002","from":"Biovicta Offers <promo@biovicta.ro>","to":"Lucian.virtic@gmail.com","subject":"Biovicta product ads — Matcha Ritual Kit","date":"2026-11-23T14:05:00.000Z","bodyHtml":"<!doctype html>\n<html lang=\"ro\">\n<head><meta charset=\"utf-8\"><title>Biovicta — Matcha Ritual Kit</title></head>\n<body style=\"margin:0;background:#eef5e9;font-family:Arial,sans-serif;color:#1f3324;\">\n  <div style=\"max-width:600px;margin:32px auto;background:#fff;border-radius:16px;padding:28px;\">\n    <h1 style=\"color:#2f7d42;\">Matcha Ritual Kit</h1>\n    <p>Biovicta product ads — ceremonial matcha, bamboo whisk and a ceramic bowl in one box.</p>\n    <p style=\"font-size:24px;color:#2f7d42;font-weight:bold;\">189 RON</p>\n    <a href=\"https://biovicta.ro/products/ceai-matcha-eco-pulbere-100g\" style=\"background:#2f7d42;color:#fff;padding:12px 20px;border-radius:8px;text-decoration:none;\">Comanda acum</a>\n  </div>\n</body>\n</html>"},{"id":"msg_bv_003","from":"Biovicta News <news@biovicta.ro>","to":"Lucian.virtic@gmail.com","subject":"Biovicta product ads — Weekly digest","date":"2026-11-22T10:00:00.000Z","bodyHtml":"<p>No product template this week.</p>"},{"id":"msg_other_001","from":"Partner <hello@other-domain.com>","to":"Lucian.virtic@gmail.com","subject":"Biovicta product ads — not from Biovicta","date":"2026-11-21T08:00:00.000Z","bodyHtml":"<!doctype html>\n<html lang=\"en\">\n<head><meta charset=\"utf-8\"><title>Biovicta — Collagen Glow Serum</title></head>\n<body style=\"margin:0;background:#f7f3ee;font-family:Arial,sans-serif;color:#26302b;\">\n  <table role=\"presentation\" width=\"100%\" cellpadding=\"0\" cellspacing=\"0\"><tr><td align=\"center\" style=\"padding:32px 12px;\">\n    <table role=\"presentation\" width=\"600\" cellpadding=\"0\" cellspacing=\"0\" style=\"max-width:600px;background:#fff;border-radius:14px;overflow:hidden;\">\n      <tr><td style=\"background:#0d5c46;color:#fff;padding:26px;text-align:center;\"><h1 style=\"margin:0;font-size:30px;\">Collagen Glow Serum</h1><p style=\"margin:8px 0 0;\">Biovicta product ads · new arrival</p></td></tr>\n      <tr><td style=\"padding:26px;\"><p style=\"font-size:16px;line-height:1.5;\">A lightweight daily serum with marine collagen and vitamin C. Made for firm, luminous skin.</p><p style=\"font-size:22px;color:#0d5c46;font-weight:bold;\">129 RON</p><a href=\"https://biovicta.ro/products/colagen-hidrolizat-pulbere\" style=\"display:inline-block;background:#0d5c46;color:#fff;padding:12px 22px;border-radius:999px;text-decoration:none;\">Shop now</a></td></tr>\n    </table>\n  </td></tr></table>\n</body>\n</html>"},{"id":"msg_bv_004","from":"Biovicta News <news@biovicta.ro>","to":"Lucian.virtic@gmail.com","subject":"Weekly newsletter","date":"2026-11-20T10:00:00.000Z","bodyHtml":"<!doctype html><html><body><h1>Biovicta weekly newsletter</h1></body></html>"}];

const APP_FILE_RE = /^[a-z0-9]+\/[a-z0-9-]+-\d{2}-\d{2}-\d{2}-\d{4}(?:-backup\.html)?$/;
const SENDER_DOMAIN = 'biovicta.ro';
const MAILBOX = 'Lucian.virtic@gmail.com';
// Local demo identity; production would read it from the authenticated session.
// Username = email local part with spaces/punctuation stripped.
const DEMO_MEMBER = { email: 'lucian.virtic@gmail.com', username: 'lucianvirtic' };
function usernameFromEmail(value) {
  return String(value || '').split('@')[0].toLowerCase().replace(/[^a-z0-9]/g, '') || 'user';
}
// Demo clients are gone: every signed-in member gets one personal workspace
// derived from their username (e.g. lucianvirtic -> lucianvirtic_pages).
const LEGACY_WORKSPACE_SLUGS = new Set(['neon_wellness', 'atlas_coffee', 'spinemoda_pages']);
const WORKSPACE_RECORD_KEYS = ['bookings', 'invoices', 'drafts', 'activity', 'apps', 'assets', 'instagramPosts', 'mailTemplates', 'productAds'];
function defaultWorkspace(member) {
  const username = usernameFromEmail(member && (member.username || member.email)) || 'user';
  return { slug: `${username}_pages`, name: `${username}'s Pages` };
}
function defaultWorkspaceSlug(username) {
  return `${usernameFromEmail(username)}_pages`;
}
// Prune legacy demo workspaces and any records that still point at them. Keep
// any existing non-legacy workspace (supports custom admin workspaces like
// "Vance's Spine"); only create the username-derived default when none exists.
function normalizeWorkspaces(state) {
  const def = defaultWorkspace(state.member);
  const removed = new Set(LEGACY_WORKSPACE_SLUGS);
  const keep = [];
  for (const ws of (Array.isArray(state.workspaces) ? state.workspaces : [])) {
    const slug = String((ws && ws.slug) || '');
    if (!ws || LEGACY_WORKSPACE_SLUGS.has(slug)) { if (slug) removed.add(slug); continue; }
    keep.push(ws);
  }
  let changed = !Array.isArray(state.workspaces) || keep.length !== state.workspaces.length;
  state.workspaces = keep;
  if (!keep.length) { keep.push(def); changed = true; }
  if (!keep.some(w => w.slug === state.active)) { state.active = keep[0].slug; changed = true; }
  if (removed.size) {
    for (const key of WORKSPACE_RECORD_KEYS) {
      if (!Array.isArray(state[key])) continue;
      state[key] = state[key].filter(row => row && !removed.has(row.workspace) && !removed.has(row.customer));
    }
    changed = true;
  }
  return changed;
}
// When a member edits their username, carry the personal workspace (and its
// records) over to the new slug instead of stranding data in the old one.
function renameDefaultWorkspace(state, previousUsername) {
  const oldSlug = defaultWorkspaceSlug(previousUsername);
  const next = defaultWorkspace(state.member);
  if (oldSlug && oldSlug !== next.slug) {
    const ws = (state.workspaces || []).find(w => w && w.slug === oldSlug);
    if (ws) {
      ws.slug = next.slug;
      ws.name = next.name;
      if (state.active === oldSlug) state.active = next.slug;
      for (const key of WORKSPACE_RECORD_KEYS) {
        if (!Array.isArray(state[key])) continue;
        state[key].forEach(row => { if (row && row.workspace === oldSlug) row.workspace = next.slug; });
      }
    }
  }
  return normalizeWorkspaces(state);
}
function pageSlug(value) {
  return String(value || 'app').normalize('NFKD').replace(/[\u0300-\u036f]/g, '')
    .toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 48) || 'app';
}
function pageStamp(date = new Date()) {
  const pad = n => String(n).padStart(2, '0');
  return `${String(date.getFullYear()).slice(-2)}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}-${pad(date.getHours())}${pad(date.getMinutes())}`;
}
function usernameRules(member) {
  const created = Date.parse(member.createdAt || new Date().toISOString());
  const daysLeft = Math.max(0, 15 - Math.floor((Date.now() - created) / 86400000));
  return { usernameEditable: !member.usernameEditedAt && daysLeft > 0, usernameDaysLeft: daysLeft };
}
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
  const state = {
    active: '',
    workspaces: [],
    counters: { booking: 1002, invoice: 1045, draft: 1 },
    bookings: [], invoices: [], drafts: [], activity: [],
    apps: [],
    instagramPosts: [],
    mailInbox: SEED_MAIL_INBOX,
    mailProductLine: [],
    mailTemplates: [],
    productAds: [],
    assets: [],
    member: { ...DEMO_MEMBER, createdAt: new Date().toISOString(), usernameEditedAt: null },
    memberPlan: 'free'
  };
  // No demo clients in production either — just the member's own workspace.
  normalizeWorkspaces(state);
  return state;
}

async function saveState(env, state) {
  await env.SPINE.put(STATE_KEY, JSON.stringify(state));
}

async function getState(env) {
  const obj = await env.SPINE.get(STATE_KEY);
  if (obj) {
    const state = await obj.json();
    for (const key of ['apps', 'instagramPosts', 'mailInbox', 'mailProductLine', 'mailTemplates', 'productAds', 'assets']) {
      if (!Array.isArray(state[key])) state[key] = [];
    }
    let stateChanged = false;
    // Meta token used to be queued as a post row (returned by GET, wiped by
    // DELETE of the queue). Move any such row into credentials, out of the queue.
    if (state.instagramPosts.some(row => row && 'token' in row)) {
      const rows = state.instagramPosts.filter(row => row && 'token' in row);
      state.instagramCredentials = state.instagramCredentials || { token: rows[0].token, igUserId: rows[0].igUserId || '', savedAt: rows[0].createdAt || null };
      state.instagramPosts = state.instagramPosts.filter(row => !(row && 'token' in row));
      stateChanged = true;
    }
    if (!state.member || !state.member.username) {
      state.member = { ...DEMO_MEMBER, createdAt: new Date().toISOString(), usernameEditedAt: null };
      stateChanged = true;
    }
    // One-time migration of older R2 state: drop Neon Wellness / Atlas Coffee
    // and their records, then create the member's username-based workspace.
    if (normalizeWorkspaces(state)) stateChanged = true;
    if (stateChanged) await saveState(env, state);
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
    for (const id of FEATURE_IDS) {
      const raw = (config.features || {});
      const incoming = raw[id] || (id === 'mailScraper' ? raw['bio-products'] : raw.mailScraper);
      features[id] = { ...(DEFAULT_FEATURES[id] || {}), ...(incoming || {}) };
    }
    features.mailScraper = { ...features['bio-products'] };
    return { ...config, version: 1, features, source: 'r2' };
  } catch {
    return { version: 1, features: DEFAULT_FEATURES, updatedAt: null, updatedBy: 'defaults', source: 'default' };
  }
}

async function isEnabled(env, id) {
  id = canonicalFeatureId(id);
  const config = await getConfig(env);
  return !!(config.features[id] && config.features[id].enabled);
}

async function setFeature(env, id, enabled) {
  id = canonicalFeatureId(id);
  const config = await getConfig(env);
  config.features[id] = { ...(config.features[id] || {}), enabled: !!enabled };
  config.features.mailScraper = { ...config.features[id] };
  config.updatedAt = new Date().toISOString();
  config.updatedBy = 'spine-backend';
  await env.SPINE.put(CONFIG_KEY, JSON.stringify(config));
  return config;
}

function isLocalAdmin(state) {
  const email = String(state?.member?.email || '').toLowerCase();
  const username = String(state?.member?.username || '').toLowerCase();
  return email === DEMO_MEMBER.email.toLowerCase() || username === DEMO_MEMBER.username.toLowerCase();
}

async function memberLimits(env, state) {
  const pro = (await isEnabled(env, 'proTier')) && (state.memberPlan === 'pro' || isLocalAdmin(state));
  const admin = isLocalAdmin(state);
  return {
    plan: pro ? 'pro' : 'free',
    maxBrands: pro ? 10 : 2,
    maxWorkspaces: pro ? 10 : 2,
    priorityPublishing: pro,
    instagramScheduling: pro,
    activityHistory: pro ? 200 : 50,
    maxApps: pro ? 10 : 1,
    maxAssets: admin && pro ? 9999 : (pro ? 200 : 10),
    maxAssetBytes: pro ? 50 * 1024 * 1024 : 5 * 1024 * 1024
  };
}
function ownedApps(state) {
  const emails = new Set([state.member?.email, DEMO_MEMBER.email].filter(Boolean).map(e => e.toLowerCase()));
  return (state.apps || []).filter(a => emails.has(String(a.owner || '').toLowerCase()));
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
const escHtml = escapeHtml;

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

function productSlug(name) {
  return String(name || 'product').normalize('NFKD').replace(/[\u0300-\u036f]/g, '')
    .toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60) || 'product';
}
function productLinkFromHtml(html) {
  const match = String(html || '').match(/href=["'](https?:\/\/(?:www\.)?biovicta\.ro\/product(?:s)?\/[^"']+)["']/i);
  return match ? match[1] : '';
}

function decodeEntities(s) {
  return String(s || '').replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;/g, "'")
    .replace(/&lt;/g, '<').replace(/&gt;/g, '>').trim();
}
function metaContent(html, key) {
  const encoded = key.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const patterns = [
    new RegExp(`<meta[^>]+(?:property|name)=["']${encoded}["'][^>]+content=["']([^"']+)["']`, 'i'),
    new RegExp(`<meta[^>]+content=["']([^"']+)["'][^>]+(?:property|name)=["']${encoded}["']`, 'i')
  ];
  for (const re of patterns) {
    const match = html.match(re);
    if (match) return decodeEntities(match[1]);
  }
  return '';
}
// Biovicta product scrape. Shared by server.mjs and worker/index.mjs.
// Error codes returned to client: invalid_url, only_biovicta_ro, not_product_url,
// blocked (Cloudflare challenge), rate_limited, product_fetch_failed, product_parse_failed.
const SCRAPE_UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36';
const SCRAPE_TTL_MS = 60 * 60 * 1000;
const scrapeCache = new Map();
function isBiovictaHost(host) { return /(^|\.)biovicta\.ro$/i.test(String(host || '')); }
function absoluteHttps(value, base) {
  if (!value) return '';
  try {
    const u = new URL(String(value).trim(), base);
    if (u.protocol === 'http:') u.protocol = 'https:';
    return u.protocol === 'https:' ? u.toString() : '';
  } catch { return ''; }
}
function jsonLdProduct(html) {
  for (const m of String(html).matchAll(/<script[^>]+application\/ld\+json[^>]*>([\s\S]*?)<\/script>/gi)) {
    let data; try { data = JSON.parse(m[1].trim()); } catch { continue; }
    const nodes = Array.isArray(data) ? data : [data, ...((data && data['@graph']) || [])];
    for (const node of nodes) {
      const type = node && node['@type'];
      if (type === 'Product' || (Array.isArray(type) && type.includes('Product'))) return node;
    }
  }
  return null;
}
function firstProductImage(html, base) {
  for (const m of String(html).matchAll(/<img[^>]+(?:data-src|src)=["']([^"']+\.(?:jpe?g|png|webp)[^"']*)["']/gi)) {
    if (/logo|icon|sprite|placeholder/i.test(m[1])) continue;
    const abs = absoluteHttps(decodeEntities(m[1]), base);
    if (abs) return abs;
  }
  return '';
}
async function scrapeProductPage(rawUrl) {
  let url;
  try { url = new URL(String(rawUrl || '')); } catch { throw new Error('invalid_url'); }
  if (url.protocol !== 'https:' || !isBiovictaHost(url.hostname)) throw new Error('only_biovicta_ro');
  if (!/^\/products?\//i.test(url.pathname)) throw new Error('not_product_url');
  const key = url.toString();
  const hit = scrapeCache.get(key);
  if (hit && Date.now() - hit.at < SCRAPE_TTL_MS) return hit.product;
  const res = await fetch(key, {
    signal: AbortSignal.timeout(10000),
    headers: { 'user-agent': SCRAPE_UA, accept: 'text/html,application/xhtml+xml', 'accept-language': 'ro,en;q=0.8' }
  });
  if (res.status === 429) throw new Error('rate_limited');
  if (res.status === 403 || res.headers?.get('cf-mitigated')) throw new Error('blocked');
  if (!res.ok) throw new Error('product_fetch_failed');
  const html = await res.text();
  const ld = jsonLdProduct(html) || {};
  const offer = Array.isArray(ld.offers) ? (ld.offers[0] || {}) : (ld.offers || {});
  const titleTag = decodeEntities((html.match(/<title[^>]*>([^<]+)<\/title>/i) || [])[1]);
  const title = metaContent(html, 'og:title') || ld.name || titleTag;
  const name = String(title || '').replace(/\s*[|–-]\s*Biovicta.*$/i, '').trim() || 'Biovicta product';
  const description = metaContent(html, 'og:description') || metaContent(html, 'description') || ld.description || '';
  const ldImage = Array.isArray(ld.image) ? ld.image[0] : ld.image;
  const image = absoluteHttps(
    metaContent(html, 'og:image') || metaContent(html, 'twitter:image') || ldImage, url
  ) || firstProductImage(html, url);
  const rawPrice = metaContent(html, 'product:price:amount') || offer.price || '';
  const price = Number(String(rawPrice).replace(',', '.')) || 0;
  const currency = metaContent(html, 'product:price:currency') || offer.priceCurrency || 'RON';
  const discountMatch = html.match(/-(\d{1,2})%/);
  const discount = discountMatch ? Number(discountMatch[1]) : 0;
  const compareAt = discount && price ? Math.round((price / (1 - discount / 100)) * 100) / 100 : price;
  const product = {
    url: key, name, description, image,
    price, compareAt, discount, currency,
    slug: productSlug(name)
  };
  if (!name || name === 'Biovicta product') throw new Error('product_parse_failed');
  scrapeCache.set(key, { at: Date.now(), product });
  return product;
}
const IMG_PROXY_MAX_BYTES = 8 * 1024 * 1024;
// Fetch a Biovicta image server-side so the browser never hotlinks biovicta.ro
// (no Referer leaks, and Cloudflare hotlink rules do not break the preview).
async function fetchProxyImage(rawUrl) {
  let u;
  try { u = new URL(String(rawUrl || '')); } catch { throw new Error('invalid_image_url'); }
  if (u.protocol !== 'https:' || !isBiovictaHost(u.hostname)) throw new Error('image_host_not_allowed');
  const res = await fetch(u.toString(), {
    signal: AbortSignal.timeout(10000),
    headers: { 'user-agent': SCRAPE_UA, accept: 'image/avif,image/webp,image/*,*/*;q=0.8' }
  });
  const type = res.headers.get('content-type') || '';
  if (!res.ok || !/^image\//i.test(type)) throw new Error('image_fetch_failed');
  const buf = new Uint8Array(await res.arrayBuffer());
  if (buf.length > IMG_PROXY_MAX_BYTES) throw new Error('image_too_large');
  return { type, buf };
}

function productAdPage(ad) {
  const hero = String(ad.heroImage || '/templates/canva/matcha-ritual-01.png').replace(/"/g, '%22');
  const name = escapeHtml(ad.name);
  const product = escapeHtml(ad.productUrl || '#');
  const style = `<style>
    .spine-hero{position:relative;min-height:340px;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:10px;text-align:center;padding:24px;overflow:hidden;
      background-image:linear-gradient(rgba(5,1,13,.55),rgba(5,1,13,.72)),url('${hero}');background-size:cover;background-position:center;}
    .spine-hero h1{margin:0;color:#fff;font-size:clamp(2rem,7vw,4rem);font-weight:900;text-shadow:0 4px 18px rgba(0,0,0,.7);}
    .spine-hero p{margin:0;color:#5ee7ff;font-size:.85rem;letter-spacing:.08em;text-transform:uppercase;}
    .spine-hero a.spine-cta{display:inline-block;margin-top:12px;padding:12px 24px;border-radius:999px;background:#5ee7ff;color:#05010d;font-weight:800;text-decoration:none;}
    .spine-private{position:absolute;top:12px;right:14px;font-size:.65rem;letter-spacing:.1em;color:#fff;opacity:.8;}
  </style>`;
  const heroMarkup = `<header class="spine-hero"><span class="spine-private">SPINE · PRIVATE SHOPPING LIST</span><h1>${name}</h1><p>Product ad · @biovicta.ro</p><a class="spine-cta" href="${product}">Shop now</a></header>`;
  let page = String(ad.html || '');
  if (/<head[^>]*>/i.test(page)) page = page.replace(/<head[^>]*>/i, m => m + style);
  else page = style + page;
  if (/<body[^>]*>/i.test(page)) page = page.replace(/<body[^>]*>/i, m => m + heroMarkup);
  else page = heroMarkup + page;
  return page;
}
const SHOP_PAGE_CSS = `
  *{box-sizing:border-box}body{margin:0;background:#05010d;color:#fff;font-family:Inter,system-ui,sans-serif;}
  .hero{position:relative;min-height:260px;display:flex;flex-direction:column;justify-content:flex-end;padding:32px;
    background-image:linear-gradient(rgba(5,1,13,.35),rgba(5,1,13,.92)),url('/templates/canva/matcha-ritual-01.png');background-size:cover;background-position:center;}
  .hero small{color:#5ee7ff;letter-spacing:.14em;text-transform:uppercase;font-weight:800;}
  .hero h1{margin:8px 0 0;font-size:clamp(2rem,6vw,3.6rem);font-weight:900;letter-spacing:-.03em;}
  main{max-width:1080px;margin:0 auto;padding:28px 20px 60px;}
  .grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(220px,1fr));gap:16px;}
  .card{display:block;text-decoration:none;color:inherit;border:1px solid rgba(180,107,255,.3);border-radius:14px;overflow:hidden;background:rgba(255,255,255,.03);transition:transform .2s,border-color .2s;}
  .card:hover{transform:translateY(-3px);border-color:#5ee7ff;}
  .card__img{height:150px;background:center/cover no-repeat rgba(94,231,255,.08);}
  .card__body{padding:12px 14px;display:flex;flex-direction:column;gap:4px;}
  .card__body span{font-size:.75rem;color:#5ee7ff;}
  .empty{color:#9b8ab8;line-height:1.6;}
`;
function shopShell({ title, label, heading, heroImage, body }) {
  const heroStyle = heroImage
    ? ` style="background-image:linear-gradient(rgba(5,1,13,.35),rgba(5,1,13,.92)),url('${escHtml(heroImage)}')"`
    : '';
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${escHtml(title)}</title><style>${SHOP_PAGE_CSS}</style></head>
<body><header class="hero"${heroStyle}><small>${escHtml(label)}</small><h1>${escHtml(heading)}</h1></header>
<main>${body}</main></body></html>`;
}
function shopCardGrid(entries) {
  if (!entries.length) return '<p class="empty">Nothing here yet.</p>';
  return `<div class="grid">${entries.map(e => `<a class="card" href="${escHtml(e.href)}">
        <div class="card__img"${e.heroImage ? ` style="background-image:url('${escHtml(e.heroImage)}')"` : ''}></div>
        <div class="card__body"><strong>${escHtml(e.name)}</strong><span>${escHtml(e.meta || 'View →')}</span></div>
      </a>`).join('')}</div>`;
}
function appFolderOf(file) {
  return String(file || '').split('/')[1]?.replace(/-\d{2}-\d{2}-\d{2}-\d{4}(?:-backup\.html)?$/, '') || '';
}
function brandAppFor(state, brand) {
  const wanted = pageSlug(brand);
  return (state.apps || [])
    .filter(a => appFolderOf(a.file) === wanted)
    .sort((a, b) => (b.ts || 0) - (a.ts || 0))[0] || null;
}
// Collections belong to the customer, not to a single published page. A brand
// can be re-published as a new page (or a different template), so read the
// collections from every page in the same workspace and keep the richest copy
// of each collection. This is what makes an older collection show up after a
// fresh page is created.
function collectionsForBrand(state, brand) {
  const app = brandAppFor(state, brand);
  const customer = app ? app.customer : '';
  const wanted = pageSlug(brand);
  const pages = (state.apps || []).filter(a =>
    appFolderOf(a.file) === wanted || (customer && a.customer === customer));
  const byKey = new Map();
  for (const page of pages) {
    for (const c of (Array.isArray(page.collections) ? page.collections : [])) {
      const key = c.id || c.slug || c.name;
      if (!key) continue;
      const count = Array.isArray(c.items) ? c.items.length : 0;
      const previous = byKey.get(key);
      const previousCount = previous && Array.isArray(previous.items) ? previous.items.length : 0;
      if (!previous || count > previousCount) byKey.set(key, c);
    }
  }
  return [...byKey.values()];
}
function shopMoney(product) {
  const n = Number(product && product.price) || 0;
  const cur = String((product && product.currency) || 'RON').toUpperCase();
  return (cur === 'EUR' ? '€' : cur === 'USD' ? '$' : cur + ' ') + n.toFixed(2);
}
function shopListPage(brand, entries) {
  const cards = entries.length
    ? shopCardGrid(entries)
    : '<p class="empty">No collections or saved product ads yet. Add a product from Brandi Creator or the Market agent.</p>';
  return shopShell({ title: `${brand} · collections`, label: 'Spine · collections', heading: brand, body: cards });
}
function shopCollectionPage(brand, collection) {
  const items = (Array.isArray(collection.items) ? collection.items : []).filter(it => it && it.public === true);
  const entries = items.map(it => ({
    href: `/shop/${encodeURIComponent(brand)}/${encodeURIComponent(it.slug || productSlug(it.name))}`,
    name: it.name,
    heroImage: it.image,
    meta: (Number(it.price) ? shopMoney(it) : 'View product') + ((String(it.slug || productSlug(it.name)) === 'matcha-ritual' || /matcha ritual/i.test(String(it.name || ''))) ? ' · 5% reducere pentru prima comanda' : (it.discount ? ` · -${Number(it.discount)}%` : ''))
  }));
  const intro = collection.description
    ? `<p class="empty" style="color:#cbbde0;margin:0 0 18px;">${escHtml(collection.description)}</p>` : '';
  const body = entries.length ? intro + shopCardGrid(entries) : intro + '<p class="empty">No public products in this collection yet.</p>';
  return shopShell({ title: `${collection.name} · ${brand}`, label: 'Spine · collection', heading: collection.name, heroImage: collection.image, body });
}
function shopProductPage(brand, item) {
  const slug = String(item.slug || productSlug(item.name || '') || '').toLowerCase();
  const firstOrderOnly = slug === 'matcha-ritual' || /matcha ritual/i.test(String(item.name || ''));
  const compareAt = !firstOrderOnly && Number(item.compareAt) > Number(item.price)
    ? ` <s style="opacity:.5;font-size:1rem;font-weight:400;">${escHtml(shopMoney({ ...item, price: item.compareAt }))}</s>`
    : '';
  const firstOrder = firstOrderOnly
    ? '<div style="margin-top:6px;font-size:.92rem;font-weight:700;color:#c8f08a;">reducere 5% pentru prima comanda</div>'
    : '';
  const price = Number(item.price)
    ? `<div style="font-size:1.6rem;font-weight:900;color:#5ee7ff;">${escHtml(shopMoney(item))}${compareAt}</div>${firstOrder}` : '';
  const desc = item.description ? `<p style="line-height:1.6;color:#cbbde0;">${escHtml(item.description)}</p>` : '';
  const buy = item.url
    ? `<a href="${escHtml(item.url)}" style="display:inline-block;padding:14px 30px;margin-top:10px;font-weight:900;color:#05010d;background:#5ee7ff;border-radius:999px;text-decoration:none;">Shop now</a>` : '';
  return shopShell({ title: `${item.name} · ${brand}`, label: 'Spine · product', heading: item.name, heroImage: item.image, body: `<div style="max-width:640px;margin:0 auto;">${desc}${price}${buy}</div>` });
}
function matchaRitualPage() {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Matcha Ritual · Spine public ad</title>
<style>
  *{box-sizing:border-box}body{margin:0;background:#0b0f0a;color:#f4f7f1;font-family:Inter,system-ui,sans-serif;}
  .hero{position:relative;min-height:100vh;display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center;padding:24px;
    background-image:linear-gradient(rgba(5,1,13,.38),rgba(5,1,13,.82)),url('/templates/canva/matcha-ritual-01.png');background-size:cover;background-position:center;}
  .hero small{color:#c8f08a;letter-spacing:.2em;text-transform:uppercase;font-size:.8rem;}
  .hero h1{font-size:clamp(2.6rem,9vw,6rem);margin:12px 0;font-weight:900;letter-spacing:-.04em;text-shadow:0 6px 30px rgba(0,0,0,.8);}
  .hero p{max-width:640px;font-size:1.05rem;line-height:1.6;color:#e6f0dc;}
  .price{font-size:1.8rem;font-weight:900;color:#c8f08a;margin:14px 0;}
  .cta{display:inline-block;margin-top:16px;padding:14px 32px;border-radius:999px;background:#c8f08a;color:#0b0f0a;font-weight:900;text-decoration:none;}
  footer{padding:22px;text-align:center;font-size:.75rem;opacity:.6;}
</style></head>
<body><header class="hero"><small>Spine · self-hosted product ad</small><h1>Matcha Ritual</h1>
<p>Ceremonial matcha, bamboo whisk and a ceramic bowl in one box. A calm daily ritual, sourced from certified organic farms.</p>
<div class="price">189 RON</div>
<div style="margin-top:6px;font-size:.92rem;font-weight:700;color:#c8f08a;">reducere 5% pentru prima comanda</div>
<a class="cta" href="https://biovicta.ro/products/ceai-matcha-eco-pulbere-100g">Shop now</a></header>
<footer>Public ad template · hosted by Spine · @biovicta.ro</footer></body></html>`;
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

// Customer assets use the same API contract as the local server, but bytes live
// in the R2 bucket bound as SPINE. No per-seat cost, no egress charges.
const ASSET_ID_RE = /^as_[a-z0-9]{8,20}$/;
function safeAssetName(value) {
  const base = String(value || 'asset').replace(/\\/g, '/').split('/').pop() || 'asset';
  return base.normalize('NFKD').replace(/[\u0300-\u036f]/g, '')
    .toLowerCase().replace(/[^a-z0-9._-]/g, '_').replace(/^\.+/, '').slice(0, 80) || 'asset';
}
function assetKey(workspace, id, name) {
  return `customers/${slugFile(workspace)}/assets/${id}/${safeAssetName(name)}`;
}
function publicAsset(a) {
  return {
    id: a.id, workspace: a.workspace, name: a.name, key: a.key,
    contentType: a.contentType, size: a.size, createdAt: a.createdAt,
    url: `/api/assets/${a.id}`
  };
}
function decodeBase64(input) {
  const binary = atob(String(input));
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

function dashboardHtml(state, customer) {
  const apps = state.apps.filter(a => !customer || a.customer === customer || slugFile(a.brand) === customer);
  const rows = apps.length
    ? apps.map(a => `<li><a href="${escapeHtml(a.url || '/' + a.file)}">${escapeHtml(a.brand)}</a> · ${escapeHtml(a.template || a.theme || 'app')}</li>`).join('')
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
  const { id: rawId, enabled } = featureToggleInput(url, body || {}, pathId);
  const id = canonicalFeatureId(rawId);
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
    const id = canonicalFeatureId(decodeURIComponent(p.split('/')[3]));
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

  // Customer assets: bytes in R2, metadata in the shared state object.
  if (p === '/api/assets' && request.method === 'GET') {
    const limits = await memberLimits(env, state);
    const workspace = url.searchParams.get('workspace')
      ? slugFile(url.searchParams.get('workspace')) : state.active;
    const assets = (state.assets || []).filter(a => a.workspace === workspace).map(publicAsset);
    return json({ ok: true, assets, plan: limits.plan, limit: limits.maxAssets, sizeLimit: limits.maxAssetBytes });
  }
  if (p === '/api/assets' && request.method === 'POST') {
    const payload = body && typeof body === 'object' ? body : {};
    const name = String(payload.name || 'asset');
    const contentType = String(payload.contentType || 'application/octet-stream');
    const encoded = String(payload.data || '');
    if (!encoded || !/^[A-Za-z0-9+/]+={0,2}$/.test(encoded) || encoded.length % 4 === 1) {
      return json({ ok: false, error: 'invalid_data' }, 400);
    }
    const bytes = decodeBase64(encoded);
    if (!bytes.length) return json({ ok: false, error: 'empty_asset' }, 400);
    if (!/^[a-z0-9!#$&^_.+-]+\/[a-z0-9!#$&^_.+-]+(?:;\s*charset=[a-z0-9-]+)?$/i.test(contentType)) {
      return json({ ok: false, error: 'invalid_content_type' }, 400);
    }
    const limits = await memberLimits(env, state);
    if (bytes.length > limits.maxAssetBytes) {
      return json({ ok: false, error: 'asset_too_large', limit: limits.maxAssetBytes }, 413);
    }
    const workspace = payload.workspace ? slugFile(payload.workspace) : state.active;
    if (!state.workspaces.some(w => w.slug === workspace)) {
      return json({ ok: false, error: 'unknown_workspace' }, 400);
    }
    if ((state.assets || []).filter(a => a.workspace === workspace).length >= limits.maxAssets) {
      return json({ ok: false, error: 'asset_limit', limit: limits.maxAssets }, 403);
    }
    const id = `as_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
    const key = assetKey(workspace, id, name);
    await env.SPINE.put(key, bytes, { httpMetadata: { contentType } });
    const asset = {
      id, workspace, name: safeAssetName(name), key, contentType,
      size: bytes.length, createdAt: new Date().toISOString()
    };
    state.assets.unshift(asset);
    addEvent(state, workspace, 'brandi', `Asset uploaded · ${asset.name}`);
    await saveState(env, state);
    return json({ ok: true, asset: publicAsset(asset), url: `/api/assets/${id}` }, 201);
  }
  if (p.startsWith('/api/assets/') && request.method === 'GET') {
    const rest = decodeURIComponent(p.slice('/api/assets/'.length));
    const metaOnly = rest.endsWith('/meta');
    const id = metaOnly ? rest.slice(0, -5) : rest;
    if (!ASSET_ID_RE.test(id)) return json({ ok: false, error: 'asset_not_found' }, 404);
    const asset = (state.assets || []).find(a => a.id === id);
    if (!asset) return json({ ok: false, error: 'asset_not_found' }, 404);
    if (metaOnly) return json({ ok: true, asset: publicAsset(asset) });
    const obj = await env.SPINE.get(asset.key);
    if (!obj) return json({ ok: false, error: 'asset_missing' }, 404);
    const disposition = /^(?:text\/html|application\/xhtml\+xml)/i.test(asset.contentType)
      ? { 'Content-Disposition': `attachment; filename="${asset.name.replace(/"/g, '')}"` } : {};
    return new Response(await obj.arrayBuffer(), {
      headers: { ...CORS, 'Content-Type': asset.contentType, 'Cache-Control': 'private, max-age=3600', ...disposition }
    });
  }
  if (p.startsWith('/api/assets/') && request.method === 'DELETE') {
    const id = decodeURIComponent(p.slice('/api/assets/'.length));
    if (!ASSET_ID_RE.test(id)) return json({ ok: false, error: 'asset_not_found' }, 404);
    const index = (state.assets || []).findIndex(a => a.id === id);
    if (index < 0) return json({ ok: false, error: 'asset_not_found' }, 404);
    const [asset] = state.assets.splice(index, 1);
    await env.SPINE.delete(asset.key);
    addEvent(state, asset.workspace, 'brandi', `Asset deleted · ${asset.name}`);
    await saveState(env, state);
    return json({ ok: true, deleted: true, id });
  }

  if (p === '/api/workspaces' && request.method === 'GET') {
    return json({ ok: true, workspaces: state.workspaces, active: state.workspaces.find(w => w.slug === state.active) });
  }
  if (p === '/api/workspaces/active' && request.method === 'POST') {
    const ws = state.workspaces.find(w => w.slug === body.slug);
    if (!ws) return json({ ok: false, error: 'unknown_workspace' }, 400);
    state.active = ws.slug;
    addEvent(state, ws.slug, 'spine', `Workspace switched · ${ws.name}`);
    await saveState(env, state);
    return json({ ok: true, active: ws });
  }

  if (p === '/api/members') {
    const action = url.searchParams.get('action') || 'me';
    const ws = state.workspaces.find(w => w.slug === state.active) || state.workspaces[0];
    const publicMember = () => ({
      ...state.member, fullName: state.member.username, customerName: ws.name,
      ...usernameRules(state.member)
    });
    const memberPayload = async extra => ({
      ok: true, ...extra, member: publicMember(),
      ...usernameRules(state.member),
      brandCount: 1, appCount: ownedApps(state).length, ...await memberLimits(env, state)
    });
    if (action === 'register' && request.method === 'POST') {
      const email = String(body.email || '').trim().toLowerCase();
      if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return json({ ok: false, error: 'invalid_email' }, 400);
      const username = usernameFromEmail(body.username || email);
      if (!/^[a-z0-9]{3,24}$/.test(username)) return json({ ok: false, error: 'invalid_username' }, 400);
      const previousUsername = state.member && state.member.username;
      state.member = { email, username, createdAt: new Date().toISOString(), usernameEditedAt: null };
      renameDefaultWorkspace(state, previousUsername);
      await saveState(env, state);
      return json(await memberPayload({ demo: true }), 201);
    }
    if (action === 'login' && request.method === 'POST') {
      const raw = String(body.identifier || body.email || body.username || '').trim().toLowerCase();
      if (!raw) return json({ ok: false, error: 'invalid_email' }, 400);
      const isEmail = raw.includes('@');
      const email = isEmail ? raw : `${usernameFromEmail(raw)}@spine.local`;
      if (isEmail && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return json({ ok: false, error: 'invalid_email' }, 400);
      const username = usernameFromEmail(isEmail ? (body.username || raw) : raw);
      if (!/^[a-z0-9]{3,24}$/.test(username)) return json({ ok: false, error: 'invalid_username' }, 400);
      const previousUsername = state.member && state.member.username;
      const same = state.member && (String(state.member.email || '').toLowerCase() === email
        || String(state.member.username || '').toLowerCase() === username);
      state.member = {
        ...(same ? state.member : {}),
        email,
        username,
        createdAt: same ? (state.member.createdAt || new Date().toISOString()) : new Date().toISOString(),
        usernameEditedAt: same ? (state.member.usernameEditedAt || null) : null
      };
      renameDefaultWorkspace(state, previousUsername);
      await saveState(env, state);
      return json(await memberPayload({}));
    }
    if (action === 'set-username' && request.method === 'POST') {
      if (!usernameRules(state.member).usernameEditable) return json({ ok: false, error: 'username_locked' }, 403);
      const username = usernameFromEmail(body.username || body.email || '');
      if (!/^[a-z0-9]{3,24}$/.test(username)) return json({ ok: false, error: 'invalid_username' }, 400);
      if (username !== state.member.username) {
        const previousUsername = state.member.username;
        state.member.username = username;
        state.member.usernameEditedAt = new Date().toISOString();
        renameDefaultWorkspace(state, previousUsername);
        await saveState(env, state);
      }
      return json(await memberPayload({ changed: true }));
    }
    if (action === 'upgrade' && request.method === 'POST') {
      if (!(await isEnabled(env, 'proTier'))) return json({ ok: false, error: 'feature_disabled' }, 404);
      state.memberPlan = 'pro';
      await saveState(env, state);
      return json(await memberPayload({ demo: true }));
    }
    if (['me', 'login', 'register'].includes(action)) return json(await memberPayload({}));
    if (action === 'logout') return json({ ok: true });
  }

  if (p === '/api/apps' && request.method === 'POST') {
    const source = String(body.md || '');
    const owner = state.member?.email || DEMO_MEMBER.email;
    const ownerEmails = new Set([owner, DEMO_MEMBER.email].filter(Boolean).map(e => e.toLowerCase()));
    const editKey = String(body.slug || body.file || '');
    const existing = editKey && state.apps.find(a =>
      ownerEmails.has(String(a.owner || '').toLowerCase()) && (a.file === editKey || a.mdFile === editKey));
    if (existing) {
      Object.assign(existing, {
        customer: slugFile(body.customer || body.brand || existing.customer),
        brand: String(body.brand || existing.brand),
        template: String(body.template || existing.template || 'default'),
        theme: String(body.theme || existing.theme || 'spine'),
        ts: Math.floor(Date.now() / 1000), source,
        answers: body.answers || existing.answers || {},
        sections: Array.isArray(body.sections) ? body.sections : (existing.sections || []),
        collections: Array.isArray(body.collections) ? body.collections : (existing.collections || [])
      });
      const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>${escapeHtml(existing.brand)}</title></head><body><main><h1>${escapeHtml(existing.brand)}</h1><pre style="white-space:pre-wrap">${escapeHtml(source)}</pre></main></body></html>`;
      await Promise.all([
        env.SPINE.put(`pages/${existing.file}`, html, { httpMetadata: { contentType: 'text/html; charset=utf-8' } }),
        env.SPINE.put(`pages/${existing.mdFile}`, html, { httpMetadata: { contentType: 'text/html; charset=utf-8' } })
      ]);
      addEvent(state, existing.customer, 'brandi', `App edited · ${existing.brand}`);
      await saveState(env, state);
      return json({
        ok: true, edited: true, file: existing.file, mdFile: existing.mdFile,
        backupFile: existing.backupFile, source: existing.source,
        template: existing.template, theme: existing.theme, answers: existing.answers,
        sections: existing.sections, collections: existing.collections,
        url: existing.url || `/${existing.file}`,
        backupUrl: existing.backupUrl || `/${existing.mdFile}`,
        mdUrl: existing.backupUrl || `/${existing.mdFile}`
      });
    }
    const limits = await memberLimits(env, state);
    if (ownedApps(state).length >= limits.maxApps) {
      return json({ ok: false, error: 'app_limit', limit: limits.maxApps }, 403);
    }
    const customer = body.customer || body.brand || 'Brand';
    const folder = slugFile(customer);
    const brand = String(body.brand || customer);
    const stamp = pageStamp();
    const file = `${state.member.username}/${pageSlug(brand)}-${stamp}`;
    const backupFile = `${file}-backup.html`;
    if (!APP_FILE_RE.test(file) || !APP_FILE_RE.test(backupFile)) {
      return json({ ok: false, error: 'invalid_file' }, 400);
    }
    const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>${escapeHtml(body.brand || customer)}</title></head><body><main><h1>${escapeHtml(body.brand || customer)}</h1><pre style="white-space:pre-wrap">${escapeHtml(source)}</pre></main></body></html>`;
    await Promise.all([
      env.SPINE.put(`pages/${file}`, html, { httpMetadata: { contentType: 'text/html; charset=utf-8' } }),
      env.SPINE.put(`pages/${backupFile}`, html, { httpMetadata: { contentType: 'text/html; charset=utf-8' } })
    ]);
    const app = {
      file, mdFile: backupFile, backupFile, customer: folder, brand, owner,
      username: state.member.username, url: `/${file}`, backupUrl: `/${backupFile}`,
      template: String(body.template || 'default'), theme: String(body.theme || 'spine'),
      ts: Math.floor(Date.now() / 1000), source,
      answers: body.answers || {}, sections: Array.isArray(body.sections) ? body.sections : [],
      collections: Array.isArray(body.collections) ? body.collections : []
    };
    state.apps.unshift(app);
    addEvent(state, folder, 'brandi', `App published · ${app.brand}`);
    await saveState(env, state);
    return json({
      ok: true, file: app.file, mdFile: app.mdFile, backupFile: app.backupFile, source: app.source,
      template: app.template, theme: app.theme, answers: app.answers,
      sections: app.sections, collections: app.collections,
      url: app.url, backupUrl: app.backupUrl, mdUrl: app.backupUrl
    }, 201);
  }

  if (p === '/api/apps' && request.method === 'GET') {
    const list = url.searchParams.get('list');
    if (list) {
      const rawCustomer = url.searchParams.get('customer') || '';
      const customer = rawCustomer ? slugFile(rawCustomer) : '';
      const ownerParam = url.searchParams.get('owner') || (state.member && state.member.email) || '';
      const apps = state.apps
        .filter(a => (!customer || slugFile(a.customer) === customer) && (!ownerParam || a.owner === ownerParam))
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
    // Meta credentials live apart from the post queue: GET never returns the
    // token, a token save never lands in the queue, and DELETE clears only the
    // token unless ?queue=1 is passed.
    if (request.method === 'GET') {
      const creds = state.instagramCredentials || {};
      return json({ ok: true, token: !!creds.token, igUserId: creds.igUserId || '', posts: state.instagramPosts || [] });
    }
    if (request.method === 'POST') {
      if (body && typeof body.token === 'string') {
        state.instagramCredentials = {
          token: body.token.trim(),
          igUserId: String(body.igUserId || '').trim(),
          savedAt: new Date().toISOString()
        };
        await saveState(env, state);
        return json({ ok: true, token: !!state.instagramCredentials.token, igUserId: state.instagramCredentials.igUserId });
      }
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
      if (url.searchParams.get('queue') === '1') state.instagramPosts = [];
      else state.instagramCredentials = {};
      await saveState(env, state);
      return json({ ok: true });
    }
  }

  if (p === '/api/products/scrape' && request.method === 'POST') {
    try {
      return json({ ok: true, product: await scrapeProductPage(body.url || body.productUrl) });
    } catch (err) {
      return json({ ok: false, error: err.message || 'scrape_failed' }, 400);
    }
  }
  if (p === '/api/img' && request.method === 'GET') {
    try {
      const img = await fetchProxyImage(url.searchParams.get('url'));
      return new Response(img.buf, { headers: { ...CORS, 'Content-Type': img.type, 'Cache-Control': 'public, max-age=86400' } });
    } catch (err) {
      return json({ ok: false, error: err.message || 'image_failed' }, 400);
    }
  }

  const ws = workspaceOf(request, body, state);
  if (!ws) return json({ ok: false, error: 'unknown_workspace' }, 400);

  if (p.startsWith('/api/mail/') && p !== '/api/mail/inbox' && !(await isEnabled(env, 'bio-products'))) {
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
    const productUrl = productLinkFromHtml(product.html);
    const base = productSlug(product.name);
    let slug = base, n = 2;
    while (state.productAds.some(a => a.slug === slug)) slug = `${base}-${n++}`;
    const ad = {
      slug, workspace: ws.slug, name: product.name, templateId: template.id,
      productUrl, heroImage: body.heroImage || '', html: product.html,
      createdAt: new Date().toISOString()
    };
    state.productAds.unshift(ad);
    addEvent(state, ws.slug, 'marki', `Product ad saved · ${ad.name}`);
    await saveState(env, state);
    return json({ ok: true, template: publicMailTemplate(template), ad: { slug, name: ad.name, productUrl, heroImage: ad.heroImage } }, 201);
  }
  if (p === '/api/mail/ads' && request.method === 'GET') {
    const ads = state.productAds
      .filter(a => a.workspace === ws.slug || a.workspace === '*')
      .map(({ html, ...rest }) => ({ ...rest, hasHtml: true }));
    return json({ ok: true, free: true, ads });
  }
  if (p === '/api/mail/inbox' && request.method === 'GET') {
    if (!(await isEnabled(env, 'inbox'))) return json({ ok: false, error: 'feature_disabled' }, 404);
    const limit = Math.max(1, Math.min(10, Number(url.searchParams.get('limit')) || 3));
    const messages = state.mailInbox.filter(m => m.unread !== false).slice(0, limit).map(m => ({
      id: m.id, from: String(m.from || ''), subject: String(m.subject || ''), date: String(m.date || ''),
      preview: String(m.bodyHtml || m.body || '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 90)
    }));
    return json({ ok: true, unread: messages.length, messages });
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
  if (p === '/customers/dashboard.html' || /^\/[a-z0-9]+\/dashboard\.html\/?$/.test(p)) {
    const owner = p === '/customers/dashboard.html' ? (url.searchParams.get('customer') || '') : p.split('/')[1];
    return text(dashboardHtml(state, owner), 200, 'text/html; charset=utf-8');
  }
  return json({ ok: false, error: 'page_not_found' }, 404);
}

export default {
  async fetch(request, env) {
    try {
      const url = new URL(request.url);
      if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });
      const state = await getState(env);
      const body = await bodyOf(request);
      if (url.pathname.startsWith('/api/')) return await handleApi(request, env, state, url, body);
      if (url.pathname === '/matcha-ritual' && request.method === 'GET') {
        return text(matchaRitualPage(), 200, 'text/html; charset=utf-8');
      }
      if (url.pathname.startsWith('/shop/') && request.method === 'GET') {
        const parts = url.pathname.slice('/shop/'.length).split('/').filter(Boolean).map(p => decodeURIComponent(p));
        if (parts.length > 2 || !/^[a-z0-9_]+$/i.test(parts[0] || '')) return json({ ok: false, error: 'product_not_found' }, 404);
        const brand = parts[0], slug = parts[1] || '';
        // Collections live on the published app; legacy mail product ads live in
        // productAds. Show both so "Get started" opens the saved collections.
        const app = brandAppFor(state, brand);
        const customer = app ? app.customer : '';
        const ads = state.productAds.filter(a =>
          a.workspace === brand || slugFile(a.workspace) === slugFile(brand) ||
          (customer && a.workspace === customer) || a.workspace === '*');
        const collections = collectionsForBrand(state, brand);
        if (!slug) {
          const entries = [];
          for (const ad of ads) {
            entries.push({
              href: `/shop/${encodeURIComponent(brand)}/${encodeURIComponent(ad.slug)}`,
              name: ad.name, heroImage: ad.heroImage, meta: 'Product ad →'
            });
          }
          for (const c of collections) {
            const publicItems = (Array.isArray(c.items) ? c.items : []).filter(it => it && it.public === true);
            const count = publicItems.length;
            const shopHref = `/shop/${encodeURIComponent(brand)}/${encodeURIComponent(c.slug || productSlug(c.name))}`;
            // A seeded collection with approved products should open its product
            // grid, not the empty reference product page.
            const href = count
              ? shopHref
              : (c.pageUrl && !/^\/shop\//.test(c.pageUrl) ? c.pageUrl : shopHref);
            entries.push({
              href, name: c.name, heroImage: c.image,
              meta: count ? `${count} product${count === 1 ? '' : 's'} →` : 'Collection →'
            });
          }
          return text(shopListPage(brand, entries), 200, 'text/html; charset=utf-8');
        }
        const ad = ads.find(a => a.slug === slug);
        if (ad) return text(productAdPage(ad), 200, 'text/html; charset=utf-8');
        const collection = collections.find(c => (c.slug || productSlug(c.name)) === slug);
        if (collection) return text(shopCollectionPage(brand, collection), 200, 'text/html; charset=utf-8');
        for (const c of collections) {
          const item = (Array.isArray(c.items) ? c.items : []).find(it => (it.slug || productSlug(it.name)) === slug);
          if (item && item.public === true) return text(shopProductPage(brand, item), 200, 'text/html; charset=utf-8');
        }
        return json({ ok: false, error: 'product_not_found' }, 404);
      }
      const pageMatch = url.pathname.match(/^\/([a-z0-9]+)\/([a-z0-9-]+-\d{2}-\d{2}-\d{2}-\d{4}(?:-backup\.html)?)\/?$/);
      if (pageMatch) {
        const key = `${pageMatch[1]}/${pageMatch[2]}`;
        const app = (state.apps || []).find(a => a.file === key || a.mdFile === key);
        const obj = app ? await env.SPINE.get(`pages/${key}`) : null;
        const content = obj ? await obj.text() : (app && app.html);
        if (!content) return json({ ok: false, error: 'page_not_found' }, 404);
        return text(content, 200, 'text/html; charset=utf-8');
      }
      if (url.pathname === '/customers/dashboard.html' || /^\/[a-z0-9]+\/dashboard\.html\/?$/.test(url.pathname)) return await handleCustomers(request, env, state, url);
      return json({ ok: true, service: 'spine-backend' });
    } catch (err) {
      return json({ ok: false, error: err.message || 'internal_error' }, 500);
    }
  }
};
