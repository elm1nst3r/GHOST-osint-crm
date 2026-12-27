// Leaked credentials (online-accounts plan, part 3): shared by the route, the
// export and import, and the suggestions. The password or hash leaves the
// server in two ways only: POST /:id/reveal, and an export with a passphrase.
const { sealLeak, openLeak, leakFingerprint, leakKeyProblem } = require('./secretBox');
const { isCommonPassword, isCommonHash } = require('./commonPasswords');

const LEAKS_KEY = 'leaked_credentials_enabled';

// Switched on by an admin, and the server has a key to encrypt with.
async function leaksOn(db) {
  if (leakKeyProblem()) return false;
  const { rows } = await db.query('SELECT value FROM app_settings WHERE key = $1', [LEAKS_KEY]);
  return rows[0]?.value === 'true';
}
// API tokens (scripts, the MCP server) never get anything from them.
const leaksVisible = async (req, db) => !req.apiToken && leaksOn(db);

const FIELDS = ['person_id', 'business_id', 'account_id', 'login', 'service', 'leak_name', 'leak_date', 'found_in', 'found_on',
  'kind', 'hash_type', 'verification', 'notes'];
const SECRET = ['secret_enc', 'secret_fp', 'secret_common'];
const COLUMNS = [...FIELDS, ...SECRET];

const clean = (v) => { const s = typeof v === 'string' ? v.trim() : v; return s === '' || s === undefined ? null : s; };
// Hashes in hex are the same in either case; a password is kept as it is.
const comparable = (kind, secret) => (kind === 'hash' && /^[0-9a-f]+$/i.test(secret.trim()) ? secret.trim().toLowerCase() : kind === 'hash' ? secret.trim() : secret);

// body → { row, values } in COLUMNS order, or { error }. `stored`: the row
// being edited; what isn't sent keeps its value.
function leakRow(body, projectId, stored = null) {
  const row = Object.fromEntries(FIELDS.map((k) => [k, clean(body[k] !== undefined ? body[k] : stored?.[k])]));
  row.kind = row.kind || 'none';
  if (row.person_id && row.business_id) return { error: 'It belongs to a person or a business, not both' };
  if (!row.login && !row.person_id && !row.business_id && !row.account_id) return { error: 'login is required when it belongs to nobody yet' };
  if (row.kind !== 'hash') row.hash_type = null;
  const secret = body.secret ? String(body.secret) : null;
  if (row.kind === 'none') {
    if (secret) return { error: 'kind must be password or hash when there is one' };
    Object.assign(row, { secret_enc: null, secret_fp: null, secret_common: false });
  } else if (secret) {
    const value = comparable(row.kind, secret);
    if (!value) return { error: `The ${row.kind} is empty` };
    Object.assign(row, {
      secret_enc: sealLeak(value),
      secret_fp: leakFingerprint(projectId, row.kind, value),
      secret_common: row.kind === 'hash' ? isCommonHash(value) : isCommonPassword(value),
    });
  } else {
    if (!stored?.secret_enc || stored.kind !== row.kind) return { error: `Give the ${row.kind}, or set kind to none` };
    for (const k of SECRET) row[k] = stored[k];
  }
  return { row, values: COLUMNS.map((k) => row[k]) };
}

async function insertLeak(db, projectId, values) {
  const { rows } = await db.query(
    `INSERT INTO leaked_credentials (project_id, ${COLUMNS.join(', ')})
     VALUES ($1, ${COLUMNS.map((_, i) => `$${i + 2}`).join(', ')}) RETURNING *`, [projectId, ...values]);
  return rows[0];
}
async function updateLeak(db, id, values) {
  const { rows } = await db.query(
    `UPDATE leaked_credentials SET ${COLUMNS.map((c, i) => `${c} = $${i + 2}`).join(', ')} WHERE id = $1 RETURNING *`, [id, ...values]);
  return rows[0];
}

// For the audit log: which fields changed. Of the password only that it did.
function leakChanges(before, after) {
  const changes = Object.fromEntries(FIELDS.filter((k) => (before?.[k] ?? null) !== (after?.[k] ?? null))
    .map((k) => [k, { oldValue: before?.[k] ?? null, newValue: after?.[k] ?? null }]));
  if ((before?.secret_fp ?? null) !== (after?.secret_fp ?? null)) {
    changes.secret = { oldValue: before?.secret_fp ? '(hidden)' : null, newValue: after?.secret_fp ? '(hidden)' : null };
  }
  return changes;
}

// ── Taking a password out of a saved record ──────────────────────────────────

const PART = /(?:^|\.)([A-Za-z_$][\w$]*)|\[(\d+)\]|\[("(?:[^"\\]|\\.)*")\]/y;
// 'result[2]["pass word"]' → ['result', 2, 'pass word'], or null.
function pathParts(path) {
  const parts = [];
  PART.lastIndex = 0;
  while (PART.lastIndex < path.length) {
    const m = PART.exec(path);
    if (!m) return null;
    try { parts.push(m[1] ?? (m[2] !== undefined ? Number(m[2]) : JSON.parse(m[3]))); } catch { return null; }
  }
  return parts.length ? parts : null;
}

const has = (o, k) => o !== null && typeof o === 'object' && Object.hasOwn(o, k);
const countText = (value, text) => (value !== null && typeof value === 'object'
  ? Object.values(value).reduce((n, v) => n + countText(v, text), 0)
  : Number(['string', 'number'].includes(typeof value) && String(value).includes(text)));

// → { value, blank(marker) → { data, remaining } }, or null when there is no
// text at that path. `remaining`: other places in the record that hold the
// same text (a combined "login:password" line), which stay as they are.
function valueAt(data, path) {
  const parts = pathParts(path);
  if (!parts) return null;
  const copy = structuredClone(data);
  let parent = copy;
  for (const key of parts.slice(0, -1)) { if (!has(parent, key)) return null; parent = parent[key]; }
  const last = parts.at(-1);
  if (!has(parent, last) || !['string', 'number'].includes(typeof parent[last]) || parent[last] === '') return null;
  const value = String(parent[last]);
  return { value, blank: (marker) => { parent[last] = marker; return { data: copy, remaining: countText(copy, value) }; } };
}

module.exports = {
  LEAKS_KEY, FIELDS, leaksOn, leaksVisible, leakKeyProblem, leakRow, insertLeak, updateLeak, leakChanges, openLeak, pathParts, valueAt,
};
