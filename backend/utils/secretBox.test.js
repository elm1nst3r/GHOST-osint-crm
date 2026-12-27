process.env.SESSION_SECRET = process.env.SESSION_SECRET || 'x'.repeat(40);
const {
  encryptAtRest, decryptAtRest, encryptWithPassphrase, decryptWithPassphrase, leakKeyProblem, sealLeak, openLeak, leakFingerprint,
} = require('./secretBox');

const withEnv = (vars, fn) => {
  const before = { ...process.env };
  for (const [k, v] of Object.entries(vars)) if (v === undefined) delete process.env[k]; else process.env[k] = v;
  try { return fn(); } finally { process.env = before; }
};

test('at-rest round trip, and a different secret cannot read it', () => {
  const sealed = encryptAtRest('api-key-123');
  expect(sealed.startsWith('v1:')).toBe(true);
  expect(sealed).not.toContain('api-key-123');
  expect(decryptAtRest(sealed)).toBe('api-key-123');

  withEnv({ SECRETS_KEY: undefined, SESSION_SECRET: 'another-secret-entirely-0123456789' }, () => expect(decryptAtRest(sealed)).toBeNull());
});

test('a SECRETS_KEY added later still reads what was stored under SESSION_SECRET', () => {
  const sealed = withEnv({ SECRETS_KEY: undefined }, () => encryptAtRest('api-key-123'));
  withEnv({ SECRETS_KEY: 'k'.repeat(40) }, () => {
    expect(decryptAtRest(sealed)).toBe('api-key-123');
    const fresh = encryptAtRest('new');
    expect(decryptAtRest(fresh)).toBe('new');
    withEnv({ SECRETS_KEY: undefined }, () => expect(decryptAtRest(fresh)).toBeNull());
  });
});

test('leaked credentials need a SECRETS_KEY of their own', () => {
  withEnv({ SECRETS_KEY: undefined }, () => {
    expect(leakKeyProblem()).toBe('missing');
    expect(() => sealLeak('x')).toThrow(/SECRETS_KEY/);
    expect(openLeak('l1:AAAA')).toBeNull();
  });
  withEnv({ SECRETS_KEY: 'short' }, () => expect(leakKeyProblem()).toBe('short'));
  const sealed = withEnv({ SECRETS_KEY: 'k'.repeat(40) }, () => {
    const s = sealLeak(' Tr0ub4dor ');
    expect(openLeak(s)).toBe(' Tr0ub4dor ');
    expect(decryptAtRest(s)).toBeNull(); // not the key of the tool credentials
    return s;
  });
  withEnv({ SECRETS_KEY: 'z'.repeat(40) }, () => expect(openLeak(sealed)).toBeNull());
});

test('fingerprints match within a project only', () => withEnv({ SECRETS_KEY: 'k'.repeat(40) }, () => {
  const fp = leakFingerprint(1, 'password', 'hunter2');
  expect(leakFingerprint('1', 'password', 'hunter2')).toBe(fp);
  for (const other of [[2, 'password', 'hunter2'], [1, 'hash', 'hunter2'], [1, 'password', 'Hunter2']]) expect(leakFingerprint(...other)).not.toBe(fp);
}));

test('tampered or foreign values decrypt to null', () => {
  const sealed = encryptAtRest('k');
  expect(decryptAtRest(`${sealed.slice(0, -4)}AAAA`)).toBeNull();
  expect(decryptAtRest('plaintext')).toBeNull();
  expect(decryptAtRest(null)).toBeNull();
});

test('passphrase round trip', () => {
  const env = encryptWithPassphrase('correct horse', JSON.stringify({ a: 1 }));
  expect(JSON.stringify(env)).not.toContain('"a"');
  expect(JSON.parse(decryptWithPassphrase('correct horse', env))).toEqual({ a: 1 });
});

test('wrong passphrase, short passphrase and odd envelopes are rejected', () => {
  const env = encryptWithPassphrase('correct horse', 'x');
  expect(() => decryptWithPassphrase('wrong horse!', env)).toThrow('Wrong passphrase');
  expect(() => encryptWithPassphrase('short', 'x')).toThrow(/at least 8/);
  expect(() => decryptWithPassphrase('correct horse', { ...env, kdf: 'md5' })).toThrow(/Unsupported/);
  expect(() => decryptWithPassphrase('correct horse', { ...env, N: 2 ** 30 })).toThrow(/Unsupported/);
});
