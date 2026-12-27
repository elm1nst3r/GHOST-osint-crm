import { expect, test } from 'vitest';
import i18n from '../i18n';
import { placesToTry, reasonText, habitText } from './usernameLinks';

test('only platforms that allow the username and don\'t have it yet', () => {
  const at = (u, accounts) => placesToTry(u, accounts).map((p) => p.platform);
  expect(at('ivan.petrov')).toContain('instagram');
  expect(at('ivan.petrov')).not.toContain('x');
  expect(at('ivan_petrov', [{ platform: 'x', username: '@Ivan_Petrov' }])).not.toContain('x');
  expect(placesToTry('ivan_petrov').find((p) => p.platform === 'telegram').url).toBe('https://t.me/ivan_petrov');
});

test('reasons and habits in words', () => {
  const { t } = i18n;
  expect(reasonText(t, { code: 'sameStem', stem: 'nightowl', a: { username: 'night_owl', platform: 'x' }, b: { username: 'nightowl', platform: null } }))
    .toBe('night_owl (X (Twitter)) and nightowl are both based on “nightowl”');
  expect(habitText(t, { code: 'number', value: '89', meaning: 'birthYear' })).toBe('adds 89 (birth year)');
  expect(habitText(t, { code: 'number', value: '77', meaning: null })).toBe('adds 77');
});
