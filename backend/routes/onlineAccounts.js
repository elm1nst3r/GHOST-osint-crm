// File: backend/routes/onlineAccounts.js
// Accounts on social media and other sites (online-accounts plan). At
// /api/online-accounts; /api/account is the signed-in user's own account.
// Nothing here contacts a platform.
const express = require('express');
const router = express.Router();
const { pool } = require('../config/database');
const { requireAuth } = require('../middleware/auth');
const { validateIdParam } = require('../middleware/validation');
const { validate, OnlineAccountCreateSchema, OnlineAccountUpdateSchema, OnlineAccountMoveSchema } = require('../middleware/schemas');
const { apiLimiter } = require('../middleware/rateLimiters');
const { checkCaseProjectConsistency } = require('../utils/projectConsistency');
const { applyProjectScope, requireProjectMember } = require('../utils/projectAccess');
const { inTransaction } = require('../utils/db');
const { COLUMNS, accountRow, insertAccount, updateAccount, movableEntries, takeEntries } = require('../utils/onlineAccounts');
const { accountIdentity, usernameKey, platformFor } = require('../utils/platforms');
const logAudit = require('../utils/logAudit');

router.use(apiLimiter);

// The owner is always in the account's own project, so whoever sees the
// account may see the name.
const SELECT = `
  SELECT a.*, p.first_name, p.patronymic, p.last_name, b.name AS business_name
  FROM online_accounts a
  LEFT JOIN people p ON p.id = a.person_id
  LEFT JOIN businesses b ON b.id = a.business_id`;

const text = (v) => (v != null && typeof v === 'object' ? JSON.stringify(v) : v);
const changesBetween = (before, after) => Object.fromEntries(COLUMNS.filter((c) => c !== 'username_key' && text(before?.[c]) !== text(after?.[c])
  && !(before?.[c] == null && after?.[c] == null)).map((c) => [c, { oldValue: text(before?.[c]), newValue: text(after?.[c]) }]));

// The owner and case must be in the account's project.
async function ownerError(row, projectId) {
  for (const [table, id, name] of [['people', row.person_id, 'person'], ['businesses', row.business_id, 'business']]) {
    if (!id) continue;
    const { rows } = await pool.query(`SELECT 1 FROM ${table} WHERE id = $1 AND project_id = $2`, [id, projectId]);
    if (!rows.length) return `${name} ${id} not found in this project`;
  }
  return checkCaseProjectConsistency(row.case_id, projectId);
}

router.get('/', requireAuth, async (req, res) => {
  try {
    const limit = Math.min(Math.max(parseInt(req.query.limit, 10) || 100, 1), 1000);
    const offset = Math.max(parseInt(req.query.offset, 10) || 0, 0);
    const where = [];
    const params = [];
    const add = (sql, value) => { params.push(value); where.push(sql.replaceAll('?', `$${params.length}`)); };
    const scopeErr = await applyProjectScope(req, 'a', where, params);
    if (scopeErr) return res.status(403).json({ error: scopeErr });
    if (req.query.platform) add('a.platform = ?', platformFor(req.query.platform)?.id || String(req.query.platform).toLowerCase());
    if (req.query.username) add('a.username_key = ?', usernameKey(req.query.username));
    if (req.query.status) add('a.status = ?', String(req.query.status));
    if (req.query.person_id) add('a.person_id = ?', parseInt(req.query.person_id, 10) || 0);
    if (req.query.business_id) add('a.business_id = ?', parseInt(req.query.business_id, 10) || 0);
    if (req.query.case_id) add('a.case_id = ?', parseInt(req.query.case_id, 10) || 0);
    if (req.query.owner === 'person') where.push('a.person_id IS NOT NULL');
    if (req.query.owner === 'business') where.push('a.business_id IS NOT NULL');
    if (req.query.owner === 'unknown') where.push('a.person_id IS NULL AND a.business_id IS NULL');
    if (req.query.q) {
      const q = String(req.query.q).trim().replace(/^@/, '').replace(/[\\%_]/g, '\\$&');
      add(`(a.username ILIKE ? OR a.display_name ILIKE ? OR a.url ILIKE ? OR a.platform_user_id ILIKE ? OR a.previous_usernames::text ILIKE ?
        OR concat_ws(' ', p.first_name, p.last_name) ILIKE ? OR b.name ILIKE ?)`, `%${q}%`);
    }
    const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';
    const [list, count, platforms] = await Promise.all([
      pool.query(`${SELECT} ${whereSql} ORDER BY a.created_at DESC, a.id DESC LIMIT $${params.length + 1} OFFSET $${params.length + 2}`, [...params, limit, offset]),
      pool.query(`SELECT COUNT(*)::int AS n FROM online_accounts a LEFT JOIN people p ON p.id = a.person_id LEFT JOIN businesses b ON b.id = a.business_id ${whereSql}`, params),
      // Which platforms there are to filter by, whatever is filtered now.
      (async () => {
        const w = []; const ps = [];
        await applyProjectScope(req, 'a', w, ps);
        return pool.query(`SELECT a.platform, COUNT(*)::int AS count FROM online_accounts a ${w.length ? `WHERE ${w.join(' AND ')}` : ''} GROUP BY 1 ORDER BY 2 DESC, 1`, ps);
      })(),
    ]);
    const total = count.rows[0].n;
    const hasMore = offset + list.rows.length < total;
    res.set('X-Total-Count', String(total));
    res.set('X-Has-More', String(hasMore));
    res.json({ data: list.rows, meta: { total, limit, offset, hasMore, platforms: platforms.rows } });
  } catch (err) {
    console.error('Error fetching online accounts:', err);
    res.status(500).json({ error: 'Failed to fetch online accounts' });
  }
});

