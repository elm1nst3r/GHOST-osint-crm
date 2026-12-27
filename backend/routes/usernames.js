// File: backend/routes/usernames.js
// Username patterns (online-accounts plan, part 2): someone's habits, and
// suggestions of who belongs together. Worked out from stored data; nothing
// here contacts a platform, and a suggestion never becomes a link by itself.
const express = require('express');
const router = express.Router();
const { pool } = require('../config/database');
const { requireAuth } = require('../middleware/auth');
const { validate, UsernameSuggestionAcceptSchema, UsernameSuggestionDismissSchema } = require('../middleware/schemas');
const { apiLimiter } = require('../middleware/rateLimiters');
const { requireProjectMember } = require('../utils/projectAccess');
const { inTransaction } = require('../utils/db');
const { accountRow, updateAccount } = require('../utils/onlineAccounts');
const { groupsOf, variantsOf } = require('../utils/usernamePattern');
const { KIND, PERSON, sideOf, suggestionsFor, publicSide, explain } = require('../utils/usernameSuggestions');
const { insertLink } = require('./relationships');
const { leaksVisible, leakRow, updateLeak, leakChanges } = require('../utils/leakedCredentials');
const logAudit = require('../utils/logAudit');

router.use(apiLimiter);

const fail = (res, err, message) => {
  if (err.statusCode) return res.status(err.statusCode).json({ error: err.message });
  console.error(`${message}:`, err);
  return res.status(500).json({ error: message });
};
const problem = (statusCode, message) => Object.assign(new Error(message), { statusCode });

// GET / — one person's or business's usernames, grouped, with their habits
// and usernames worth trying by hand.
router.get('/', requireAuth, async (req, res) => {
  try {
    const personId = parseInt(req.query.person_id, 10) || 0;
    const businessId = parseInt(req.query.business_id, 10) || 0;
    if (Boolean(personId) === Boolean(businessId)) return res.status(400).json({ error: 'Give person_id or business_id' });
    const { rows: [owner] } = personId
      ? await pool.query(`SELECT ${PERSON} FROM people WHERE id = $1`, [personId])
      : await pool.query('SELECT id, project_id, name, email, phone FROM businesses WHERE id = $1', [businessId]);
    if (!owner) return res.status(404).json({ error: 'Not found' });
    const accessErr = await requireProjectMember(req, owner.project_id);
    if (accessErr) return res.status(403).json({ error: accessErr });
    const { rows: accounts } = await pool.query(
      `SELECT * FROM online_accounts WHERE ${personId ? 'person_id' : 'business_id'} = $1 ORDER BY id`, [owner.id]);
    const { uses } = sideOf(personId ? 'person' : 'business', owner, accounts);
    const plain = uses.map(({ parts, ...u }) => u);
    res.json({ groups: groupsOf(plain, owner), try: variantsOf(plain, owner) });
  } catch (err) {
    fail(res, err, 'Failed to look at the usernames');
  }
});

// GET /suggestions — pairs in one project that may belong together.
router.get('/suggestions', requireAuth, async (req, res) => {
  try {
    const projectId = parseInt(req.query.project_id, 10) || 0;
    if (!projectId) return res.status(400).json({ error: 'project_id is required' });
    const accessErr = await requireProjectMember(req, projectId);
    if (accessErr) return res.status(403).json({ error: accessErr });
    const limit = Math.min(Math.max(parseInt(req.query.limit, 10) || 100, 1), 500);
    const about = [['person', parseInt(req.query.person_id, 10)], ['business', parseInt(req.query.business_id, 10)]].filter(([, id]) => id);
    const all = (await suggestionsFor(pool, projectId, { leaks: await leaksVisible(req, pool) }))
      .filter((s) => about.every(([type, id]) => [s.a, s.b].some((side) => side.type === type && side.id === id)));
    const wanted = all.filter((s) => s.dismissed === (req.query.dismissed === 'true'));
    res.json({
      data: wanted.slice(0, limit).map((s) => ({ ...s, a: publicSide(s.a), b: publicSide(s.b), explanation: explain(s.reasons) })),
      meta: { total: wanted.length, dismissed: all.filter((s) => s.dismissed).length },
    });
  } catch (err) {
    fail(res, err, 'Failed to look for suggestions');
  }
});

