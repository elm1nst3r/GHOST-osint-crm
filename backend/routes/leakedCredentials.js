// File: backend/routes/leakedCredentials.js
// Logins known from data leaks (online-accounts plan, part 3).
//
// Off until an admin turns it on, and then closed to API tokens. Every member
// of the project sees that an entry exists and whether its password is used
// again. The password itself is only sent by POST /:id/reveal, to the
// project's owners and managers and to admins, and every time is logged.
// GHOST never tries a password anywhere.
const express = require('express');
const router = express.Router();
const { pool } = require('../config/database');
const { requireAuth } = require('../middleware/auth');
const { validateIdParam } = require('../middleware/validation');
const {
  validate, LeakedCredentialCreateSchema, LeakedCredentialUpdateSchema, LeakedCredentialFromRecordSchema,
} = require('../middleware/schemas');
const { apiLimiter } = require('../middleware/rateLimiters');
const { applyProjectScope, requireProjectMember, requireProjectManager } = require('../utils/projectAccess');
const { inTransaction } = require('../utils/db');
const { recordHash } = require('../utils/osintRecords');
const { leaksOn, leakRow, insertLeak, updateLeak, leakChanges, openLeak, valueAt } = require('../utils/leakedCredentials');
const logAudit = require('../utils/logAudit');

router.use(apiLimiter);
router.use(requireAuth, async (req, res, next) => {
  res.set('Cache-Control', 'no-store');
  try {
    if (req.apiToken) return res.status(403).json({ error: 'Leaked credentials are not available to API tokens', code: 'session_required' });
    if (!await leaksOn(pool)) return res.status(403).json({ error: 'Leaked credentials are switched off', code: 'leaked_credentials_off' });
    return next();
  } catch (err) {
    return next(err);
  }
});

const fail = (res, err, message) => {
  if (err.statusCode) return res.status(err.statusCode).json({ error: err.message });
  console.error(`${message}:`, err.message);
  return res.status(500).json({ error: message });
};
const problem = (statusCode, message) => Object.assign(new Error(message), { statusCode });

// An account's owner counts as the owner; without one, the entry's own.
const owner = (key) => `CASE WHEN a.person_id IS NOT NULL OR a.business_id IS NOT NULL THEN a.${key} ELSE c.${key} END`;
const FROM = `
  FROM leaked_credentials c
  LEFT JOIN online_accounts a ON a.id = c.account_id
  LEFT JOIN people p ON p.id = ${owner('person_id')}
  LEFT JOIN businesses b ON b.id = ${owner('business_id')}`;
// How many different logins in the project have this password. The same login
// seen in two leaks counts once.
const LOGINS = `(SELECT COUNT(DISTINCT lower(concat_ws('|', o.login, o.service, CASE WHEN o.login IS NULL THEN o.id END)))::int
  FROM leaked_credentials o WHERE o.project_id = c.project_id AND o.secret_fp = c.secret_fp)`;
// Never SELECT c.*: the encrypted password and its fingerprint stay here.
const SELECT = `
  SELECT c.id, c.project_id, p.id AS person_id, b.id AS business_id, c.account_id, c.login, c.service, c.leak_name, c.leak_date,
         c.found_in, c.found_on, c.kind, c.hash_type, c.verification, c.notes, c.created_at, c.updated_at,
         c.secret_common, ${LOGINS} AS same_secret_logins,
         p.first_name, p.patronymic, p.last_name, b.name AS business_name,
         a.platform AS account_platform, a.username AS account_username
  ${FROM}`;

// Whether a password is a common one says something about it, so only those
// who may see it are told.
async function present(req, rows) {
  const allowed = new Map();
  for (const id of new Set(rows.map((r) => r.project_id))) allowed.set(id, !await requireProjectManager(req, id));
  return rows.map(({ secret_common: common, ...r }) => ({
    ...r, can_reveal: allowed.get(r.project_id), ...(allowed.get(r.project_id) ? { common } : {}),
  }));
}
const one = async (req, id) => (await present(req, (await pool.query(`${SELECT} WHERE c.id = $1`, [id])).rows))[0];

