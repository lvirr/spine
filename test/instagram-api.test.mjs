import test from 'node:test';
import assert from 'node:assert/strict';
import worker from '../worker/index.mjs';

// Fake R2 holding one JSON blob (the state object). No network.
function fakeEnv(initial = null) {
  let stored = initial;
  return {
    ADMIN_TOKEN: 'op-test',
    SPINE: {
      async get() { return stored == null ? null : { json: async () => JSON.parse(stored) }; },
      async put(_key, value) { stored = value; }
    },
    read() { return stored == null ? null : JSON.parse(stored); }
  };
}

function call(env, method, path, body, { auth = true } = {}) {
  const headers = { 'content-type': 'application/json' };
  if (auth) headers['x-admin-token'] = 'op-test';
  const init = { method, headers };
  if (body !== undefined) init.body = JSON.stringify(body);
  return worker.fetch(new Request(`https://spine.test${path}`, init), env);
}

const TOKEN = 'EAAG-test-token-value-123';

test('instagram: saving Meta token stores credentials, not a queued post', async () => {
  const env = fakeEnv();
  const res = await call(env, 'POST', '/api/instagram', { token: TOKEN, igUserId: '17841400000' });
  const data = await res.json();
  assert.equal(data.ok, true);
  assert.equal(data.token, true);
  assert.equal(data.igUserId, '17841400000');
  assert.equal(data.media_id, undefined, 'credential save must not return a post id');
  const state = env.read();
  assert.equal(state.instagramPosts.length, 0, 'token must not land in the post queue');
  assert.equal(state.instagramCredentials.token, TOKEN);
});

test('instagram: GET never returns the token value', async () => {
  const env = fakeEnv();
  await call(env, 'POST', '/api/instagram', { token: TOKEN, igUserId: '17841400000' });
  const res = await call(env, 'GET', '/api/instagram');
  const text = await res.text();
  assert.ok(!text.includes(TOKEN), 'token value leaked in GET response');
  const data = JSON.parse(text);
  assert.equal(data.token, true);
  assert.equal(data.igUserId, '17841400000');
  assert.deepEqual(data.posts, []);
});

test('instagram: GET reports no token when none saved', async () => {
  const env = fakeEnv();
  const data = await (await call(env, 'GET', '/api/instagram')).json();
  assert.equal(data.token, false);
  assert.equal(data.igUserId, '');
});

test('instagram: queued post goes to queue without a token key', async () => {
  const env = fakeEnv();
  const res = await call(env, 'POST', '/api/instagram', { type: 'photo', url: 'https://example.com/a.jpg', caption: 'hi' });
  const data = await res.json();
  assert.equal(data.ok, true);
  assert.match(data.id, /^ig_/);
  const state = env.read();
  assert.equal(state.instagramPosts.length, 1);
  assert.equal(state.instagramPosts[0].url, 'https://example.com/a.jpg');
  assert.equal('token' in state.instagramPosts[0], false);
  assert.equal(state.instagramCredentials, undefined);
});

test('instagram: DELETE clears only the token, keeps queued posts', async () => {
  const env = fakeEnv();
  await call(env, 'POST', '/api/instagram', { token: TOKEN, igUserId: '1' });
  await call(env, 'POST', '/api/instagram', { type: 'photo', url: 'https://example.com/a.jpg' });
  const res = await call(env, 'DELETE', '/api/instagram');
  assert.equal((await res.json()).ok, true);
  const state = env.read();
  assert.equal(state.instagramPosts.length, 1, 'clearing token must not wipe the queue');
  assert.equal(state.instagramCredentials.token, undefined);
  const data = await (await call(env, 'GET', '/api/instagram')).json();
  assert.equal(data.token, false);
});

test('instagram: DELETE with queue=1 clears the post queue and keeps the token', async () => {
  const env = fakeEnv();
  await call(env, 'POST', '/api/instagram', { token: TOKEN, igUserId: '1' });
  await call(env, 'POST', '/api/instagram', { type: 'photo', url: 'https://example.com/a.jpg' });
  await call(env, 'DELETE', '/api/instagram?queue=1');
  const state = env.read();
  assert.equal(state.instagramPosts.length, 0);
  assert.equal(state.instagramCredentials.token, TOKEN);
});

test('instagram: legacy token row in queue is migrated out on read', async () => {
  const legacy = {
    active: 'lucianvirtic_pages',
    workspaces: [],
    counters: { booking: 1002, invoice: 1045, draft: 1 },
    bookings: [], invoices: [], drafts: [], activity: [], apps: [],
    instagramPosts: [
      { id: 'ig_new', token: 'EAAG-newest', igUserId: '2', createdAt: '2026-12-23T10:00:00Z' },
      { id: 'ig_old', token: 'EAAG-older', igUserId: '1', createdAt: '2026-12-22T10:00:00Z' },
      { id: 'ig_post', type: 'photo', url: 'https://example.com/a.jpg', createdAt: '2026-12-21T10:00:00Z' }
    ],
    mailInbox: [], mailProductLine: [], mailTemplates: [], productAds: [], assets: [],
    member: { email: 'lucian.virtic@gmail.com', username: 'lucianvirtic', createdAt: '2026-12-01T00:00:00Z', usernameEditedAt: null },
    memberPlan: 'free'
  };
  const env = fakeEnv(JSON.stringify(legacy));
  const data = await (await call(env, 'GET', '/api/instagram')).json();
  assert.equal(data.token, true);
  assert.equal(data.igUserId, '2', 'newest legacy token row wins');
  assert.equal(data.posts.length, 1);
  assert.equal(data.posts[0].id, 'ig_post');
  const state = env.read();
  assert.equal(state.instagramCredentials.token, 'EAAG-newest');
  assert.equal(state.instagramPosts.some(row => 'token' in row), false);
});

test('instagram: requests without the operator token are refused', async () => {
  const env = fakeEnv();
  const res = await call(env, 'POST', '/api/instagram', { token: TOKEN, igUserId: '1' }, { auth: false });
  assert.equal(res.status, 401);
  assert.equal(env.read().instagramCredentials, undefined);
});
