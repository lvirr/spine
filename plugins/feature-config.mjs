import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const LOCAL_ENV = path.join(ROOT, 'local.txt');
const FALLBACK = path.join(ROOT, 'features.json');
const R2_KEY = 'spine/features/config.json';
const CACHE_MS = 30_000;

// Each plugin id maps to its legacy environment override. The env value always
// wins over R2/local config, so existing SPINE_FEATURE_*=0 deployments keep working.
const ENV_KEYS = {
  sliderA11y: 'SPINE_FEATURE_SLIDER_A11Y',
  proTier: 'SPINE_FEATURE_PRO_TIER',
  modalA11y: 'SPINE_FEATURE_MODAL_A11Y',
  filesModal: 'SPINE_FEATURE_FILES_MODAL',
  mailScraper: 'SPINE_FEATURE_MAIL_SCRAPER'
};

export const FEATURE_IDS = Object.keys(ENV_KEYS);

function readLocalEnv() {
  const values = {};
  try {
    for (const line of fs.readFileSync(LOCAL_ENV, 'utf8').split(/\r?\n/)) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith('#') || !trimmed.includes('=')) continue;
      const at = trimmed.indexOf('=');
      values[trimmed.slice(0, at).trim()] = trimmed.slice(at + 1).trim();
    }
  } catch {}
  return values;
}

const fileEnv = readLocalEnv();
function envValue(name) {
  return process.env[name] !== undefined ? process.env[name] : fileEnv[name];
}

function normalize(input) {
  const base = fallbackConfig();
  const features = {};
  for (const id of FEATURE_IDS) {
    const incoming = input && input.features && input.features[id];
    features[id] = {
      ...base.features[id],
      ...(incoming && typeof incoming === 'object' ? incoming : {}),
      enabled: !!(incoming && typeof incoming.enabled === 'boolean' ? incoming.enabled : base.features[id].enabled)
    };
  }
  return {
    version: 1,
    features,
    updatedAt: (input && input.updatedAt) || base.updatedAt,
    updatedBy: (input && input.updatedBy) || base.updatedBy
  };
}

function fallbackConfig() {
  try {
    return normalizeShape(JSON.parse(fs.readFileSync(FALLBACK, 'utf8')));
  } catch {
    const features = {};
    for (const id of FEATURE_IDS) features[id] = { enabled: false, tier: 'free', label: id, description: '' };
    return { version: 1, features, updatedAt: null, updatedBy: 'defaults' };
  }
}

// Avoid recursion in normalize(): shape only fills missing metadata.
function normalizeShape(input) {
  const features = {};
  for (const id of FEATURE_IDS) {
    const f = (input && input.features && input.features[id]) || {};
    features[id] = {
      enabled: !!f.enabled,
      tier: f.tier || 'free',
      label: f.label || id,
      description: f.description || ''
    };
  }
  return {
    version: 1,
    features,
    updatedAt: input && input.updatedAt || null,
    updatedBy: input && input.updatedBy || 'local-file'
  };
}

let cached = null;
let cachedAt = 0;
let source = 'local';

function r2() {
  const account = envValue('CLOUDFLARE_ACCOUNT_ID');
  const bucket = envValue('R2_BUCKET');
  const token = envValue('CLOUDFLARE_API_TOKEN');
  if (!account || !bucket || !token) return null;
  return {
    token,
    objectUrl: `https://api.cloudflare.com/client/v4/accounts/${account}/r2/buckets/${encodeURIComponent(bucket)}/objects/${R2_KEY}`
  };
}

export function configSource() {
  return source;
}

export async function getConfig(force = false) {
  if (!force && cached && Date.now() - cachedAt < CACHE_MS) return cached;
  const target = r2();
  if (target) {
    try {
      const res = await fetch(target.objectUrl, { headers: { Authorization: `Bearer ${target.token}` } });
      if (res.ok) {
        cached = normalize(await res.json());
        source = 'r2';
        cachedAt = Date.now();
        return cached;
      }
    } catch {}
  }
  cached = fallbackConfig();
  source = 'local';
  cachedAt = Date.now();
  return cached;
}

export async function isEnabled(id) {
  if (!(id in ENV_KEYS)) return false;
  const override = envValue(ENV_KEYS[id]);
  if (override !== undefined) return override !== '0' && override !== 'false';
  const config = await getConfig();
  return !!config.features[id].enabled;
}

export async function listFeatures() {
  const config = await getConfig();
  const features = {};
  for (const id of FEATURE_IDS) features[id] = { ...config.features[id], enabled: await isEnabled(id) };
  return { version: config.version, features, updatedAt: config.updatedAt, updatedBy: config.updatedBy, source };
}

export async function configScript() {
  const config = await listFeatures();
  return `window.SPINE_FEATURE_CONFIG=${JSON.stringify(config)};\n`;
}

export async function setFeature(id, enabled) {
  if (!(id in ENV_KEYS)) throw new Error('unknown_feature');
  const config = await getConfig(true);
  const now = new Date().toISOString();
  config.features[id] = {
    ...config.features[id],
    enabled: !!enabled,
    updatedAt: now,
    updatedBy: 'local-operator'
  };
  config.updatedAt = now;
  config.updatedBy = 'local-operator';
  const target = r2();
  if (target) {
    try {
      const res = await fetch(target.objectUrl, {
        method: 'PUT',
        headers: { Authorization: `Bearer ${target.token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify(config)
      });
      if (res.ok) {
        cached = null;
        return { ...config, source: 'r2' };
      }
    } catch {}
  }
  fs.writeFileSync(FALLBACK, JSON.stringify(config, null, 2));
  cached = null;
  return { ...config, source: 'local' };
}
