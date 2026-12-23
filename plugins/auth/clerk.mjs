// Clerk session verification for the local server. No npm deps: the session JWT
// (RS256) is checked with Web Crypto against the instance JWKS, and identity
// (primary email) comes from Clerk's Backend API. Secret key never leaves the server.
import { webcrypto } from 'node:crypto';

const subtle = webcrypto.subtle;
const JWKS_TTL_MS = 60 * 60 * 1000;
const LEEWAY_SEC = 5;
const jwksCache = new Map(); // jwks url -> { t, keys }

// pk_test_<base64("<frontend-api-host>$")> -> host. Returns '' when malformed.
export function clerkFrontendApi(publishableKey) {
  const m = /^pk_(?:test|live)_([A-Za-z0-9+/=_-]+)$/.exec(String(publishableKey || '').trim());
  if (!m) return '';
  const host = Buffer.from(m[1], 'base64').toString('utf8').replace(/\$$/, '');
  return /^[a-z0-9-]+(\.[a-z0-9-]+)+$/i.test(host) ? host : '';
}

function decodeJwt(token) {
  const parts = String(token || '').split('.');
  if (parts.length !== 3) return null;
  try {
    return {
      header: JSON.parse(Buffer.from(parts[0], 'base64url').toString('utf8')),
      payload: JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8')),
      signingInput: Buffer.from(`${parts[0]}.${parts[1]}`),
      signature: Buffer.from(parts[2], 'base64url')
    };
  } catch {
    return null;
  }
}

async function loadJwks(url, fetchImpl) {
  const hit = jwksCache.get(url);
  if (hit && Date.now() - hit.t < JWKS_TTL_MS) return hit.keys;
  const res = await fetchImpl(url);
  if (!res.ok) throw new Error('jwks_unavailable');
  const body = await res.json();
  const keys = Array.isArray(body.keys) ? body.keys : [];
  jwksCache.set(url, { t: Date.now(), keys });
  return keys;
}

// Throws a short error code on any failure; returns { userId, claims } when valid.
// opts.jwks / opts.issuer exist so tests can run without the network.
export async function verifyClerkToken(token, opts = {}) {
  const { publishableKey, issuer: issuerOpt, jwks, fetchImpl = fetch, now = Date.now() } = opts;
  const host = clerkFrontendApi(publishableKey);
  const issuer = issuerOpt || (host ? `https://${host}` : '');
  if (!issuer) throw new Error('auth_not_configured');
  const jwt = decodeJwt(token);
  if (!jwt || jwt.header.alg !== 'RS256') throw new Error('invalid_token');
  const keys = jwks || await loadJwks(`${issuer}/.well-known/jwks.json`, fetchImpl);
  const jwk = keys.find(k => k && k.kid === jwt.header.kid && k.kty === 'RSA');
  if (!jwk) throw new Error('unknown_key');
  const key = await subtle.importKey(
    'jwk',
    { kty: 'RSA', n: jwk.n, e: jwk.e, alg: 'RS256', ext: true },
    { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' },
    false,
    ['verify']
  );
  const ok = await subtle.verify('RSASSA-PKCS1-v1_5', key, jwt.signature, jwt.signingInput);
  if (!ok) throw new Error('bad_signature');
  const claims = jwt.payload;
  const t = Math.floor(now / 1000);
  if (claims.iss !== issuer) throw new Error('invalid_issuer');
  if (!(typeof claims.exp === 'number' && claims.exp + LEEWAY_SEC > t)) throw new Error('token_expired');
  if (typeof claims.nbf === 'number' && claims.nbf - LEEWAY_SEC > t) throw new Error('token_not_yet_valid');
  if (!/^user_[A-Za-z0-9]+$/.test(String(claims.sub || ''))) throw new Error('invalid_subject');
  return { userId: claims.sub, claims };
}

// Backend API: primary email + display name for a Clerk user id.
export async function fetchClerkUser(userId, { secretKey, fetchImpl = fetch } = {}) {
  if (!secretKey) throw new Error('auth_not_configured');
  const res = await fetchImpl(`https://api.clerk.com/v1/users/${encodeURIComponent(userId)}`, {
    headers: { Authorization: `Bearer ${secretKey}` }
  });
  if (!res.ok) throw new Error('clerk_user_unavailable');
  const u = await res.json();
  const list = Array.isArray(u.email_addresses) ? u.email_addresses : [];
  const primary = list.find(e => e.id === u.primary_email_address_id) || list[0];
  return {
    id: u.id,
    email: String(primary?.email_address || '').trim().toLowerCase(),
    name: [u.first_name, u.last_name].filter(Boolean).join(' ').trim(),
    imageUrl: typeof u.image_url === 'string' ? u.image_url : ''
  };
}
