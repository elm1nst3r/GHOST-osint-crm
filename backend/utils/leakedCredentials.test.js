process.env.SECRETS_KEY = 'k'.repeat(40);
const { leakRow, leakChanges, openLeak, pathParts, valueAt } = require('./leakedCredentials');
const { isCommonPassword, isCommonHash } = require('./commonPasswords');
const { suggest, sideOf, sideOfLeak, explain } = require('./usernameSuggestions');

test('a password is stored encrypted, and kept when an edit does not send it', () => {
  const { row, error } = leakRow({ login: ' ivan@example.com ', kind: 'password', secret: ' Kestrel#88 ' }, 1);
  expect(error).toBeUndefined();
  expect(row.login).toBe('ivan@example.com');
  expect(JSON.stringify(row)).not.toContain('Kestrel');
  expect(openLeak(row.secret_enc)).toBe(' Kestrel#88 '); // spaces belong to it
  const edited = leakRow({ service: 'shop.example', secret: '' }, 1, { ...row, id: 5 }).row;
  expect(edited).toMatchObject({ login: 'ivan@example.com', service: 'shop.example', kind: 'password', secret_enc: row.secret_enc, secret_fp: row.secret_fp });
  expect(leakRow({ kind: 'none' }, 1, row).row).toMatchObject({ kind: 'none', secret_enc: null, secret_fp: null, secret_common: false });
});

test('what cannot be stored', () => {
  expect(leakRow({ kind: 'password', login: 'x' }, 1).error).toMatch(/Give the password/);
  expect(leakRow({ kind: 'none', login: 'x', secret: 'y' }, 1).error).toMatch(/kind must be/);
  expect(leakRow({ kind: 'none' }, 1).error).toMatch(/login is required/);
  expect(leakRow({ kind: 'none', person_id: 1, business_id: 2 }, 1).error).toMatch(/not both/);
  const stored = leakRow({ kind: 'password', login: 'x', secret: 'Kestrel#88' }, 1).row;
  expect(leakRow({ kind: 'hash' }, 1, stored).error).toMatch(/Give the hash/);
});

test('hex hashes match in either case', () => {
  const [a, b] = ['5F4DCC3B5AA765D61D8327DEB882CF99', ' 5f4dcc3b5aa765d61d8327deb882cf99'].map((secret) => leakRow({ kind: 'hash', login: 'x', secret }, 1).row);
  expect(a.secret_fp).toBe(b.secret_fp);
  expect(a.secret_common).toBe(true); // md5 of "password"
});

test('the audit log says that the password changed, not what it is', () => {
  const before = leakRow({ kind: 'password', login: 'x', secret: 'Kestrel#88' }, 1).row;
  const after = leakRow({ secret: 'Heron#99' }, 1, before).row;
  expect(leakChanges(before, after)).toEqual({ secret: { oldValue: '(hidden)', newValue: '(hidden)' } });
  expect(JSON.stringify(leakChanges(null, after))).not.toMatch(/Heron|l1:|secret_/);
});

test('common passwords and their hashes', () => {
  for (const p of ['123456', 'Password123!', 'P@ssw0rd', 'qwerty2020', 'aaaaaaaa', '19891224', 'пароль1', 'abc', 'letmein']) expect([p, isCommonPassword(p)]).toEqual([p, true]);
  for (const p of ['Kestrel#88', 'correct horse battery', 'ivanpetrov89', 'тайга-1984-север']) expect([p, isCommonPassword(p)]).toEqual([p, false]);
  expect(isCommonHash('E10ADC3949BA59ABBE56E057F20F883E')).toBe(true); // md5 of 123456
  expect(isCommonHash('$2b$10$abcdefghijklmnopqrstuv')).toBe(false);
});

test('taking a password out of a record', () => {
  expect(pathParts('result[2]["pass word"].x')).toEqual(['result', 2, 'pass word', 'x']);
  expect(pathParts('result[')).toBeNull();
  const data = { rows: [{ email: 'a@b.c', password: 'Kestrel#88', line: 'a@b.c:Kestrel#88' }] };
  const { value, blank } = valueAt(data, 'rows[0].password');
  expect(value).toBe('Kestrel#88');
  const out = blank('[moved]');
  expect(out).toEqual({ data: { rows: [{ email: 'a@b.c', password: '[moved]', line: 'a@b.c:Kestrel#88' }] }, remaining: 1 });
  expect(data.rows[0].password).toBe('Kestrel#88');
  for (const path of ['rows', 'rows[1].password', '__proto__.x', 'constructor.name', 'rows[0].nope']) expect(valueAt(data, path)).toBeNull();
});

test('the same uncommon password is a suggestion', () => {
  const person = (id, first, secrets) => ({ ...sideOf('person', { id, first_name: first, last_name: `L${id}`, aliases: [], osint_data: [] }, []), secrets });
  const key = 'f'.repeat(64);
  const pair = [person(1, 'Anna', [{ key, login: 'anna@x.com' }]), person(2, 'Boris', [{ key, login: 'boris@y.com' }])];
  const [s] = suggest(pair);
  expect(s).toMatchObject({ id: 'person:1|person:2|same-password', strength: 'medium' });
  expect(explain(s.reasons)).toBe('Same uncommon password: anna@x.com and boris@y.com');
  expect(s.id).not.toContain(key);
  // Shared by a crowd: a default password.
  expect(suggest(Array.from({ length: 8 }, (_, i) => person(i + 1, `P${i}`, [{ key, login: `p${i}` }])))).toEqual([]);
  // A login nobody owns, by its email address and password.
  const lone = { ...sideOfLeak({ id: 9, login: 'zed@x.com', secret_fp: key }), secrets: [{ key, login: 'zed@x.com' }] };
  expect(suggest([pair[0], lone])[0]).toMatchObject({ b: { type: 'leaked_credential', id: 9 } });
  expect(suggest([lone, { ...lone, id: 10 }])).toEqual([]);
});
