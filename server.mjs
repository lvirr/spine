import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  FEATURE_IDS,
  canonicalId,
  configScript,
  isEnabled,
  listFeatures,
  setFeature
} from './plugins/feature-config.mjs';
import { clerkFrontendApi, fetchClerkUser, verifyClerkToken } from './plugins/auth/clerk.mjs';
import { airtableConfig, findActiveMembership, isSafeEmail, upsertUser } from './plugins/auth/airtable-members.mjs';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
// Local secrets (Clerk, Airtable, admin email). Existing env vars win; missing file is fine.
try { process.loadEnvFile(path.join(ROOT, '.env.local')); } catch {}
const DATA_FILE = path.join(ROOT, 'data.json');
const PAGE_FILE = path.join(ROOT, 'index.html');
const UPSTREAM = 'https://spine.moda';
const PORT = Number(process.env.SPINE_PORT || 8787);
const MAILBOX = process.env.SPINE_MAILBOX || 'Lucian.virtic@gmail.com';
const SENDER_DOMAIN = 'biovicta.ro';
const AD_SUBJECT_RE = /(biovicta|product|produs|promo|oferta|pret|price|\bads?\b|reclam|campaign|\bnou\b|\bnew\b)/i;
const MBOX_PATH = process.env.SPINE_MAIL_MBOX_PATH || '';
const APP_FILE_RE = /^[a-z0-9]+\/[a-z0-9-]+-\d{2}-\d{2}-\d{2}-\d{4}(?:-backup\.html)?$/;
// Customer assets are blob storage: filesystem on localhost, R2 in the Worker.
// The API contract is identical in both so the UI never needs to know the backend.
const ASSETS_DIR = path.join(ROOT, '.storage', 'assets');
const ASSET_ID_RE = /^as_[a-z0-9]{8,20}$/;
const MAX_ASSET_BODY = 55 * 1024 * 1024;
// Local demo identity. The username comes from the email local part with
// spaces/punctuation stripped: lucian.virtic@gmail.com -> lucianvirtic.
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
function slugFile(value) {
  return String(value || '')
    .normalize('NFKD').replace(/[\u0300-\u036f]/g, '')
    .replace(/[^\p{L}\p{N} _-]/gu, '')
    .trim().replace(/[\s-]+/g, '_').toLowerCase().slice(0, 40) || 'brand';
}

