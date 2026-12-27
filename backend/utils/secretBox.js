// File: backend/utils/secretBox.js
//
// Encryption for integration API keys (issue #96) and authenticator-app
// secrets (issue #90).
//
// At rest: keys in tool_credentials are encrypted with AES-256-GCM under a key
// derived from SECRETS_KEY, or SESSION_SECRET when that isn't set. A database
// dump or backup on its own therefore doesn't leak working API keys. If the
// secret changes, stored keys can no longer be read; decryptAtRest returns
// null and the tool shows as needing its key again. Adding a SECRETS_KEY later
// is safe: what was stored under SESSION_SECRET is still read with it.
//
// For export: a tool-list export "with configuration" encrypts the keys with a
// passphrase the user picks (scrypt + AES-256-GCM), needed again on import.
//
// Leaked credentials (online-accounts plan, part 3) have a key of their own,
// and only from an explicit SECRETS_KEY: an API key can be typed in again, a
// leaked password may not be.
const crypto = require('crypto');

const AT_REST_PREFIX = 'v1:';

const derive = (secret, purpose) => Buffer.from(crypto.hkdfSync('sha256', secret, purpose, 'v1', 32));

function atRestKey(secret = process.env.SECRETS_KEY || process.env.SESSION_SECRET) {
  if (!secret) throw new Error('SECRETS_KEY or SESSION_SECRET must be set to store API keys');
  return derive(secret, 'ghost-tool-credentials');
}

function seal(key, plaintext) {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const data = Buffer.concat([cipher.update(String(plaintext), 'utf8'), cipher.final()]);
  return { iv, tag: cipher.getAuthTag(), data };
}

function open(key, { iv, tag, data }) {
  const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(data), decipher.final()]).toString('utf8');
}

function pack(prefix, key, plaintext) {
  const { iv, tag, data } = seal(key, plaintext);
  return prefix + Buffer.concat([iv, tag, data]).toString('base64');
}

function unpack(prefix, key, stored) {
  if (typeof stored !== 'string' || !stored.startsWith(prefix)) return null;
  try {
    const raw = Buffer.from(stored.slice(prefix.length), 'base64');
    return open(key, { iv: raw.subarray(0, 12), tag: raw.subarray(12, 28), data: raw.subarray(28) });
  } catch {
    return null;
  }
}

const encryptAtRest = (plaintext) => pack(AT_REST_PREFIX, atRestKey(), plaintext);

function decryptAtRest(stored) {
  const { SECRETS_KEY, SESSION_SECRET } = process.env;
  for (const secret of [SECRETS_KEY, SESSION_SECRET].filter(Boolean)) {
    const value = unpack(AT_REST_PREFIX, atRestKey(secret), stored);
    if (value !== null) return value;
  }
  return null;
}

// ── Leaked credentials ───────────────────────────────────────────────────────

const LEAK_PREFIX = 'l1:';
const MIN_KEY = 32;

// Why leaked credentials can't be stored on this server, or null when they can.
const leakKeyProblem = () => {
  const secret = process.env.SECRETS_KEY;
  if (!secret) return 'missing';
  return secret.length < MIN_KEY ? 'short' : null;
};
function leakKey(purpose) {
  const problem = leakKeyProblem();
  if (problem) throw new Error(`SECRETS_KEY is ${problem === 'missing' ? 'not set' : 'too short'}`);
  return derive(process.env.SECRETS_KEY, purpose);
}

const sealLeak = (plaintext) => pack(LEAK_PREFIX, leakKey('ghost-leaked-credentials'), plaintext);
const openLeak = (stored) => (leakKeyProblem() ? null : unpack(LEAK_PREFIX, leakKey('ghost-leaked-credentials'), stored));

// The same for the same password or hash in one project, and nowhere else;
// says nothing about the password without the server's key.
const leakFingerprint = (projectId, kind, secret) => crypto
  .createHmac('sha256', leakKey('ghost-leaked-fingerprint')).update(JSON.stringify([Number(projectId), kind, secret])).digest('hex');

const SCRYPT = { N: 32768, r: 8, p: 1, maxmem: 64 * 1024 * 1024 };

function passphraseKey(passphrase, salt, params = SCRYPT) {
  return crypto.scryptSync(String(passphrase), salt, 32, params);
}

// Returns a JSON-safe envelope.
function encryptWithPassphrase(passphrase, plaintext) {
  if (!passphrase || String(passphrase).length < 8) throw new Error('The passphrase must be at least 8 characters');
  const salt = crypto.randomBytes(16);
  const { iv, tag, data } = seal(passphraseKey(passphrase, salt), plaintext);
  return {
    alg: 'aes-256-gcm',
    kdf: 'scrypt',
    N: SCRYPT.N, r: SCRYPT.r, p: SCRYPT.p,
    salt: salt.toString('base64'),
    iv: iv.toString('base64'),
    tag: tag.toString('base64'),
    data: data.toString('base64'),
  };
}

// Throws 'Wrong passphrase' when it doesn't decrypt.
function decryptWithPassphrase(passphrase, envelope) {
  if (!envelope || envelope.alg !== 'aes-256-gcm' || envelope.kdf !== 'scrypt') throw new Error('Unsupported encryption format');
  const N = Number(envelope.N);
  if (!Number.isInteger(N) || N < 1024 || N > 1048576) throw new Error('Unsupported encryption format');
  try {
    const key = passphraseKey(passphrase, Buffer.from(envelope.salt, 'base64'), { ...SCRYPT, N, r: Number(envelope.r), p: Number(envelope.p) });
    return open(key, {
      iv: Buffer.from(envelope.iv, 'base64'),
      tag: Buffer.from(envelope.tag, 'base64'),
      data: Buffer.from(envelope.data, 'base64'),
    });
  } catch {
    throw new Error('Wrong passphrase');
  }
}

module.exports = {
  encryptAtRest, decryptAtRest, encryptWithPassphrase, decryptWithPassphrase, leakKeyProblem, sealLeak, openLeak, leakFingerprint,
};
