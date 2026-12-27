const { COLUMNS, accountRow, movableEntries, takeEntries } = require('./onlineAccounts');

const row = (body, stored) => {
  const r = accountRow(body, stored);
  return r.error ? r : Object.fromEntries(COLUMNS.map((c, i) => [c, r.values[i]]));
};

test('a link is enough, and empty values are stored as nothing', () => {
  expect(row({ url: 'https://twitter.com/Ivan', notes: '' })).toMatchObject({
    platform: 'x', username: 'Ivan', username_key: 'ivan', url: 'https://x.com/Ivan', status: 'unknown', notes: null, evidence: '[]', previous_usernames: '[]',
  });
  expect(row({ username: 'ivan' }).error).toMatch(/platform/);
  expect(row({ url: 'x.com/ivan', person_id: 1, business_id: 2 }).error).toMatch(/not both/);
});

test('an edit keeps what was not sent', () => {
  const stored = { platform: 'x', username: 'ivan', username_key: 'ivan', url: 'https://x.com/ivan', platform_user_id: null, status: 'active',
    notes: 'kept', person_id: 7, evidence: [{ source: 'a' }], previous_usernames: [{ username: 'old' }] };
  expect(row({ status: 'suspended' }, stored)).toMatchObject({ status: 'suspended', notes: 'kept', person_id: 7, url: stored.url, evidence: '[{"source":"a"}]', previous_usernames: '[{"username":"old"}]' });
  expect(row({ username: 'ivan2' }, stored)).toMatchObject({ username_key: 'ivan2', url: 'https://x.com/ivan2' });
  expect(row({ url: 'https://instagram.com/petrov' }, stored)).toMatchObject({ platform: 'instagram', username: 'petrov' });
  expect(row({ person_id: null }, stored).person_id).toBeNull();
});

test('moving entries takes only the wanted accounts, with notes and findings', () => {
  const osint = [
    { type: 'Social Media', value: 'https://x.com/ivan', notes: 'main' },
    { type: 'Twitter', value: '@Ivan', notes: 'again', verified: false, source: { tool_name: 'Finder', query: 'ivan', retrieved_at: '2026-01-02T03:04:05Z' } },
    { type: 'Email', value: 'a@b.org' }, { type: 'Username', value: 'ivan' }, { type: 'Instagram', value: 'ivan' }, null,
  ];
  expect(movableEntries(osint).map((m) => m.index)).toEqual([0, 1, 4]);
  const { accounts, remaining, moved } = takeEntries(osint, [osint[0], osint[1], osint[2]]);
  expect(moved).toBe(2);
  expect(accounts).toHaveLength(1);
  expect(accounts[0]).toMatchObject({ platform: 'x', notes: 'main\nagain', evidence: [{ source: 'Finder', date: '2026-01-02', note: 'Searched: ivan' }] });
  expect(remaining).toEqual([osint[2], osint[3], osint[4], null]);
});