// Owner and account must be in the entry's project; an account that has an
// owner decides who the owner is.
async function placeOwner(body, projectId, db = pool) {
  const out = { ...body };
  if (body.account_id) {
    const { rows: [account] } = await db.query('SELECT person_id, business_id FROM online_accounts WHERE id = $1 AND project_id = $2', [body.account_id, projectId]);
    if (!account) throw problem(400, `account ${body.account_id} not found in this project`);
    if (account.person_id || account.business_id) Object.assign(out, account);
  }
  for (const [table, id, name] of [['people', out.person_id, 'person'], ['businesses', out.business_id, 'business']]) {
    if (id && !(await db.query(`SELECT 1 FROM ${table} WHERE id = $1 AND project_id = $2`, [id, projectId])).rows.length) {
      throw problem(400, `${name} ${id} not found in this project`);
    }
  }
  return out;
}

router.get('/', async (req, res) => {
  try {
    const limit = Math.min(Math.max(parseInt(req.query.limit, 10) || 100, 1), 1000);
    const offset = Math.max(parseInt(req.query.offset, 10) || 0, 0);
    const where = [];
    const params = [];
    const add = (sql, value) => { params.push(value); where.push(sql.replaceAll('?', `$${params.length}`)); };
    const scopeErr = await applyProjectScope(req, 'c', where, params);
    if (scopeErr) return res.status(403).json({ error: scopeErr });
    if (req.query.person_id) add('p.id = ?', parseInt(req.query.person_id, 10) || 0);
    if (req.query.business_id) add('b.id = ?', parseInt(req.query.business_id, 10) || 0);
    if (req.query.account_id) add('c.account_id = ?', parseInt(req.query.account_id, 10) || 0);
    if (req.query.kind) add('c.kind = ?', String(req.query.kind));
    if (req.query.owner === 'unknown') where.push('p.id IS NULL AND b.id IS NULL');
    if (req.query.reused === 'true') where.push(`${LOGINS} > 1`);
    if (req.query.q) {
      add(`(c.login ILIKE ? OR c.service ILIKE ? OR c.leak_name ILIKE ? OR c.found_in ILIKE ? OR a.username ILIKE ?
        OR concat_ws(' ', p.first_name, p.last_name) ILIKE ? OR b.name ILIKE ?)`, `%${String(req.query.q).trim().replace(/[\\%_]/g, '\\$&')}%`);
    }
    const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';
    const [list, count] = await Promise.all([
      pool.query(`${SELECT} ${whereSql} ORDER BY c.created_at DESC, c.id DESC LIMIT $${params.length + 1} OFFSET $${params.length + 2}`, [...params, limit, offset]),
      pool.query(`SELECT COUNT(*)::int AS n ${FROM} ${whereSql}`, params),
    ]);
    const total = count.rows[0].n;
    res.json({ data: await present(req, list.rows), meta: { total, limit, offset, hasMore: offset + list.rows.length < total } });
  } catch (err) {
    fail(res, err, 'Failed to fetch leaked credentials');
  }
});

router.get('/:id', validateIdParam, async (req, res) => {
  try {
    const row = await one(req, req.params.id);
    if (!row) return res.status(404).json({ error: 'Leaked credential not found' });
    const accessErr = await requireProjectMember(req, row.project_id);
    if (accessErr) return res.status(403).json({ error: accessErr });
    res.json(row);
  } catch (err) {
    fail(res, err, 'Failed to fetch the leaked credential');
  }
});

// POST /:id/reveal — the password or hash. Logged before it is sent: when the
// log can't be written, nothing is shown.
router.post('/:id/reveal', validateIdParam, async (req, res) => {
  try {
    const { rows: [stored] } = await pool.query('SELECT id, project_id, kind, secret_enc FROM leaked_credentials WHERE id = $1', [req.params.id]);
    if (!stored) return res.status(404).json({ error: 'Leaked credential not found' });
    const accessErr = await requireProjectManager(req, stored.project_id);
    if (accessErr) return res.status(403).json({ error: accessErr });
    if (!stored.secret_enc) return res.status(404).json({ error: 'No password or hash is stored here' });
    const secret = openLeak(stored.secret_enc);
    if (secret === null) return res.status(409).json({ error: 'It can no longer be read: SECRETS_KEY on the server has changed since it was stored', code: 'unreadable' });
    await pool.query(
      `INSERT INTO audit_logs (entity_type, entity_id, field_name, old_value, new_value, action, user_id)
       VALUES ('leaked_credential', $1, 'secret', NULL, $2, 'view', $3)`, [stored.id, `${stored.kind} shown`, req.session.userId]);
    res.json({ id: stored.id, kind: stored.kind, secret });
  } catch (err) {
    fail(res, err, 'Failed to show it');
  }
});

