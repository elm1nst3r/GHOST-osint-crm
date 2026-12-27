// Leaked credentials in the interface: what to call them, the form's values,
// and spotting a password in a saved record.
import { isPartialDate } from './linkDetails';
import { formatDate } from './format';

export const LEAK_KINDS = ['password', 'hash', 'none'];
export const HASH_TYPES = ['md5', 'sha1', 'sha256', 'sha512', 'ntlm', 'bcrypt', 'scrypt', 'argon2', 'phpass'];
export const LEAK_VERIFICATIONS = ['unverified', 'confirmed', 'disputed', 'refuted'];
// A shown password goes back behind its button after this long.
export const SHOWN_FOR_MS = 60_000;

export const leakTitle = (c) => c.login || c.service || c.account_username || `#${c.id}`;
const day = (date) => (date?.length === 10 ? formatDate(date) : date);
export const leakOrigin = (c) => [c.leak_name, day(c.leak_date)].filter(Boolean).join(', ');
export const leakFound = (c) => [c.found_in, day(c.found_on)].filter(Boolean).join(', ');

const TEXT = ['login', 'service', 'leak_name', 'leak_date', 'found_in', 'found_on', 'hash_type', 'notes'];

export const leakDraft = (c) => ({
  ...Object.fromEntries(TEXT.map((k) => [k, c?.[k] || ''])),
  kind: c?.kind || 'password',
  verification: c?.verification || '',
  secret: '',
  owner: c?.person_id ? 'person' : c?.business_id ? 'business' : '',
  owner_id: c?.person_id || c?.business_id || '',
  account_id: c?.account_id || '',
});

// What's wrong with a draft: a key under leaks.errors, or null.
export function leakProblem(draft, stored = null) {
  if (draft.owner && !draft.owner_id) return 'owner';
  if (!draft.login.trim() && !draft.owner_id && !draft.account_id) return 'login';
  if (draft.kind !== 'none' && !draft.secret && stored?.kind !== draft.kind) return draft.kind;
  if (![draft.leak_date, draft.found_on].every((d) => isPartialDate(d.trim()))) return 'date';
  return null;
}

export const leakPayload = (draft) => ({
  ...Object.fromEntries(TEXT.map((k) => [k, draft[k].trim() || null])),
  kind: draft.kind,
  hash_type: draft.kind === 'hash' ? draft.hash_type.trim() || null : null,
  verification: draft.verification || null,
  person_id: draft.owner === 'person' ? Number(draft.owner_id) : null,
  business_id: draft.owner === 'business' ? Number(draft.owner_id) : null,
  account_id: draft.account_id ? Number(draft.account_id) : null,
  // Not sent when empty, so an edit keeps the stored one. Not trimmed.
  ...(draft.kind !== 'none' && draft.secret ? { secret: draft.secret } : {}),
});

// ── In a saved record ────────────────────────────────────────────────────────

const lastKey = (path) => (path.match(/([^.[\]"]+)"?\]?$/)?.[1] || '').toLowerCase();
const SALT = /salt|соль/;

// Does a record's field look like it holds a password? → 'password', 'hash' or null.
export function secretKind(path) {
  const key = lastKey(path);
  if (SALT.test(key)) return null;
  if (/hash/.test(key)) return 'hash';
  return /passw|^pass$|pwd|passphrase|парол|رمز عبور|كلمة المرور/.test(key) ? 'password' : null;
}

// The login that goes with it: an email, username or phone in the same group
// of fields, in that order.
export function loginBeside(data, path) {
  const parent = path.replace(/(\.?[^.[\]]+|\[(?:"(?:[^"\\]|\\.)*"|\d+)\])$/, '');
  let group = data;
  for (const m of parent.matchAll(/(?:^|\.)([^.[\]]+)|\[(\d+)\]|\[("(?:[^"\\]|\\.)*")\]/g)) {
    group = group?.[m[1] ?? m[2] ?? JSON.parse(m[3])];
  }
  if (!group || typeof group !== 'object') return '';
  const entries = Object.entries(group).filter(([, v]) => ['string', 'number'].includes(typeof v) && String(v).trim());
  for (const wanted of [/e-?mail|почта/, /^(login|user|user_?name|nick(name)?|логин)$/, /phone|mobile|телефон/]) {
    const hit = entries.find(([k]) => wanted.test(k.toLowerCase()));
    if (hit) return String(hit[1]);
  }
  return '';
}