// GET /movable — OSINT entries that name an account on a known platform.
router.get('/movable', requireAuth, async (req, res) => {
  try {
    const where = [`jsonb_typeof(p.osint_data) = 'array' AND p.osint_data <> '[]'::jsonb`];
    const params = [];
    const scopeErr = await applyProjectScope(req, 'p', where, params);
    if (scopeErr) return res.status(403).json({ error: scopeErr });
    if (req.query.person_id) { params.push(parseInt(req.query.person_id, 10) || 0); where.push(`p.id = $${params.length}`); }
    const { rows } = await pool.query(
      `SELECT p.id, p.first_name, p.patronymic, p.last_name, p.osint_data FROM people p WHERE ${where.join(' AND ')} ORDER BY p.id`, params);
    res.json(rows.flatMap((p) => movableEntries(p.osint_data).map(({ type, value, notes, account }) => ({
      person_id: p.id, first_name: p.first_name, patronymic: p.patronymic, last_name: p.last_name,
      type, value, notes, platform: account.platform, username: account.username, platform_user_id: account.platform_user_id,
    }))));
  } catch (err) {
    console.error('Error listing movable entries:', err);
    res.status(500).json({ error: 'Failed to look through the OSINT entries' });
  }
});

// POST /move — turns those entries into accounts, person by person. An
// account the person already has gets the notes and findings added.
router.post('/move', requireAuth, validate(OnlineAccountMoveSchema), async (req, res) => {
  try {
    const byPerson = new Map();
    for (const e of req.body.entries) {
      if (!byPerson.has(e.person_id)) byPerson.set(e.person_id, []);
      byPerson.get(e.person_id).push(e);
    }
    const ids = [...byPerson.keys()];
    const people = await pool.query('SELECT id, project_id FROM people WHERE id = ANY($1::int[])', [ids]);
    if (people.rows.length !== ids.length) return res.status(404).json({ error: 'Person not found' });
    for (const projectId of new Set(people.rows.map((p) => p.project_id))) {
      const accessErr = await requireProjectMember(req, projectId);
      if (accessErr) return res.status(403).json({ error: accessErr });
    }
    const done = await inTransaction(async (db) => {
      const results = [];
      for (const id of ids.sort((a, b) => a - b)) {
        const { rows: [person] } = await db.query('SELECT id, project_id, case_id, osint_data FROM people WHERE id = $1 FOR UPDATE', [id]);
        if (!person) continue;
        const { accounts, remaining, moved } = takeEntries(person.osint_data, byPerson.get(id));
        if (!moved) continue;
        const { rows: existing } = await db.query('SELECT * FROM online_accounts WHERE person_id = $1 ORDER BY id', [id]);
        const created = [];
        for (const account of accounts) {
          const same = existing.find((e) => accountIdentity(e) === accountIdentity(account));
          if (same) {
            const { values } = accountRow({
              evidence: [...(same.evidence || []), ...account.evidence].slice(0, 100),
              notes: [same.notes, account.notes].filter(Boolean).join('\n') || null,
            }, same);
            await updateAccount(db, same.id, values);
          } else {
            const { values } = accountRow({ ...account, person_id: id, case_id: person.case_id });
            created.push(await insertAccount(db, person.project_id, values));
          }
        }
        await db.query('UPDATE people SET osint_data = $1, updated_at = CURRENT_TIMESTAMP WHERE id = $2', [JSON.stringify(remaining), id]);
        results.push({ id, moved, created, before: person.osint_data, remaining });
      }
      return results;
    });
    for (const r of done) {
      await logAudit('person', r.id, 'update', { osint_data: { oldValue: JSON.stringify(r.before), newValue: JSON.stringify(r.remaining) } }, req.session?.userId);
      for (const a of r.created) await logAudit('online_account', a.id, 'create', changesBetween(null, a), req.session?.userId);
    }
    res.json({ moved: done.reduce((n, r) => n + r.moved, 0), created: done.reduce((n, r) => n + r.created.length, 0) });
  } catch (err) {
    console.error('Error moving OSINT entries:', err);
    res.status(500).json({ error: 'Failed to move the entries' });
  }
});

