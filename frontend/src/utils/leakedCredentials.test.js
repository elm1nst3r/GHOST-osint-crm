import { describe, expect, it } from 'vitest';
import { leakDraft, leakPayload, leakProblem, loginBeside, secretKind } from './leakedCredentials';

describe('leaked credentials', () => {
  it('an edit without a new password does not send one', () => {
    const stored = { id: 1, login: 'a@x.com', kind: 'password', person_id: 3 };
    const draft = leakDraft(stored);
    expect(leakProblem(draft, stored)).toBeNull();
    expect(leakPayload(draft)).not.toHaveProperty('secret');
    expect(leakPayload({ ...draft, secret: ' x ' }).secret).toBe(' x ');
    expect(leakPayload({ ...draft, kind: 'none', secret: 'x' })).not.toHaveProperty('secret');
  });
  it('says what is missing', () => {
    const draft = leakDraft(null);
    expect(leakProblem(draft)).toBe('login');
    expect(leakProblem({ ...draft, login: 'a' })).toBe('password');
    expect(leakProblem({ ...draft, login: 'a', kind: 'hash' }, { kind: 'password' })).toBe('hash');
    expect(leakProblem({ ...draft, login: 'a', kind: 'none', leak_date: '2019-13' })).toBe('date');
    expect(leakProblem({ ...draft, owner: 'person', kind: 'none' })).toBe('owner');
  });
  it('spots a password field in a record', () => {
    for (const p of ['password', 'rows[0].user_password', 'a["Пароль"]', 'x.pwd', 'x.pass']) expect([p, secretKind(p)]).toEqual([p, 'password']);
    expect(secretKind('rows[2].password_hash')).toBe('hash');
    for (const p of ['passport', 'x.passport_number', 'password_salt', 'email', 'password.name', 'rows[1]']) expect([p, secretKind(p)]).toEqual([p, null]);
  });
  it('finds the login beside it', () => {
    const data = { rows: [{ nick: 'zed', password: 'x' }, { user: 'bob', Email: 'bob@x.com', 'pass word': 'y' }], password: 'z' };
    expect(loginBeside(data, 'rows[0].password')).toBe('zed');
    expect(loginBeside(data, 'rows[1]["pass word"]')).toBe('bob@x.com');
    expect(loginBeside(data, 'password')).toBe('');
  });
});