function seed() {
  const state = {
    active: '',
    member: { ...DEMO_MEMBER, createdAt: new Date().toISOString(), usernameEditedAt: null },
    workspaces: [],
    counters: { booking: 1002, invoice: 1045, draft: 1 },
    bookings: [], invoices: [], drafts: [], activity: [],
    mailInbox: [], mailProductLine: [], mailTemplates: [], productAds: [],
    apps: [], assets: []
  };
  // Fresh prototypes start clean — no demo clients or their ledger entries.
  normalizeWorkspaces(state);
  return state;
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
for (const key of ['mailInbox', 'mailProductLine', 'mailTemplates', 'productAds', 'apps', 'assets']) {
  if (!Array.isArray(data[key])) { data[key] = seed()[key]; mailStateChanged = true; }
}
if (!data.member || !data.member.username) {
  data.member = { ...DEMO_MEMBER, createdAt: new Date().toISOString(), usernameEditedAt: null };
  mailStateChanged = true;
}
if (normalizeWorkspaces(data)) mailStateChanged = true;
if (mailStateChanged) save();

// Local prototype only: a demo plan flag, never billing or a live-site change.
// The Pro unit is an on/off plugin; SPINE_FEATURE_PRO_TIER=0 still disables it.
function isLocalAdmin(member) {
  const email = String(member?.email || '').toLowerCase();
  const username = String(member?.username || '').toLowerCase();
  const adminEmail = String(process.env.ADMIN_EMAIL || '').trim().toLowerCase();
  return email === DEMO_MEMBER.email.toLowerCase()
    || (!!adminEmail && email === adminEmail)
    || username === DEMO_MEMBER.username.toLowerCase();
}

// Google sign-in is on when Clerk keys are in .env.local. Without them the old
// typed-email demo login stays, so tests and keyless local runs keep working.
function clerkConfig() {
  const publishableKey = String(process.env.CLERK_PUBLISHABLE_KEY || '').trim();
  const secretKey = String(process.env.CLERK_SECRET_KEY || '').trim();
  const configured = !!(publishableKey && secretKey && clerkFrontendApi(publishableKey));
  return { publishableKey, secretKey, configured };
}

async function memberLimits() {
  const pro = (await isEnabled('proTier')) && (data.memberPlan === 'pro' || isLocalAdmin(data.member));
  const admin = isLocalAdmin(data.member);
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
function ownedApps() {
  const emails = new Set([data.member?.email, DEMO_MEMBER.email].filter(Boolean).map(e => e.toLowerCase()));
  return (data.apps || []).filter(a => emails.has(String(a.owner || '').toLowerCase()));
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

// ---------- Customer assets (local filesystem backend) ----------
function safeAssetName(value) {
  const base = String(value || 'asset').replace(/\\/g, '/').split('/').pop() || 'asset';
  return base.normalize('NFKD').replace(/[\u0300-\u036f]/g, '')
    .toLowerCase().replace(/[^a-z0-9._-]/g, '_').replace(/^\.+/, '').slice(0, 80) || 'asset';
}
function assetKey(workspace, id, name) {
  return `customers/${slugFile(workspace)}/assets/${id}/${safeAssetName(name)}`;
}
function assetFilePath(key) {
  if (!/^customers\/[a-z0-9_]+\/assets\/as_[a-z0-9]+\/[a-z0-9._-]+$/.test(key)) return null;
  const target = path.resolve(ASSETS_DIR, ...key.split('/'));
  return target.startsWith(ASSETS_DIR + path.sep) ? target : null;
}
function publicAsset(a) {
  return {
    id: a.id, workspace: a.workspace, name: a.name, key: a.key,
    contentType: a.contentType, size: a.size, createdAt: a.createdAt,
    url: `/api/assets/${a.id}`
  };
}

// ---------- Product ad metadata for the existing /shop/<brand>/<slug> pages ----------
function escHtml(s) {
  return String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}
function productSlug(name) {
  return String(name || 'product').normalize('NFKD').replace(/[\u0300-\u036f]/g, '')
    .toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60) || 'product';
}
function productLinkFromHtml(html) {
  const match = String(html || '').match(/href=["'](https?:\/\/(?:www\.)?biovicta\.ro\/product(?:s)?\/[^"']+)["']/i);
  return match ? match[1] : '';
}
// biovicta.ro rate-limits non-browser agents (429), so present a browser UA.
const UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
async function scrapeHeroImage(url) {
  if (!/^https?:\/\/(?:www\.)?biovicta\.ro\//i.test(url)) return '';
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(8000), headers: { 'user-agent': UA } });
    if (!res.ok) return '';
    const html = await res.text();
    const match = html.match(/<meta[^>]+(?:property|name)=["'](?:og:image|twitter:image)["'][^>]+content=["']([^"']+)["']/i)
      || html.match(/<meta[^>]+content=["']([^"']+)["'][^>]+(?:property|name)=["'](?:og:image|twitter:image)["']/i);
    const image = match && match[1];
    return image && /^https?:\/\//i.test(image) ? image : '';
  } catch {
    return '';
  }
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
  // Tests can pin the scraper to a served fixture file to avoid the live site
  // (biovicta.ro rate-limits datacenter/automation traffic with 429s).
  const fixturePath = process.env.SPINE_TEST_BIOVICTA_FIXTURE;
  const res = fixturePath
    ? { ok: true, text: async () => fs.readFileSync(fixturePath, 'utf8') }
    : await fetch(key, {
        signal: AbortSignal.timeout(10000),
        headers: { 'user-agent': UA, accept: 'text/html,application/xhtml+xml', 'accept-language': 'ro,en;q=0.8' }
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
    headers: { 'user-agent': UA, accept: 'image/avif,image/webp,image/*,*/*;q=0.8' }
  });
  const type = res.headers.get('content-type') || '';
  if (!res.ok || !/^image\//i.test(type)) throw new Error('image_fetch_failed');
  const buf = new Uint8Array(await res.arrayBuffer());
  if (buf.length > IMG_PROXY_MAX_BYTES) throw new Error('image_too_large');
  return { type, buf };
}

// Local dev rendering of the existing /shop/<brand>/<slug> product-page route.
// The saved ad HTML stays verbatim; the hero image comes from the Biovicta link.
function productAdPage(ad) {
  const hero = escHtml(ad.heroImage || '/templates/canva/matcha-ritual-01.png');
  const name = escHtml(ad.name);
  const product = escHtml(ad.productUrl || '#');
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
function brandAppFor(data, brand) {
  const wanted = pageSlug(brand);
  return (data.apps || [])
    .filter(a => appFolderOf(a.file) === wanted)
    .sort((a, b) => (b.ts || 0) - (a.ts || 0))[0] || null;
}
// Collections belong to the customer, not to a single published page. A brand
// can be re-published as a new page (or a different template), so read the
// collections from every page in the same workspace and keep the richest copy
// of each collection. This is what makes an older collection show up after a
// fresh page is created.
function collectionsForBrand(data, brand) {
  const app = brandAppFor(data, brand);
  const customer = app ? app.customer : '';
  const wanted = pageSlug(brand);
  const pages = (data.apps || []).filter(a =>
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
function sendText(res, status, text, contentType = 'text/plain; charset=utf-8') {
  const payload = Buffer.from(String(text));
  res.writeHead(status, { ...securityHeaders(), 'Content-Type': contentType, 'Content-Length': payload.length });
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
function readRawBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on('data', c => {
      size += c.length;
      if (size > MAX_ASSET_BODY) { reject(new Error('body too large')); req.destroy(); return; }
      chunks.push(c);
    });
    req.on('end', () => resolve({ raw: Buffer.concat(chunks), json: {} }));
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
  const { id: rawId, enabled } = featureToggleInput(url, body || {}, pathId);
  const id = canonicalId(rawId);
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
    const id = canonicalId(decodeURIComponent(p.split('/')[3]));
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

  // Customer assets: workspace-scoped blob storage with tier limits. The same
  // routes are implemented by the R2 Worker, so the browser API never changes.
  if (p === '/api/assets' && req.method === 'GET') {
    const limits = await memberLimits();
    const workspace = url.searchParams.get('workspace')
      ? slugFile(url.searchParams.get('workspace')) : data.active;
    const assets = (data.assets || []).filter(a => a.workspace === workspace).map(publicAsset);
    return sendJson(res, 200, {
      ok: true, assets, plan: limits.plan,
      limit: limits.maxAssets, sizeLimit: limits.maxAssetBytes
    });
  }
  if (p === '/api/assets' && req.method === 'POST') {
    let payload = {};
    if (rawBody && rawBody.length) {
      try { payload = JSON.parse(rawBody.toString('utf8')); } catch { /* raw binary upload */ }
    }
    if (!payload || typeof payload !== 'object' || Array.isArray(payload)) payload = {};
    const ctHeader = String(req.headers['content-type'] || '');
    const name = String(payload.name || req.headers['x-asset-name'] || 'asset');
    const contentType = String(payload.contentType || (!/json/i.test(ctHeader) ? ctHeader : '') || 'application/octet-stream');
    let bytes;
    if (payload.data !== undefined) {
      const encoded = String(payload.data);
      if (!encoded || !/^[A-Za-z0-9+/]+={0,2}$/.test(encoded) || encoded.length % 4 === 1) {
        return sendJson(res, 400, { ok: false, error: 'invalid_data' });
      }
      bytes = Buffer.from(encoded, 'base64');
    } else {
      bytes = Buffer.from(rawBody || Buffer.alloc(0));
    }
    if (!bytes.length) return sendJson(res, 400, { ok: false, error: 'empty_asset' });
    if (!/^[a-z0-9!#$&^_.+-]+\/[a-z0-9!#$&^_.+-]+(?:;\s*charset=[a-z0-9-]+)?$/i.test(contentType)) {
      return sendJson(res, 400, { ok: false, error: 'invalid_content_type' });
    }
    const limits = await memberLimits();
    if (bytes.length > limits.maxAssetBytes) {
      return sendJson(res, 413, { ok: false, error: 'asset_too_large', limit: limits.maxAssetBytes });
    }
    const workspace = payload.workspace ? slugFile(payload.workspace) : data.active;
    if (!data.workspaces.some(w => w.slug === workspace)) {
      return sendJson(res, 400, { ok: false, error: 'unknown_workspace' });
    }
    if ((data.assets || []).filter(a => a.workspace === workspace).length >= limits.maxAssets) {
      return sendJson(res, 403, { ok: false, error: 'asset_limit', limit: limits.maxAssets });
    }
    const id = `as_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
    const key = assetKey(workspace, id, name);
    const target = assetFilePath(key);
    if (!target) return sendJson(res, 400, { ok: false, error: 'invalid_name' });
    await fs.promises.mkdir(path.dirname(target), { recursive: true });
    await fs.promises.writeFile(target, bytes);
    const asset = {
      id, workspace, name: safeAssetName(name), key, contentType,
      size: bytes.length, createdAt: new Date().toISOString()
    };
    data.assets.unshift(asset);
    addEvent(workspace, 'brandi', `Asset uploaded · ${asset.name}`);
    save();
    return sendJson(res, 201, { ok: true, asset: publicAsset(asset), url: `/api/assets/${id}` });
  }
  if (p.startsWith('/api/assets/') && req.method === 'GET') {
    const rest = decodeURIComponent(p.slice('/api/assets/'.length));
    const metaOnly = rest.endsWith('/meta');
    const id = metaOnly ? rest.slice(0, -5) : rest;
    if (!ASSET_ID_RE.test(id)) return sendJson(res, 404, { ok: false, error: 'asset_not_found' });
    const asset = (data.assets || []).find(a => a.id === id);
    if (!asset) return sendJson(res, 404, { ok: false, error: 'asset_not_found' });
    if (metaOnly) return sendJson(res, 200, { ok: true, asset: publicAsset(asset) });
    const target = assetFilePath(asset.key);
    if (!target || !fs.existsSync(target)) return sendJson(res, 404, { ok: false, error: 'asset_missing' });
    const bytes = await fs.promises.readFile(target);
    const disposition = /^(?:text\/html|application\/xhtml\+xml)/i.test(asset.contentType)
      ? { 'Content-Disposition': `attachment; filename="${asset.name.replace(/"/g, '')}"` } : {};
    res.writeHead(200, {
      ...securityHeaders(), 'Content-Type': asset.contentType,
      'Content-Length': bytes.length, 'Cache-Control': 'private, max-age=3600', ...disposition
    });
    return res.end(bytes);
  }
  if (p.startsWith('/api/assets/') && req.method === 'DELETE') {
    const id = decodeURIComponent(p.slice('/api/assets/'.length));
    if (!ASSET_ID_RE.test(id)) return sendJson(res, 404, { ok: false, error: 'asset_not_found' });
    const index = (data.assets || []).findIndex(a => a.id === id);
    if (index < 0) return sendJson(res, 404, { ok: false, error: 'asset_not_found' });
    const [asset] = data.assets.splice(index, 1);
    const target = assetFilePath(asset.key);
    if (target) await fs.promises.unlink(target).catch(() => {});
    addEvent(asset.workspace, 'brandi', `Asset deleted · ${asset.name}`);
    save();
    return sendJson(res, 200, { ok: true, deleted: true, id });
  }

  if (p === '/api/workspaces' && req.method === 'GET') {
    return sendJson(res, 200, { ok: true, workspaces: data.workspaces, active: data.workspaces.find(w => w.slug === data.active) });
  }
  if (p === '/api/workspaces/active' && req.method === 'POST') {
    const ws = data.workspaces.find(w => w.slug === body.slug);
    if (!ws) return sendJson(res, 400, { ok: false, error: 'unknown_workspace' });
    data.active = ws.slug;
    addEvent(ws.slug, 'spine', `Workspace switched · ${ws.name}`);
    save();
    return sendJson(res, 200, { ok: true, active: ws });
  }

  // Public, secret-free: which sign-in mode the browser should show.
  if (p === '/api/auth/config' && req.method === 'GET') {
    const cfg = clerkConfig();
    return sendJson(res, 200, {
      ok: true,
      provider: cfg.configured ? 'clerk' : 'demo',
      clerk: cfg.configured ? { publishableKey: cfg.publishableKey, strategy: 'oauth_google' } : null,
      membershipStore: airtableConfig().configured
    });
  }

  if (p === '/api/members') {
    const action = url.searchParams.get('action') || 'me';
    const ws = data.workspaces.find(w => w.slug === data.active) || data.workspaces[0];
    const publicMember = () => ({
      ...data.member, fullName: data.member.username, customerName: ws.name,
      ...usernameRules(data.member)
    });
    const memberPayload = async extra => ({
      ok: true, ...extra, member: publicMember(),
      ...usernameRules(data.member),
      brandCount: 1, appCount: ownedApps().length, ...await memberLimits()
    });
    if (action === 'register' && req.method === 'POST') {
      if (clerkConfig().configured) return sendJson(res, 403, { ok: false, error: 'use_google_sign_in' });
      const email = String(body.email || '').trim().toLowerCase();
      if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) {
        return sendJson(res, 400, { ok: false, error: 'invalid_email' });
      }
      const username = usernameFromEmail(body.username || email);
      if (!/^[a-z0-9]{3,24}$/.test(username)) {
        return sendJson(res, 400, { ok: false, error: 'invalid_username' });
      }
      const previousUsername = data.member && data.member.username;
      data.member = { email, username, createdAt: new Date().toISOString(), usernameEditedAt: null };
      renameDefaultWorkspace(data, previousUsername);
      save();
      return sendJson(res, 201, await memberPayload({ demo: true }));
    }
    // Google (Clerk) login: identity comes from a verified session JWT, never from typed text.
    if (action === 'login' && req.method === 'POST' && clerkConfig().configured) {
      const cfg = clerkConfig();
      const token = String(req.headers.authorization || '').replace(/^Bearer\s+/i, '').trim();
      if (!token) return sendJson(res, 401, { ok: false, error: 'missing_session' });
      let session;
      try {
        session = await verifyClerkToken(token, { publishableKey: cfg.publishableKey });
      } catch {
        return sendJson(res, 401, { ok: false, error: 'invalid_session' });
      }
      const store = airtableConfig();
      if (!store.configured) return sendJson(res, 503, { ok: false, error: 'membership_store_not_configured' });
      let identity;
      let membership;
      let record;
      try {
        identity = await fetchClerkUser(session.userId, { secretKey: cfg.secretKey });
        if (!isSafeEmail(identity.email)) return sendJson(res, 400, { ok: false, error: 'no_usable_email' });
        membership = await findActiveMembership(store, session.userId);
        record = await upsertUser(store, {
          email: identity.email,
          name: identity.name,
          avatar: identity.imageUrl,
          membershipStatus: membership ? 'active' : 'none'
        });
      } catch {
        return sendJson(res, 502, { ok: false, error: 'identity_store_failed' });
      }
      const email = identity.email;
      const previousUsername = data.member && data.member.username;
      const same = !!data.member && String(data.member.email || '').toLowerCase() === email;
      let username = usernameFromEmail(email);
      if (username.length < 3) username = `${username}spine`.slice(0, 24);
      if (same && data.member.username) username = data.member.username;
      data.member = {
        ...(same ? data.member : {}),
        email,
        username,
        clerkUserId: session.userId,
        displayName: identity.name,
        avatarUrl: identity.imageUrl,
        airtableUserId: record.id,
        createdAt: same ? (data.member.createdAt || new Date().toISOString()) : new Date().toISOString(),
        usernameEditedAt: same ? (data.member.usernameEditedAt || null) : null
      };
      data.memberPlan = membership ? 'pro' : 'free';
      renameDefaultWorkspace(data, previousUsername);
      save();
      return sendJson(res, 200, await memberPayload({ provider: 'clerk', created: record.created }));
    }
    if (action === 'login' && req.method === 'POST') {
      const raw = String(body.identifier || body.email || body.username || '').trim().toLowerCase();
      if (!raw) return sendJson(res, 400, { ok: false, error: 'invalid_email' });
      const isEmail = raw.includes('@');
      const email = isEmail ? raw : `${usernameFromEmail(raw)}@spine.local`;
      if (isEmail && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) {
        return sendJson(res, 400, { ok: false, error: 'invalid_email' });
      }
      const username = usernameFromEmail(isEmail ? (body.username || raw) : raw);
      if (!/^[a-z0-9]{3,24}$/.test(username)) {
        return sendJson(res, 400, { ok: false, error: 'invalid_username' });
      }
      const previousUsername = data.member && data.member.username;
      const same = data.member && (String(data.member.email || '').toLowerCase() === email
        || String(data.member.username || '').toLowerCase() === username);
      data.member = {
        ...(same ? data.member : {}),
        email,
        username,
        createdAt: same ? (data.member.createdAt || new Date().toISOString()) : new Date().toISOString(),
        usernameEditedAt: same ? (data.member.usernameEditedAt || null) : null
      };
      renameDefaultWorkspace(data, previousUsername);
      save();
      return sendJson(res, 200, await memberPayload({}));
    }
    if (action === 'set-username' && req.method === 'POST') {
      if (!usernameRules(data.member).usernameEditable) {
        return sendJson(res, 403, { ok: false, error: 'username_locked' });
      }
      const username = usernameFromEmail(body.username || body.email || '');
      if (!/^[a-z0-9]{3,24}$/.test(username)) {
        return sendJson(res, 400, { ok: false, error: 'invalid_username' });
      }
      if (username !== data.member.username) {
        const previousUsername = data.member.username;
        data.member.username = username;
        data.member.usernameEditedAt = new Date().toISOString();
        renameDefaultWorkspace(data, previousUsername);
        save();
      }
      return sendJson(res, 200, await memberPayload({ changed: true }));
    }
    // Demo upgrade path: no payment, no account changes upstream.
    if (action === 'upgrade' && req.method === 'POST') {
      if (!(await isEnabled('proTier'))) return sendJson(res, 404, { ok: false, error: 'feature_disabled' });
      data.memberPlan = 'pro';
      save();
      return sendJson(res, 200, await memberPayload({ demo: true }));
    }
    if (['me', 'login', 'register'].includes(action)) return sendJson(res, 200, await memberPayload({}));
    if (action === 'logout') return sendJson(res, 200, { ok: true });
  }

  // Product metadata scrape for the Market → Add to Collection preview.
  if (p === '/api/products/scrape' && req.method === 'POST') {
    try {
      return sendJson(res, 200, { ok: true, product: await scrapeProductPage(body.url || body.productUrl) });
    } catch (err) {
      return sendJson(res, 400, { ok: false, error: err.message || 'scrape_failed' });
    }
  }
  // Biovicta product image proxy: browser loads /api/img?url=… instead of hotlinking.
  if (p === '/api/img' && req.method === 'GET') {
    try {
      const img = await fetchProxyImage(url.searchParams.get('url'));
      res.writeHead(200, { ...securityHeaders(), 'Content-Type': img.type, 'Content-Length': img.buf.length, 'Cache-Control': 'public, max-age=86400' });
      return res.end(img.buf);
    } catch (err) {
      return sendJson(res, 400, { ok: false, error: err.message || 'image_failed' });
    }
  }

  // Local /api/apps so Save & publish can be tested without the upstream 405.
  if (p === '/api/apps' && req.method === 'POST') {
    const source = String(body.md || '');
    const owner = data.member?.email || DEMO_MEMBER.email;
    const ownerEmails = new Set([owner, DEMO_MEMBER.email].filter(Boolean).map(e => e.toLowerCase()));
    const editKey = String(body.slug || body.file || '');
    const existing = editKey && (data.apps || []).find(a =>
      ownerEmails.has(String(a.owner || '').toLowerCase()) && (a.file === editKey || a.mdFile === editKey));
    if (existing) {
      Object.assign(existing, {
        customer: slugFile(body.customer || body.brand || existing.customer),
        brand: String(body.brand || existing.brand),
        template: String(body.template || existing.template || 'default'),
        theme: String(body.theme || existing.theme || 'spine'),
        ts: Math.floor(Date.now() / 1000), source, html: String(body.html || existing.html || ''),
        answers: body.answers || existing.answers || {},
        sections: Array.isArray(body.sections) ? body.sections : (existing.sections || []),
        collections: Array.isArray(body.collections) ? body.collections : (existing.collections || [])
      });
      addEvent(existing.customer, 'brandi', `App edited · ${existing.brand}`);
      save();
      return sendJson(res, 200, {
        ok: true, edited: true, file: existing.file, mdFile: existing.mdFile,
        backupFile: existing.backupFile, source: existing.source,
        template: existing.template, theme: existing.theme, answers: existing.answers,
        sections: existing.sections, collections: existing.collections,
        url: existing.url || `/${existing.file}`,
        backupUrl: existing.backupUrl || `/${existing.mdFile}`,
        mdUrl: existing.backupUrl || `/${existing.mdFile}`
      });
    }
    const limits = await memberLimits();
    if (ownedApps().length >= limits.maxApps) {
      return sendJson(res, 403, { ok: false, error: 'app_limit', limit: limits.maxApps });
    }
    const customer = String(body.customer || body.brand || 'Brand');
    const folder = slugFile(customer);
    const brand = String(body.brand || customer);
    const stamp = pageStamp();
    const file = `${data.member.username}/${pageSlug(brand)}-${stamp}`;
    const backupFile = `${file}-backup.html`;
    if (!APP_FILE_RE.test(file) || !APP_FILE_RE.test(backupFile)) {
      return sendJson(res, 400, { ok: false, error: 'invalid_file' });
    }
    const app = {
      file, mdFile: backupFile, backupFile, customer: folder, brand, owner,
      username: data.member.username, url: `/${file}`, backupUrl: `/${backupFile}`,
      template: String(body.template || 'default'), theme: String(body.theme || 'spine'),
      ts: Math.floor(Date.now() / 1000), source, html: String(body.html || ''),
      answers: body.answers || {}, sections: Array.isArray(body.sections) ? body.sections : [],
      collections: Array.isArray(body.collections) ? body.collections : []
    };
    data.apps.unshift(app);
    addEvent(folder, 'brandi', `App published · ${app.brand}`);
    save();
    return sendJson(res, 200, {
      ok: true, file: app.file, mdFile: app.mdFile, backupFile: app.backupFile, source: app.source,
      template: app.template, theme: app.theme, answers: app.answers,
      sections: app.sections, collections: app.collections,
      url: app.url, backupUrl: app.backupUrl, mdUrl: app.backupUrl
    });
  }
  if (p === '/api/apps' && req.method === 'GET') {
    if (url.searchParams.get('list')) {
      const rawCustomer = url.searchParams.get('customer') || '';
      const customer = rawCustomer ? slugFile(rawCustomer) : '';
      const ownerParam = url.searchParams.get('owner') || data.member?.email || DEMO_MEMBER.email;
      const apps = (data.apps || [])
        .filter(a => (!customer || slugFile(a.customer) === customer) && a.owner === ownerParam)
        .slice().sort((a, b) => (b.ts || 0) - (a.ts || 0))
        .map(({ source, ...rest }) => rest);
      return sendJson(res, 200, { ok: true, apps });
    }
    const slug = url.searchParams.get('slug') || '';
    if (!APP_FILE_RE.test(slug)) return sendJson(res, 400, { ok: false, error: 'invalid_slug' });
    const app = (data.apps || []).find(a => a.file === slug || a.mdFile === slug);
    if (url.searchParams.get('meta') === '1') {
      if (!app) return sendJson(res, 404, { ok: false, error: 'app_not_found' });
      return sendJson(res, 200, {
        ok: true, file: app.file, mdFile: app.mdFile, brand: app.brand,
        customer: app.customer, template: app.template, theme: app.theme,
        source: app.source || '', answers: app.answers || {},
        sections: app.sections || [], collections: app.collections || []
      });
    }
    if (app) return sendText(res, 200, app.source || '', /\.md$/i.test(slug) ? 'text/markdown; charset=utf-8' : 'text/html; charset=utf-8');
    return sendJson(res, 404, { ok: false, error: 'app_not_found' });
  }

  const ws = workspaceOf(req, body);
  if (!ws) return sendJson(res, 400, { ok: false, error: 'unknown_workspace' });

  // Free bio-products import: no Pro check, available when the plugin is on.
  // The Inbox plugin has its own flag and is handled separately below.
  if (p.startsWith('/api/mail/') && p !== '/api/mail/inbox' && !(await isEnabled('bio-products'))) {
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
    // Product ad metadata: the existing /shop/<brand>/<slug> page gets this
    // scraped hero image, and the ad is listed in the customer's private list.
    const productUrl = productLinkFromHtml(product.html);
    const heroImage = productUrl ? await scrapeHeroImage(productUrl) : '';
    const base = productSlug(product.name);
    let slug = base;
    let n = 2;
    while ((data.productAds || []).some(a => a.slug === slug)) slug = `${base}-${n++}`;
    const ad = {
      slug, workspace: ws.slug, name: product.name, templateId: template.id,
      productUrl, heroImage, html: product.html, createdAt: new Date().toISOString()
    };
    data.productAds.unshift(ad);
    addEvent(ws.slug, 'marki', `Product ad saved · ${ad.name}`);
    save();
    return sendJson(res, 201, {
      ok: true, template: publicMailTemplate(template),
      ad: { slug, name: ad.name, productUrl, heroImage }
    });
  }
  if (p === '/api/mail/ads' && req.method === 'GET') {
    const ads = (data.productAds || [])
      .filter(a => a.workspace === ws.slug || a.workspace === '*')
      .map(({ html, ...rest }) => ({ ...rest, hasHtml: true }));
    return sendJson(res, 200, { ok: true, free: true, ads });
  }
  if (p === '/api/mail/inbox' && req.method === 'GET') {
    if (!(await isEnabled('inbox'))) return sendJson(res, 404, { ok: false, error: 'feature_disabled' });
    const limit = Math.max(1, Math.min(10, Number(url.searchParams.get('limit')) || 3));
    const messages = messagesInInbox()
      .filter(m => m.unread !== false)
      .slice(0, limit)
      .map(m => ({
        id: m.id, from: String(m.from || ''), subject: String(m.subject || ''),
        date: String(m.date || ''), preview: String(m.bodyHtml || m.body || '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 90)
      }));
    return sendJson(res, 200, { ok: true, unread: messages.length, messages });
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
    // Template previews and theme backgrounds are bundled in dist/templates.
    // Serving them locally keeps the correct Content-Type (the upstream proxy
    // returns none, and nosniff makes browsers drop those images).
    if (url.pathname.startsWith('/templates/') && req.method === 'GET') {
      const rel = decodeURIComponent(url.pathname.slice('/templates/'.length));
      const base = path.join(ROOT, 'dist', 'templates');
      const target = path.resolve(base, rel);
      if (!rel || rel.includes('..') || rel.includes('\\') || !target.startsWith(base + path.sep)
          || !fs.existsSync(target) || !fs.statSync(target).isFile()) {
        return sendJson(res, 404, { ok: false, error: 'template_not_found' });
      }
      const ext = path.extname(target).toLowerCase();
      const types = {
        '.svg': 'image/svg+xml', '.png': 'image/png', '.jpeg': 'image/jpeg',
        '.jpg': 'image/jpeg', '.gif': 'image/gif', '.webp': 'image/webp',
        '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8',
        '.js': 'application/javascript; charset=utf-8'
      };
      const bytes = fs.readFileSync(target);
      res.writeHead(200, {
        ...securityHeaders(), 'Content-Type': types[ext] || 'application/octet-stream',
        'Content-Length': bytes.length, 'Cache-Control': 'public, max-age=3600'
      });
      return res.end(bytes);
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
    // Self-hosted public ad template (not a collection product page).
    if (url.pathname === '/matcha-ritual' && req.method === 'GET') {
      const payload = Buffer.from(matchaRitualPage());
      res.writeHead(200, { ...securityHeaders(), 'Content-Type': 'text/html; charset=utf-8', 'Content-Length': payload.length });
      return res.end(payload);
    }
    // Dashboard under the new /<username>/ namespace (old /customers alias kept).
    const dashMatch = url.pathname.match(/^\/([a-z0-9]+)\/dashboard\.html\/?$/) || url.pathname === '/customers/dashboard.html';
    if (dashMatch && req.method === 'GET') {
      const owner = url.pathname === '/customers/dashboard.html'
        ? (url.searchParams.get('customer') || data.active)
        : url.pathname.split('/')[1];
      const apps = (data.apps || []).filter(a => a.username === owner || a.owner === data.member.email);
      const rows = apps.length
        ? apps.map(a => `<li><a href="${escHtml(a.url || '/' + a.file)}">${escHtml(a.brand)}</a> · ${escHtml(a.template || a.theme || 'page')}</li>`).join('')
        : '<li>No pages yet.</li>';
      const page = `<!doctype html><html><head><meta charset="utf-8"><title>Spine pages</title></head><body style="font-family:Arial,sans-serif;max-width:760px;margin:40px auto;padding:0 16px;"><h1>${escHtml(owner)}'s PAGES</h1><ul>${rows}</ul></body></html>`;
      return sendText(res, 200, page, 'text/html; charset=utf-8');
    }
    // Pages are /<username>/<app-name>-<yy>-<mm>-<dd>-<HHmm>, with the
    // backup at the same path + '-backup.html'. /customers/<file> is gone.
    const pageMatch = url.pathname.match(/^\/([a-z0-9]+)\/([a-z0-9-]+-\d{2}-\d{2}-\d{2}-\d{4}(?:-backup\.html)?)\/?$/);
    if (pageMatch && req.method === 'GET') {
      const key = `${pageMatch[1]}/${pageMatch[2]}`;
      const app = (data.apps || []).find(a => a.file === key || a.mdFile === key);
      if (!app) return sendJson(res, 404, { ok: false, error: 'page_not_found' });
      const content = app.html || `<!doctype html><html><head><meta charset="utf-8"><title>${escHtml(app.brand || 'Business Page')}</title></head><body><main><h1>${escHtml(app.brand || 'Business Page')}</h1><pre style="white-space:pre-wrap">${escHtml(app.source || '')}</pre></main></body></html>`;
      return sendText(res, 200, content, 'text/html; charset=utf-8');
    }
    // Local dev rendering of the existing /shop/<brand>/<slug> route used by
    // shopCollectionPath(); upstream spine.moda currently 404s for these URLs.
    if (url.pathname.startsWith('/shop/') && req.method === 'GET') {
      const parts = url.pathname.slice('/shop/'.length).split('/').filter(Boolean).map(p => decodeURIComponent(p));
      if (parts.length > 2 || !/^[a-z0-9_]+$/i.test(parts[0] || '')) {
        return sendJson(res, 404, { ok: false, error: 'product_not_found' });
      }
      const brand = parts[0];
      const slug = parts[1] || '';
      // Collections live on the published app; legacy mail product ads live in
      // data.productAds. Show both so "Get started" opens the saved collections.
      const app = brandAppFor(data, brand);
      const customer = app ? app.customer : '';
      const ads = (data.productAds || []).filter(a =>
        a.workspace === brand || slugFile(a.workspace) === slugFile(brand) ||
        (customer && a.workspace === customer) || a.workspace === '*');
      const collections = collectionsForBrand(data, brand);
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
        return sendText(res, 200, shopListPage(brand, entries), 'text/html; charset=utf-8');
      }
      const ad = ads.find(a => a.slug === slug);
      if (ad) return sendText(res, 200, productAdPage(ad), 'text/html; charset=utf-8');
      const collection = collections.find(c => (c.slug || productSlug(c.name)) === slug);
      if (collection) return sendText(res, 200, shopCollectionPage(brand, collection), 'text/html; charset=utf-8');
      for (const c of collections) {
        const item = (Array.isArray(c.items) ? c.items : []).find(it => (it.slug || productSlug(it.name)) === slug);
        if (item && item.public === true) return sendText(res, 200, shopProductPage(brand, item), 'text/html; charset=utf-8');
      }
      return sendJson(res, 404, { ok: false, error: 'product_not_found' });
    }
    if (url.pathname.startsWith('/api/')) {
      const isAssetUpload = url.pathname === '/api/assets' && req.method === 'POST';
      const parsed = isAssetUpload
        ? await readRawBody(req)
        : ['POST', 'PUT', 'PATCH'].includes(req.method) ? await readBody(req) : null;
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
