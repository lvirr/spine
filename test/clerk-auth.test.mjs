import assert from 'node:assert/strict';
import { test } from 'node:test';
import { generateKeyPairSync, sign as nodeSign } from 'node:crypto';
import { clerkFrontendApi, verifyClerkToken } from '../plugins/auth/clerk.mjs';
import { airtableConfig, isSafeEmail } from '../plugins/auth/airtable-members.mjs';

// Offline: a generated RSA key stands in for the Clerk instance JWKS.
const HOST = 'test-osprey-1.clerk.accounts.dev';
const ISSUER = `https://${HOST}`;
const PK = `pk_test_${Buffer.from(`${HOST}$`).toString('base64')}`;
const { publicKey, privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
const jwk = { ...publicKey.export({ format: 'jwk' }), kid: 'kid_1', alg: 'RS256', use: 'sig' };
const jwks = [jwk];

const b64 = s => Buffer.from(s).toString('base64url');
function makeToken(claims, { kid = 'kid_1', alg = 'RS256', key = privateKey } = {}) {
  const header = b64(JSON.stringify({ alg, typ: 'JWT', kid }));
  const payload = b64(JSON.stringify(claims));
  const sig = nodeSign('sha256', Buffer.from(`${header}.${payload}`), key).toString('base64url');
  return `${header}.${payload}.${sig}`;
}
const nowSec = Math.floor(Date.now() / 1000);
const good = { iss: ISSUER, sub: 'user_3EUkMoUNc6I5O6fRSzooMORrCBE', exp: nowSec + 60, nbf: nowSec - 10, azp: 'http://localhost:8787' };
const opts = { publishableKey: PK, jwks };

test('publishable key decodes to the Clerk frontend host', () => {
  assert.equal(clerkFrontendApi(PK), HOST);
  assert.equal(clerkFrontendApi('pk_live_!!!'), '');
  assert.equal(clerkFrontendApi('sk_test_whatever'), '');
  assert.equal(clerkFrontendApi(''), '');
});

test('accepts a valid session token and returns the Clerk user id', async () => {
  const r = await verifyClerkToken(makeToken(good), opts);
  assert.equal(r.userId, good.sub);
});

test('rejects a token whose payload was edited after signing', async () => {
  const [h, , s] = makeToken(good).split('.');
  const forged = b64(JSON.stringify({ ...good, sub: 'user_attacker' }));
  await assert.rejects(verifyClerkToken(`${h}.${forged}.${s}`, opts), /bad_signature/);
});

test('rejects expired, not-yet-valid, wrong-issuer and bad-subject tokens', async () => {
  await assert.rejects(verifyClerkToken(makeToken({ ...good, exp: nowSec - 600 }), opts), /token_expired/);
  await assert.rejects(verifyClerkToken(makeToken({ ...good, nbf: nowSec + 600 }), opts), /token_not_yet_valid/);
  await assert.rejects(verifyClerkToken(makeToken({ ...good, iss: 'https://evil.example' }), opts), /invalid_issuer/);
  await assert.rejects(verifyClerkToken(makeToken({ ...good, sub: 'admin' }), opts), /invalid_subject/);
});

test('rejects unknown keys, non-RS256 algorithms and malformed tokens', async () => {
  await assert.rejects(verifyClerkToken(makeToken(good, { kid: 'other' }), opts), /unknown_key/);
  await assert.rejects(verifyClerkToken(makeToken(good, { alg: 'HS256' }), opts), /invalid_token/);
  await assert.rejects(verifyClerkToken('not-a-jwt', opts), /invalid_token/);
  await assert.rejects(verifyClerkToken('', opts), /invalid_token/);
});

test('email guard: plain addresses only, nothing that could break a formula', () => {
  assert.equal(isSafeEmail('a.b+c@gmail.com'), true);
  assert.equal(isSafeEmail("o'hara@example.com"), false);
  assert.equal(isSafeEmail("x' OR '1'='1@a.com"), false);
  assert.equal(isSafeEmail('no-at-sign'), false);
  assert.equal(isSafeEmail('UPPER@example.com'), false);
});

test('airtable store is off until both key and base are set', () => {
  assert.equal(airtableConfig({}).configured, false);
  assert.equal(airtableConfig({ AIRTABLE_API_KEY: 'k' }).configured, false);
  const on = airtableConfig({ AIRTABLE_API_KEY: 'k', AIRTABLE_BASE_ID: 'appX' });
  assert.equal(on.configured, true);
  assert.equal(on.usersTable, 'Users');
  assert.equal(on.membershipsTable, 'Memberships');
});