router.get('/:id', requireAuth, validateIdParam, async (req, res) => {
  try {
    const { rows } = await pool.query(`${SELECT} WHERE a.id = $1`, [req.params.id]);
    if (!rows.length) return res.status(404).json({ error: 'Online account not found' });
    const accessErr = await requireProjectMember(req, rows[0].project_id);
    if (accessErr) return res.status(403).json({ error: accessErr });
    res.json(rows[0]);
  } catch (err) {
    console.error('Error fetching online account:', err);
    res.status(500).json({ error: 'Failed to fetch online account' });
  }
});

router.post('/', requireAuth, validate(OnlineAccountCreateSchema), async (req, res) => {
  try {
    const { project_id, ...body } = req.body;
    const accessErr = await requireProjectMember(req, project_id);
    if (accessErr) return res.status(403).json({ error: accessErr });
    const { row, values, error } = accountRow(body);
    const problem = error || await ownerError(row, project_id);
    if (problem) return res.status(400).json({ error: problem });
    const created = await insertAccount(pool, project_id, values);
    await logAudit('online_account', created.id, 'create', changesBetween(null, created), req.session?.userId);
    res.status(201).json(created);
  } catch (err) {
    console.error('Error creating online account:', err);
    res.status(500).json({ error: 'Failed to create online account' });
  }
});

// PUT /:id — only what is sent changes.
router.put('/:id', requireAuth, validateIdParam, validate(OnlineAccountUpdateSchema), async (req, res) => {
  try {
    const { rows: [stored] } = await pool.query('SELECT * FROM online_accounts WHERE id = $1', [req.params.id]);
    if (!stored) return res.status(404).json({ error: 'Online account not found' });
    const accessErr = await requireProjectMember(req, stored.project_id);
    if (accessErr) return res.status(403).json({ error: accessErr });
    const { row, values, error } = accountRow(req.body, stored);
    const problem = error || await ownerError(row, stored.project_id);
    if (problem) return res.status(400).json({ error: problem });
    const updated = await updateAccount(pool, stored.id, values);
    if (!updated) return res.status(404).json({ error: 'Online account not found' });
    await logAudit('online_account', stored.id, 'update', changesBetween(stored, updated), req.session?.userId);
    res.json(updated);
  } catch (err) {
    console.error('Error updating online account:', err);
    res.status(500).json({ error: 'Failed to update online account' });
  }
});

router.delete('/:id', requireAuth, validateIdParam, async (req, res) => {
  try {
    const { rows: [stored] } = await pool.query('SELECT * FROM online_accounts WHERE id = $1', [req.params.id]);
    if (!stored) return res.status(404).json({ error: 'Online account not found' });
    const accessErr = await requireProjectMember(req, stored.project_id);
    if (accessErr) return res.status(403).json({ error: accessErr });
    await pool.query('DELETE FROM online_accounts WHERE id = $1', [stored.id]);
    await logAudit('online_account', stored.id, 'delete', changesBetween(stored, null), req.session?.userId);
    res.json({ message: 'Online account deleted successfully' });
  } catch (err) {
    console.error('Error deleting online account:', err);
    res.status(500).json({ error: 'Failed to delete online account' });
  }
});

module.exports = router;
