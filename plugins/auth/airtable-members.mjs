// DPS Airtable base (appxwsGR6DRlp3uR7): Users = identity + role, Memberships = paid
// access keyed by Clerk user id. Field IDs (not names) are used so renames don't break
// the code. IDs read from the live schema on 2026-12-23; the probe confirmed Airtable
// filter formulas accept these IDs, while a plain name like "primary email" 422s.
const API = 'https://api.airtable.com/v0';

export const USERS = {
  email: 'fldtTAUQ9UWYpdOEV',           // primary field, email
  name: 'fld94tYfEVAHtQmkV',
  createdAt: 'fldBKwkfHsr2iYsKX',       // text, ISO
  avatar: 'fldbM1ya0vKQrBg4r',          // url
  role: 'fldlfgXrDmT2aS16s',            // singleSelect: user | admin
  membershipStatus: 'fldgv5dvVmHBX7B5O', // singleSelect: none | active | cancelled
  subscriptionStatus: 'flduxFtlDS8A5L4eY', // singleSelect: none | active | trialing | canceled
  lastSignInAt: 'fldqNFcEMA8HEC0R1'     // text, ISO
};

export const MEMBERSHIPS = {
  userId: 'fldiK0aAOaf7QQid9',          // text, Clerk user id (user_...)
  status: 'fldGpopYNUA1SYdgD'           // singleSelect: active | cancelled | past_due
};

const EMAIL_RE = /^[a-z0-9._%+-]+@[a-z0-9-]+(\.[a-z0-9-]+)+$/;
const CLERK_ID_RE = /^user_[A-Za-z0-9]+$/;

// Only plain addresses reach a formula string: no quotes, no escapes needed.
export function isSafeEmail(value) {
  const v = String(value || '');
  return v.length <= 254 && EMAIL_RE.test(v);
}

export function airtableConfig(env = process.env) {
  const apiKey = String(env.AIRTABLE_API_KEY || '').trim();
  const baseId = String(env.AIRTABLE_BASE_ID || '').trim();
  return {
    apiKey,
    baseId,
    usersTable: env.AIRTABLE_USERS_TABLE || 'Users',
    membershipsTable: env.AIRTABLE_MEMBERSHIPS_TABLE || 'Memberships',
    configured: !!(apiKey && baseId)
  };
}

async function at(cfg, method, table, { id = '', query = '', body } = {}) {
  const path = `${encodeURIComponent(cfg.baseId)}/${encodeURIComponent(table)}${id ? '/' + encodeURIComponent(id) : ''}`;
  const qs = `returnFieldsByFieldId=true${query ? '&' + query : ''}`;
  const res = await fetch(`${API}/${path}?${qs}`, {
    method,
    headers: { Authorization: `Bearer ${cfg.apiKey}`, 'Content-Type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(`airtable_${res.status}`);
  return data;
}

const first = data => (data && data.records && data.records[0]) || null;

export async function findUserByEmail(cfg, email) {
  if (!isSafeEmail(email)) throw new Error('invalid_email');
  const formula = `LOWER({${USERS.email}})='${email}'`;
  return first(await at(cfg, 'GET', cfg.usersTable, {
    query: `maxRecords=1&filterByFormula=${encodeURIComponent(formula)}`
  }));
}

export async function findActiveMembership(cfg, clerkUserId) {
  if (!CLERK_ID_RE.test(String(clerkUserId || ''))) throw new Error('invalid_subject');
  const formula = `AND({${MEMBERSHIPS.userId}}='${clerkUserId}',{${MEMBERSHIPS.status}}='active')`;
  return first(await at(cfg, 'GET', cfg.membershipsTable, {
    query: `maxRecords=1&filterByFormula=${encodeURIComponent(formula)}`
  }));
}

// Creates the Users row on first sign-in; afterwards refreshes last sign-in and the
// membership mirror. Role is only set on create, so an admin promotion is never reset.
export async function upsertUser(cfg, { email, name = '', avatar = '', membershipStatus = 'none' }) {
  const now = new Date().toISOString();
  const safeAvatar = /^https:\/\/[^\s]{1,2000}$/.test(avatar) ? avatar : '';
  const existing = await findUserByEmail(cfg, email);
  if (existing) {
    const fields = {
      [USERS.lastSignInAt]: now,
      [USERS.membershipStatus]: membershipStatus
    };
    const have = existing.fields || {};
    if (name && !have[USERS.name]) fields[USERS.name] = name;
    if (safeAvatar && !have[USERS.avatar]) fields[USERS.avatar] = safeAvatar;
    await at(cfg, 'PATCH', cfg.usersTable, { id: existing.id, body: { fields, typecast: true } });
    return { id: existing.id, created: false };
  }
  const fields = {
    [USERS.email]: email,
    [USERS.name]: name,
    [USERS.createdAt]: now,
    [USERS.role]: 'user',
    [USERS.membershipStatus]: membershipStatus,
    [USERS.subscriptionStatus]: 'none',
    [USERS.lastSignInAt]: now
  };
  if (safeAvatar) fields[USERS.avatar] = safeAvatar;
  const data = await at(cfg, 'POST', cfg.usersTable, { body: { records: [{ fields }], typecast: true } });
  return { id: first(data)?.id || '', created: true };
}
