const { sideOf, suggest, explain } = require('./usernameSuggestions');

const person = (id, first_name, last_name, osint = [], accounts = [], more = {}) => sideOf('person', { id, first_name, last_name, osint_data: osint, ...more }, accounts);
const account = (id, platform, username, more = {}) => { const a = { id, platform, username, ...more }; return sideOf('online_account', a, [a]); };
const ids = (list) => list.map((s) => s.id);

test('accounts, earlier names, OSINT entries and email addresses all count', () => {
  const s = person(1, 'Ivan', 'Petrov', [{ type: 'Username', value: '@nightowl' }, { type: 'Twitter', value: 'owl_x' }, { type: 'Email', value: 'Ivan.P@example.org' }, { type: 'Phone', value: '+31 6 1234 5678' }, { type: 'Username', value: 'two words' }, null],
    [{ id: 5, platform: 'vk', username: 'new', previous_usernames: [{ username: 'older' }], linked_email: 'B@example.org' }]);
  expect(s.uses.map((u) => u.username)).toEqual(['new', 'older', '@nightowl', 'owl_x', 'Ivan.P@example.org']);
  expect(s).toMatchObject({ emails: ['ivan.p@example.org', 'b@example.org'], phones: ['31612345678'] });
});

test('suggestions name both sides, strongest first, and skip what is linked', () => {
  const sides = [
    person(1, 'Ivan', 'Petrov', [{ type: 'Email', value: 'ivanpetrov89@example.org' }], [], { date_of_birth: '1989-03-07' }),
    person(2, 'Boris', 'Orlov', [{ type: 'Username', value: 'nightowl' }]),
    person(3, 'Anna', 'Lind', [{ type: 'Username', value: 'night_owl' }]),
    account(9, 'telegram', 'ivan_petrov89'), account(10, 'vk', 'zzz', { linked_phone: '0031 6 1234 5678' }), account(11, 'x', 'ivan_petrov'),
  ];
  const found = suggest(sides);
  expect(ids(found)).toEqual(['person:1|online_account:9|ivanpetrov', 'person:1|online_account:11|ivanpetrov', 'person:2|person:3|nightowl']);
  expect(found[0].strength).toBe('strong');
  expect(explain(found[2].reasons)).toBe('nightowl and night_owl are both based on "nightowl"');
  expect(ids(suggest(sides, (a, b) => a.id === 2 && b.id === 3))).not.toContain('person:2|person:3|nightowl');
});

test('a name many people use counts for nothing', () => {
  const crowd = Array.from({ length: 8 }, (_, i) => person(i + 1, `P${i}`, `Q${i}`, [{ type: 'Username', value: 'shadowfax' }]));
  expect(suggest(crowd)).toEqual([]);
  expect(suggest(crowd.slice(0, 2))).toHaveLength(1);
});
