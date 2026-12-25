const { detailValues, sentDetails, matchLinks } = require('./linkDetails');
const { LinkDetailsSchema, PersonUpdateSchema, RelationshipUpdateSchema } = require('../middleware/schemas');
const { syncPersonConnections } = require('../routes/relationships');

const row = (id, target, type, note = null) => ({ id, target_type: 'person', target_id: target, relationship_type: type, note });
const want = (target, type, note = null) => ({ target_type: 'person', target_id: target, relationship_type: type, note });

describe('matching a form\'s list to the stored links', () => {
  test('unchanged, note changed, type changed, added and removed', () => {
    const stored = [row(1, 10, 'friend'), row(2, 11, 'family', 'cousin'), row(3, 12, 'friend'), row(4, 13, 'enemy')];
    const { matched, added, removed } = matchLinks(stored, [want(10, 'friend'), want(11, 'family', 'uncle'), want(12, 'associate'), want(14, 'friend')]);
    expect(matched.map(([s, w]) => [s.id, w.target_id])).toEqual([[1, 10], [2, 11], [3, 12]]);
    expect(added.map((w) => w.target_id)).toEqual([14]);
    expect(removed.map((s) => s.id)).toEqual([4]);
  });

  test('two links to one person: exact ones are taken first', () => {
    const { matched, removed } = matchLinks([row(1, 10, 'friend'), row(2, 10, 'employer')], [want(10, 'employer')]);
    expect(matched[0][0].id).toBe(2);
    expect(removed.map((s) => s.id)).toEqual([1]);
  });
});

describe('details that were not sent stay as they are', () => {
  test('only sent ones count, null clears', () => {
    expect(sentDetails({ type: 'x', confidence: undefined })).toEqual({});
    expect(sentDetails({ confidence: null, valid_from: '1998' })).toEqual({ confidence: null, valid_from: '1998' });
    expect(detailValues({ confidence: 0 })).toEqual([0, null, null, null, '[]']);
  });

  test('saving a person without them updates in place and never touches them', async () => {
    const calls = [];
    const db = { query: async (sql, params) => {
      calls.push({ sql, params });
      if (/SELECT project_id FROM people/.test(sql)) return { rows: [{ project_id: 1 }] };
      if (/SELECT id, target_type/.test(sql)) return { rows: [row(5, 2, 'friend')] };
      return { rows: [] };
    } };
    await syncPersonConnections(1, 1, null, [{ person_id: 2, type: 'family' }], db);
    const writes = calls.filter((c) => /^\s*(INSERT|UPDATE|DELETE)/.test(c.sql));
    expect(writes).toHaveLength(1);
    expect(writes[0].sql).toMatch(/UPDATE relationships/);
    expect(writes[0].sql).not.toMatch(/evidence|confidence/);
    expect(writes[0].params[0]).toBe(5);
  });
});

describe('what is accepted', () => {
  const ok = (d) => LinkDetailsSchema.safeParse(d).success;
  test('partial dates, 0 to 100, web addresses only', () => {
    for (const valid_from of ['1998', '2011-03', '2011-03-14', '', null]) expect(ok({ valid_from })).toBe(true);
    for (const valid_from of ['98', '2011-13', '2011-3-1', 'May 2011']) expect(ok({ valid_from })).toBe(false);
    expect(ok({ confidence: 0 })).toBe(true);
    expect(ok({ confidence: 101 })).toBe(false);
    expect(ok({ verification: 'maybe' })).toBe(false);
    expect(ok({ evidence: [{ source: 'Land register', url: 'https://example.org/1', date: '2020', contradicts: true }] })).toBe(true);
    expect(ok({ evidence: [{ source: 'x', url: 'javascript:alert(1)' }] })).toBe(false);
    expect(ok({ evidence: [{ url: 'https://example.org' }] })).toBe(false);
  });

  test('a person\'s connections keep them and their other keys', () => {
    const c = { person_id: 2, type: 'friend', two_way: true, confidence: '80', evidence: [{ source: 'Letter' }] };
    const parsed = PersonUpdateSchema.parse({ firstName: 'A', connections: [c, { type: 'x' }] });
    expect(parsed.connections).toEqual([{ ...c, confidence: 80 }]);
    expect(RelationshipUpdateSchema.parse({ relationship_type: 'friend' })).toEqual({ relationship_type: 'friend' });
  });
});
