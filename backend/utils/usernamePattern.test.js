const { takeApart, numberMeaning, nameMeaning, tooCommon, groupsOf, variantsOf, compareSides } = require('./usernamePattern');

const ivan = { first_name: 'Ivan', last_name: 'Petrov', date_of_birth: '1989-03-07', aliases: ['Night Owl'] };
const u = (username, platform = 'x', more = {}) => ({ username, platform, parts: takeApart(username, platform), ...more });
const side = (uses, more = {}) => ({ uses, emails: [], phones: [], displayNames: [], ...more });

describe('taking a username apart', () => {
  test('spellings of one name share a stem', () => {
    for (const name of ['ivan.petrov', '@Ivan_Petrov', 'ivanpetrov89', '1van_petr0v', 'ivan-petrov-1989', '89ivanpetrov', '_ivanpetrov_']) {
      expect(takeApart(name).stem).toBe('ivanpetrov');
    }
    expect(takeApart('Иван.Петров').stem).toBe('ivanpetrov');
  });
  test('numbers, order and what a platform adds', () => {
    expect(takeApart('ivan.petrov_89')).toMatchObject({ number: '89', separators: ['.', '_'], digitsAsLetters: false, reversed: 'petrovivan' });
    expect(takeApart('ivan3')).toMatchObject({ stem: 'ivan', number: '3' });
    expect(takeApart('ivan-petrov-1a2b3c45', 'linkedin').stem).toBe('ivanpetrov');
    expect(takeApart('ivan@mastodon.social', 'mastodon').stem).toBe('ivan');
    expect(takeApart('ivan.petrov+shop@example.org', 'email').stem).toBe('ivanpetrov');
    for (const nothing of ['123456', '___', '', null]) expect(takeApart(nothing)).toBeNull();
  });
});

test('numbers against a birth date, stems against a name', () => {
  for (const [n, m] of [['89', 'birthYear'], ['1989', 'birthYear'], ['0703', 'birthDate'], ['070389', 'birthDate'], ['88', null], ['', null]]) expect(numberMeaning(n, ivan.date_of_birth)).toBe(m);
  for (const [s, m] of [['petrovivan', 'fullName'], ['ipetrov', 'initialLast'], ['ivanp', 'firstInitial'], ['nightowl', 'alias'], ['petrov', 'lastName'], ['other', null]]) expect(nameMeaning(s, ivan)).toBe(m);
  expect(nameMeaning('ivanpetrov', { first_name: 'Иван', last_name: 'Петров' })).toBe('fullName');
  expect(nameMeaning('x', { first_name: null, last_name: null })).toBeNull();
  expect(tooCommon('gamer')).toBe(true);
  expect(tooCommon('petrov', [ivan])).toBe(true);
  expect(tooCommon('ivanpetrov', [ivan])).toBe(false);
});

test('someone\'s usernames grouped, with their habits', () => {
  const [group, other] = groupsOf([u('ivan.petrov', 'instagram'), u('ivanpetrov89'), u('petrov_ivan', 'vk'), u('nightowl', 'steam')], ivan);
  expect(group).toMatchObject({ stem: 'ivanpetrov', meaning: 'fullName', platforms: ['instagram', 'x', 'vk'] });
  expect(group.habits).toEqual(expect.arrayContaining([
    { code: 'separator', value: '.', count: 1 }, { code: 'number', value: '89', meaning: 'birthYear', count: 1 }, { code: 'otherOrder', count: 1 },
  ]));
  expect(other).toMatchObject({ stem: 'nightowl', meaning: 'alias' });
});

test('usernames to try: known ones first, then variations', () => {
  const tries = variantsOf([u('ivanpetrov89')], ivan);
  expect(tries[0]).toBe('ivanpetrov89');
  expect(tries).toEqual(expect.arrayContaining(['ivanpetrov', 'ivan.petrov', 'ivan_petrov', 'ivan_petrov89']));
  expect(variantsOf([], ivan)).toEqual(expect.arrayContaining(['ivanpetrov', 'ipetrov']));
  expect(variantsOf([], { name: 'Shop' })).toEqual([]);
});

describe('comparing', () => {
  const person = side([u('ivanpetrov89')], { person: ivan, emails: ['i@example.org'] });
  const codes = (r) => r?.reasons.map((x) => x.code);
  test('an account without an owner', () => {
    const r = compareSides(person, side([u('ivan_petrov', 'telegram')]));
    expect(r).toMatchObject({ stem: 'ivanpetrov', strength: 'medium' });
    expect(codes(r)).toEqual(['sameStem', 'fullName']);
    expect(compareSides(person, side([u('ivan_petrov89', 'telegram')])).strength).toBe('strong');
    expect(codes(compareSides(person, side([u('zzz_top')], { emails: ['i@example.org'] })))).toEqual(['sameContact']);
    expect(compareSides(person, side([u('someoneelse')]))).toBeNull();
    expect(compareSides(person, side([u('ipetrov')]))).toBeNull(); // too little alone
  });
  test('two people', () => {
    const other = (name, more) => side([u(name, 'vk')], { person: { first_name: 'Boris', last_name: 'Orlov' }, ...more });
    expect(codes(compareSides(person, other('ivanpetrov89')))).toEqual(['sameUsername', 'birthYear']);
    const owls = compareSides(side([u('nightowl77')], { person: ivan }), other('night_owl77'));
    expect(codes(owls)).toEqual(['sameStem', 'sameNumber']);
  });
  test('common names need a second signal', () => {
    const a = side([u('gamer')], { person: ivan }); const b = side([u('gamer', 'vk')]);
    expect(compareSides(a, b)).toBeNull();
    expect(compareSides(side([u('gamer4711')], { person: ivan }), side([u('gamer_4711', 'vk')]))).toMatchObject({ strength: 'weak' });
    expect(compareSides(side([u('gamer123')], { person: ivan }), side([u('gamer_123', 'vk')]))).toBeNull();
    expect(compareSides(side([u('nightowl')], { person: ivan }), side([u('nightowl', 'vk')], {}), () => true)?.score).toBe(1); // crowded: only the alias counts
  });
});