router.post('/', validate(LeakedCredentialCreateSchema), async (req, res) => {
  try {
    const { project_id: projectId, ...body } = req.body;
    const accessErr = await requireProjectMember(req, projectId);
    if (accessErr) return res.status(403).json({ error: accessErr });
    const { values, error } = leakRow(await placeOwner(body, projectId), projectId);
    if (error) return res.status(400).json({ error });
    const created = await insertLeak(pool, projectId, values);
    await logAudit('leaked_credential', created.id, 'create', leakChanges(null, created), req.session.userId);
    res.status(201).json(await one(req, created.id));
  } catch (err) {
    fail(res, err, 'Failed to save the leaked credential');
  }
});

// POST /from-record — takes a password out of a saved record: it becomes a
// leaked credential of that person, and the record keeps a note in its place.
router.post('/from-record', validate(LeakedCredentialFromRecordSchema), async (req, res) => {
  try {
    const { record_id: recordId, path, ...body } = req.body;
    const done = await inTransaction(async (db) => {
      const { rows: [record] } = await db.query(
        `SELECT r.*, p.project_id FROM osint_records r JOIN people p ON p.id = r.person_id WHERE r.id = $1 FOR UPDATE OF r`, [recordId]);
      if (!record) throw problem(404, 'Record not found');
      const accessErr = await requireProjectMember(req, record.project_id);
      if (accessErr) throw problem(403, accessErr);
      const found = valueAt(record.data, path);
      if (!found) throw problem(400, 'There is no text at that place in the record');
      const { values, error } = leakRow(await placeOwner({ person_id: record.person_id, ...body, secret: found.value }, record.project_id, db), record.project_id);
      if (error) throw problem(400, error);
      const created = await insertLeak(db, record.project_id, values);
      const { data, remaining } = found.blank(`[leaked credential #${created.id}]`);
      await db.query('UPDATE osint_records SET data = $1, data_hash = $2 WHERE id = $3', [JSON.stringify(data), recordHash(data), record.id]);
      return { record, created, data, remaining };
    });
    await logAudit('leaked_credential', done.created.id, 'create', leakChanges(null, done.created), req.session.userId);
    await logAudit('person', done.record.person_id, 'update', {
      osint_records: { oldValue: null, newValue: `record ${done.record.id}: ${path} moved to leaked credential ${done.created.id}` },
    }, req.session.userId);
    res.status(201).json({ credential: await one(req, done.created.id), data: done.data, remaining: done.remaining });
  } catch (err) {
    fail(res, err, 'Failed to move the password');
  }
});

// PUT /:id — only what is sent changes.
router.put('/:id', validateIdParam, validate(LeakedCredentialUpdateSchema), async (req, res) => {
  try {
    const { rows: [stored] } = await pool.query('SELECT * FROM leaked_credentials WHERE id = $1', [req.params.id]);
    if (!stored) return res.status(404).json({ error: 'Leaked credential not found' });
    const accessErr = await requireProjectMember(req, stored.project_id);
    if (accessErr) return res.status(403).json({ error: accessErr });
    const { person_id: person, business_id: business, account_id: account } = { ...stored, ...req.body };
    const body = await placeOwner({ ...req.body, person_id: person, business_id: business, account_id: account }, stored.project_id);
    const { values, error } = leakRow(body, stored.project_id, stored);
    if (error) return res.status(400).json({ error });
    const updated = await updateLeak(pool, stored.id, values);
    if (!updated) return res.status(404).json({ error: 'Leaked credential not found' });
    await logAudit('leaked_credential', stored.id, 'update', leakChanges(stored, updated), req.session.userId);
    res.json(await one(req, stored.id));
  } catch (err) {
    fail(res, err, 'Failed to save the leaked credential');
  }
});

router.delete('/:id', validateIdParam, async (req, res) => {
  try {
    const { rows: [stored] } = await pool.query('SELECT * FROM leaked_credentials WHERE id = $1', [req.params.id]);
    if (!stored) return res.status(404).json({ error: 'Leaked credential not found' });
    const accessErr = await requireProjectMember(req, stored.project_id);
    if (accessErr) return res.status(403).json({ error: accessErr });
    await pool.query('DELETE FROM leaked_credentials WHERE id = $1', [stored.id]);
    await logAudit('leaked_credential', stored.id, 'delete', leakChanges(stored, null), req.session.userId);
    res.json({ message: 'Leaked credential deleted' });
  } catch (err) {
    fail(res, err, 'Failed to delete the leaked credential');
  }
});

module.exports = router;
