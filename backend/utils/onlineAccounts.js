// Storing an online account: shared by the route, the import and moving
// OSINT entries over (online-accounts plan).
const { resolveAccount, accountIdentity, accountFromEntry } = require('./platforms');
const { toColumn } = require('./linkDetails');

const FIELDS = ['display_name', 'status', 'confidence', 'verification', 'linked_email', 'linked_phone', 'created_on',
  'first_seen', 'last_seen', 'last_checked', 'previous_usernames', 'evidence', 'notes', 'case_id', 'person_id', 'business_id'];
const IDENTITY = ['platform', 'username', 'username_key', 'platform_user_id', 'url'];
const COLUMNS = [...IDENTITY, ...FIELDS];

const ERRORS = {
  platform: 'platform is required: name it, or give a link to a known platform',
  account: 'username, platform_user_id or url is required',
  url: 'url must be a web address (http:// or https://)',
};

const column = (name, value) => {
  if (name === 'evidence') return toColumn('evidence', value);
  if (name === 'previous_usernames') return JSON.stringify(Array.isArray(value) ? value : []);
  if (name === 'status') return value || 'unknown';
  return value === '' ? null : value ?? null;
};

// body → { values } in COLUMNS order, or { error }. `stored`: the row being
// edited; what isn't sent keeps its value.
function accountRow(body, stored = null) {
  const sent = (k) => body[k] !== undefined;
  const pick = (k) => (sent(k) ? body[k] : stored?.[k]);
  // A new username on a stored account needs its link rebuilt, unless one
  // was sent with it (and the other way round).
  const renamed = stored && sent('username') && body.username !== stored.username && !sent('url');
  const relinked = stored && sent('url') && body.url !== stored.url && !sent('username');
  const account = resolveAccount({
    platform: relinked && !sent('platform') ? undefined : pick('platform'),
    username: relinked ? undefined : pick('username'),
    platform_user_id: relinked && !sent('platform_user_id') ? undefined : pick('platform_user_id'),
    url: renamed ? undefined : pick('url'),
  });
  if (account.error) return { error: ERRORS[account.error] };
  if (pick('person_id') && pick('business_id')) return { error: 'An account belongs to a person or a business, not both' };
  const row = { ...Object.fromEntries(FIELDS.map((k) => [k, pick(k)])), ...account };
  return { row, values: COLUMNS.map((k) => column(k, row[k])) };
}

async function insertAccount(db, projectId, values) {
  const { rows } = await db.query(
    `INSERT INTO online_accounts (project_id, ${COLUMNS.join(', ')})
     VALUES ($1, ${COLUMNS.map((_, i) => `$${i + 2}`).join(', ')}) RETURNING *`, [projectId, ...values]);
  return rows[0];
}

async function updateAccount(db, id, values) {
  const { rows } = await db.query(
    `UPDATE online_accounts SET ${COLUMNS.map((c, i) => `${c} = $${i + 2}`).join(', ')} WHERE id = $1 RETURNING *`, [id, ...values]);
  return rows[0];
}

// ── Moving OSINT entries over ────────────────────────────────────────────────

const day = (v) => (/^\d{4}-\d{2}-\d{2}/.test(String(v || '')) ? String(v).slice(0, 10) : null);

// Where an entry was found, as an account's evidence.
function evidenceOf(entry) {
  const found = Array.isArray(entry.sources) ? entry.sources : entry.source ? [entry.source] : [];
  return found.filter(Boolean).slice(0, 100).map((s) => ({
    source: String(s.tool_name || s.integration_id || 'OSINT tool').slice(0, 500),
    date: day(s.retrieved_at),
    note: [s.query && `Searched: ${s.query}`, ...(s.record_sources || [])].filter(Boolean).join(' · ').slice(0, 5000) || null,
  }));
}

// A person's entries that name an account on a known platform:
// [{ index, type, value, notes, account }].
const movableEntries = (osintData) => (Array.isArray(osintData) ? osintData : [])
  .map((e, index) => ({ e, index, account: e && accountFromEntry(e.type, e.value) }))
  .filter((x) => x.account && !x.account.error)
  .map(({ e, index, account }) => ({ index, type: e.type, value: e.value, notes: e.notes || '', account }));

// Takes the wanted entries ([{ type, value }]) off a person's list.
// → { accounts: [{ …identity, notes, evidence, verification }], remaining }
function takeEntries(osintData, wanted) {
  const list = Array.isArray(osintData) ? osintData : [];
  const key = (e) => `${e.type}\u0000${e.value}`;
  const want = new Set(wanted.map(key));
  const taken = movableEntries(list).filter((m) => want.has(key(m)));
  const gone = new Set(taken.map((m) => m.index));
  const accounts = new Map();
  for (const m of taken) {
    const entry = list[m.index];
    const id = accountIdentity(m.account);
    const known = accounts.get(id);
    const evidence = evidenceOf(entry);
    if (known) {
      known.evidence.push(...evidence);
      known.notes = [known.notes, m.notes].filter(Boolean).join('\n');
    } else {
      accounts.set(id, { ...m.account, notes: m.notes, evidence, verification: entry.verified === false ? 'unverified' : null });
    }
  }
  return { accounts: [...accounts.values()], remaining: list.filter((_, i) => !gone.has(i)), moved: taken.length };
}

module.exports = { COLUMNS, accountRow, insertAccount, updateAccount, movableEntries, takeEntries };