// POST /suggestions/accept — gives the account its owner, or links the two.
// The reasons are kept as evidence, marked unverified.
router.post('/suggestions/accept', requireAuth, validate(UsernameSuggestionAcceptSchema), async (req, res) => {
  try {
    const { project_id: projectId, id, relationship_type: type, note } = req.body;
    const accessErr = await requireProjectMember(req, projectId);
    if (accessErr) return res.status(403).json({ error: accessErr });
    const done = await inTransaction(async (db) => {
      // Two people accepting at once: the second finds it gone.
      await db.query('SELECT pg_advisory_xact_lock(hashtext($1), $2)', ['username-suggestions', projectId]);
      const s = (await suggestionsFor(db, projectId, { leaks: await leaksVisible(req, db) })).find((x) => x.id === id);
      if (!s) throw problem(404, 'This suggestion no longer applies');
      const evidence = { source: 'Username pattern', date: new Date().toISOString().slice(0, 10), note: note || explain(s.reasons) };
      if (s.b.type === 'online_account') {
        const { rows: [stored] } = await db.query('SELECT * FROM online_accounts WHERE id = $1 FOR UPDATE', [s.b.id]);
        if (!stored || stored.person_id || stored.business_id) throw problem(409, 'This account has an owner by now');
        const { values } = accountRow({
          [s.a.type === 'person' ? 'person_id' : 'business_id']: s.a.id,
          evidence: [...(stored.evidence || []), evidence].slice(-100),
          verification: stored.verification || 'unverified',
        }, stored);
        return { suggestion: s, account: await updateAccount(db, stored.id, values) };
      }
      if (s.b.type === 'leaked_credential') {
        const { rows: [stored] } = await db.query('SELECT * FROM leaked_credentials WHERE id = $1 FOR UPDATE', [s.b.id]);
        if (!stored || stored.person_id || stored.business_id) throw problem(409, 'This login has an owner by now');
        const { values, error } = leakRow({
          [s.a.type === 'person' ? 'person_id' : 'business_id']: s.a.id,
          notes: [stored.notes, evidence.note].filter(Boolean).join('\n').slice(0, 10000),
          verification: stored.verification || 'unverified',
        }, projectId, stored);
        if (error) throw problem(400, error);
        return { suggestion: s, credential: stored, changes: leakChanges(stored, await updateLeak(db, stored.id, values)) };
      }
      if (!type) throw problem(400, 'relationship_type is required');
      const { rows: [link] } = await insertLink(db, {
        projectId, caseId: null, sourceType: s.a.type, sourceId: s.a.id,
        link: { target_type: s.b.type, target_id: s.b.id, relationship_type: type, verification: 'unverified', evidence: [evidence] },
      });
      return { suggestion: s, relationship: link };
    });
    const { a, b } = done.suggestion;
    if (done.account) {
      await logAudit('online_account', done.account.id, 'update', {
        [a.type === 'person' ? 'person_id' : 'business_id']: { oldValue: null, newValue: a.id },
        evidence: { oldValue: JSON.stringify(b.record.evidence || []), newValue: JSON.stringify(done.account.evidence) },
      }, req.session?.userId);
    } else if (done.credential) {
      await logAudit('leaked_credential', done.credential.id, 'update', done.changes, req.session?.userId);
    } else {
      await logAudit(a.type, a.id, 'update', { connections: { oldValue: null, newValue: JSON.stringify(done.relationship) } }, req.session?.userId);
    }
    res.json({ account: done.account || null, relationship: done.relationship || null, credential_id: done.credential?.id ?? null });
  } catch (err) {
    fail(res, err, 'Failed to accept the suggestion');
  }
});

// POST /suggestions/dismiss — hides suggestions, or brings them back.
router.post('/suggestions/dismiss', requireAuth, validate(UsernameSuggestionDismissSchema), async (req, res) => {
  try {
    const { project_id: projectId, ids, dismissed } = req.body;
    const accessErr = await requireProjectMember(req, projectId);
    if (accessErr) return res.status(403).json({ error: accessErr });
    if (dismissed) {
      await pool.query(
        `INSERT INTO dismissed_suggestions (project_id, kind, fingerprint, dismissed_by)
         SELECT $1, $2, f, $4 FROM unnest($3::text[]) AS f ON CONFLICT DO NOTHING`, [projectId, KIND, ids, req.session?.userId || null]);
    } else {
      await pool.query('DELETE FROM dismissed_suggestions WHERE project_id = $1 AND kind = $2 AND fingerprint = ANY($3::text[])', [projectId, KIND, ids]);
    }
    await logAudit('project', projectId, 'update', { [dismissed ? 'dismissed_suggestions' : 'restored_suggestions']: { oldValue: null, newValue: ids.join('\n') } }, req.session?.userId);
    res.json({ ids, dismissed });
  } catch (err) {
    fail(res, err, 'Failed to save the choice');
  }
});

module.exports = router;
