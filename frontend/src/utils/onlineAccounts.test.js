import { describe, expect, test } from 'vitest';
import { accountDraft, accountPayload, accountProblem, changeDraft, replacedUsername, ownerName, accountTitle } from './onlineAccounts';

const type = (entries, draft = accountDraft()) => entries.reduce((d, [k, v]) => changeDraft(d, k, v), draft);

describe('the account form', () => {
  test('a pasted link fills in the rest, in either field', () => {
    for (const field of ['url', 'username']) {
      expect(type([[field, 'https://twitter.com/Ivan?s=20']])).toMatchObject({ platform: 'X (Twitter)', username: 'Ivan', url: 'https://x.com/Ivan' });
    }
  });
  test('the link follows the platform and username, unless it was typed', () => {
    const d = type([['platform', 'Instagram'], ['username', '@ivan']]);
    expect(d.url).toBe('https://www.instagram.com/ivan/');
    expect(changeDraft(d, 'platform', 'Telegram').url).toBe('https://t.me/ivan');
    expect(type([['url', 'https://forum.example/u/77'], ['username', 'ivan']]).url).toBe('https://forum.example/u/77');
  });
  test('problems', () => {
    expect(accountProblem(accountDraft())).toBe('platform');
    const ok = type([['url', 'x.com/ivan']]);
    expect(accountProblem(ok)).toBeNull();
    expect(accountProblem({ ...ok, last_seen: 'May' })).toBe('date');
    expect(accountProblem({ ...ok, owner: 'person' })).toBe('owner');
  });
  test('saving: owner, cleared fields and a kept earlier username', () => {
    const account = { platform: 'x', username: 'ivan', url: 'https://x.com/ivan', business_id: 4, notes: 'old', previous_usernames: [{ username: 'first' }] };
    const draft = { ...type([['username', 'ivan2'], ['notes', '']], accountDraft(account)), owner: 'person', owner_id: '7' };
    expect(replacedUsername(account, draft)).toBe('ivan');
    expect(accountPayload(draft, account, '2026-12-27')).toMatchObject({
      platform: 'x', username: 'ivan2', url: 'https://x.com/ivan2', person_id: 7, business_id: null, notes: null,
      previous_usernames: [{ username: 'first' }, { username: 'ivan', until: '2026-12-27' }],
    });
    expect(accountPayload({ ...draft, keepOld: false }, account, '2026-12-27')).not.toHaveProperty('previous_usernames');
  });
});

test('names', () => {
  expect(accountTitle({ platform: 'x', username: 'ivan' })).toBe('X (Twitter): ivan');
  expect(ownerName({ person_id: 1, first_name: 'Ivan', last_name: 'Petrov' })).toBe('Ivan Petrov');
  expect(ownerName({ business_id: 2, business_name: 'Acme' })).toBe('Acme');
  expect(ownerName({})).toBe('');
});
