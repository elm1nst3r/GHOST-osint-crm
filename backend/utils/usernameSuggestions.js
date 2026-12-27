// Usernames in a project: whose are they, and who might belong together
// (online-accounts plan, part 2). The rules are in usernamePattern.js.
const { platformName, accountFromEntry, recogniseUrl } = require('./platforms');
const { takeApart, compareSides, lettersOf, digits } = require('./usernamePattern');

const KIND = 'username';
const CROWD = 6; // owners sharing a stem before it stops meaning much
const MAX_BUCKET = 60;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const lower = (v) => String(v || '').trim().toLowerCase();

const usesOfAccount = (a) => [
  ...(a.username ? [{ username: a.username, platform: a.platform, account_id: a.id }] : []),
  ...(Array.isArray(a.previous_usernames) ? a.previous_usernames : []).filter((p) => p?.username)
    .map((p) => ({ username: p.username, platform: a.platform, account_id: a.id, earlier: true })),
];

// Usernames and the names in email addresses among a person's OSINT entries.
function fromOsint(osintData) {
  const out = { uses: [], emails: [], phones: [] };
  for (const e of Array.isArray(osintData) ? osintData : []) {
    const type = lower(e?.type); const value = String(e?.value ?? '').trim();
    if (!value || value.length > 255) continue;
    const account = accountFromEntry(e.type, value);
    if (account?.username) out.uses.push({ username: account.username, platform: account.platform });
    else if (EMAIL.test(value)) { out.emails.push(lower(value)); out.uses.push({ username: value, platform: 'email' }); }
    else if (/phone|mobile|telefon|телефон/.test(type)) out.phones.push(digits(value));
    else if (/user ?name|nick|handle|логин|никнейм/.test(type) && !/\s/.test(value) && !recogniseUrl(value)) out.uses.push({ username: value, platform: null });
  }
  return out;
}

const withParts = (uses) => {
  const seen = new Set();
  return uses.map((u) => ({ ...u, parts: takeApart(u.username, u.platform) }))
    .filter((u) => u.parts && !seen.has(`${u.platform}:${u.parts.key}`) && seen.add(`${u.platform}:${u.parts.key}`));
};

// Everything one owner's usernames can be read from.
function sideOf(type, record, accounts) {
  const osint = type === 'person' ? fromOsint(record.osint_data) : { uses: [], emails: [], phones: [] };
  return {
    type, id: record.id, record,
    person: type === 'online_account' ? null : record,
    uses: withParts([...accounts.flatMap(usesOfAccount), ...osint.uses]),
    emails: [...new Set([...osint.emails, ...(type === 'business' && record.email ? [lower(record.email)] : []), ...accounts.map((a) => lower(a.linked_email)).filter(Boolean)])],
    phones: [...osint.phones, ...(type === 'business' && record.phone ? [digits(record.phone)] : []), ...accounts.map((a) => digits(a.linked_phone)).filter(Boolean)],
    displayNames: accounts.map((a) => a.display_name).filter(Boolean),
  };
}

const PERSON = 'id, project_id, case_id, first_name, patronymic, last_name, aliases, date_of_birth, osint_data';

// A leaked login that belongs to nobody yet: its email address, phone number
// or username, and the password it was used with.
const usedWith = (c) => ({ key: c.secret_fp, login: c.login || c.service || `#${c.id}` });
function sideOfLeak(c) {
  const login = String(c.login || '').trim();
  const phone = /^[\d\s().+/-]{7,}$/.test(login);
  return {
    type: 'leaked_credential', id: c.id, record: c, person: null, displayNames: [],
    uses: login && !phone && !/\s/.test(login) ? withParts([{ username: login, platform: EMAIL.test(login) ? 'email' : null }]) : [],
    emails: EMAIL.test(login) ? [lower(login)] : [],
    phones: phone ? [digits(login)] : [],
  };
}

async function sidesOf(db, projectId, leaks) {
  const [people, businesses, accounts, credentials] = [
    await db.query(`SELECT ${PERSON} FROM people WHERE project_id = $1 ORDER BY id`, [projectId]),
    await db.query('SELECT id, project_id, case_id, name, email, phone FROM businesses WHERE project_id = $1 ORDER BY id', [projectId]),
    await db.query('SELECT * FROM online_accounts WHERE project_id = $1 ORDER BY id', [projectId]),
    leaks ? await db.query(`SELECT id, person_id, business_id, account_id, login, service, leak_name, verification, notes, secret_common, secret_fp
      FROM leaked_credentials WHERE project_id = $1 ORDER BY id`, [projectId]) : { rows: [] },
  ].map((r) => r.rows);
  const owned = (key) => accounts.reduce((m, a) => (a[key] ? m.set(a[key], [...(m.get(a[key]) || []), a]) : m), new Map());
  const byPerson = owned('person_id'); const byBusiness = owned('business_id');
  const sides = [
    ...people.map((p) => sideOf('person', p, byPerson.get(p.id) || [])),
    ...businesses.map((b) => sideOf('business', b, byBusiness.get(b.id) || [])),
    ...accounts.filter((a) => !a.person_id && !a.business_id).map((a) => sideOf('online_account', a, [a])),
  ];
  const sideAt = new Map(sides.map((s) => [`${s.type}:${s.id}`, s]));
  const accountAt = new Map(accounts.map((a) => [a.id, a]));
  for (const c of credentials) {
    const holder = accountAt.get(c.account_id) || c;
    let side = sideAt.get(holder.person_id ? `person:${holder.person_id}` : holder.business_id ? `business:${holder.business_id}` : `online_account:${c.account_id}`);
    if (!side) sides.push(side = sideOfLeak(c));
    if (c.secret_fp && !c.secret_common) (side.secrets ||= []).push(usedWith(c));
  }
  return sides;
}

// The same uncommon password on both sides. One that many share is a site's
// default or a joke, not a habit.
function samePassword(a, b, crowded) {
  for (const x of a.secrets || []) {
    const y = (b.secrets || []).find((s) => s.key === x.key);
    if (y && !crowded(x.key)) return { code: 'samePassword', a: { username: x.login, platform: null }, b: { username: y.login, platform: null } };
  }
  return null;
}
const strengthOf = (score) => (score >= 3 ? 'strong' : score === 2 ? 'medium' : 'weak');
const OWNERLESS = ['online_account', 'leaked_credential'];

// Pure: sides → suggestions, strongest first. linked(a, b): already connected.
function suggest(sides, linked = () => false) {
  // Only sides that share something are compared, never everyone with everyone.
  const buckets = new Map();
  const put = (key, i) => { if (!buckets.has(key)) buckets.set(key, new Set()); buckets.get(key).add(i); };
  const holders = new Map();
  sides.forEach((s, i) => {
    for (const { parts } of s.uses) {
      put(`s:${parts.stem}`, i); if (parts.reversed) put(`s:${parts.reversed}`, i);
      if (!holders.has(parts.stem)) holders.set(parts.stem, new Set());
      holders.get(parts.stem).add(i);
    }
    for (const { key } of s.secrets || []) {
      put(`k:${key}`, i);
      if (!holders.has(key)) holders.set(key, new Set());
      holders.get(key).add(i);
    }
    s.emails.forEach((e) => put(`e:${e}`, i));
    s.phones.filter((p) => p.length >= 7).forEach((p) => put(`p:${p.slice(-9)}`, i));
    s.displayNames.forEach((d) => lettersOf(d) && put(`s:${lettersOf(d)}`, i));
    const p = s.person;
    if (!p) return;
    const first = lettersOf(p.first_name); const last = lettersOf(p.last_name); const middle = lettersOf(p.patronymic);
    const names = first && last ? [first + last, last + first, first[0] + last, last + first[0],
      ...(middle ? [first + middle + last, last + first + middle, first[0] + middle[0] + last, last + first[0] + middle[0]] : [])] : [];
    [...names, lettersOf(p.name), ...(p.aliases || []).map(lettersOf)].filter((n) => n?.length > 2).forEach((n) => put(`s:${n}`, i));
  });
  const crowded = (stem) => (holders.get(stem)?.size || 0) > CROWD;
  const seen = new Set();
  const out = [];
  for (const members of buckets.values()) {
    if (members.size < 2 || members.size > MAX_BUCKET) continue;
    const list = [...members].sort((x, y) => x - y);
    for (let i = 0; i < list.length; i += 1) {
      for (let j = i + 1; j < list.length; j += 1) {
        const [a, b] = [sides[list[i]], sides[list[j]]];
        const pair = `${list[i]}|${list[j]}`;
        // Two accounts or logins nobody owns: there is no one to link yet.
        if (seen.has(pair) || OWNERLESS.includes(a.type)) continue;
        seen.add(pair);
        if (linked(a, b)) continue;
        let found = compareSides(a, b, crowded);
        const password = samePassword(a, b, crowded);
        if (password) {
          const score = (found?.score || 0) + 2;
          found = { stem: found?.stem ?? 'same-password', score, strength: strengthOf(score), reasons: [password, ...(found?.reasons || [])] };
        }
        if (found) out.push({ id: `${a.type}:${a.id}|${b.type}:${b.id}|${found.stem}`, a, b, ...found });
      }
    }
  }
  return out.sort((x, y) => y.score - x.score || (x.id < y.id ? -1 : 1));
}

// leaks: also look at leaked credentials (only when they are switched on, and
// never for an API token).
async function suggestionsFor(db, projectId, { leaks = false } = {}) {
  const sides = await sidesOf(db, projectId, leaks);
  const { rows: links } = await db.query('SELECT source_type, source_id, target_type, target_id FROM relationships WHERE project_id = $1', [projectId]);
  const known = new Set(links.flatMap((l) => {
    const [s, t] = [`${l.source_type}:${l.source_id}`, `${l.target_type}:${l.target_id}`];
    return [`${s}|${t}`, `${t}|${s}`];
  }));
  const { rows: refused } = await db.query('SELECT fingerprint FROM dismissed_suggestions WHERE project_id = $1 AND kind = $2', [projectId, KIND]);
  const dismissed = new Set(refused.map((r) => r.fingerprint));
  return suggest(sides, (a, b) => known.has(`${a.type}:${a.id}|${b.type}:${b.id}`)).map((s) => ({ ...s, dismissed: dismissed.has(s.id) }));
}

// What the API shows of a side.
const publicSide = ({ type, id, record: r }) => ({
  type, id,
  ...(type === 'person' ? { first_name: r.first_name, patronymic: r.patronymic, last_name: r.last_name }
    : type === 'business' ? { name: r.name }
    : type === 'leaked_credential' ? { login: r.login, service: r.service }
      : { platform: r.platform, username: r.username, display_name: r.display_name, url: r.url }),
});

// The reasons in plain English, kept with the link when the caller sends none.
const named = (u) => `${u.username}${u.platform ? ` (${u.platform === 'email' ? 'email' : platformName(u.platform)})` : ''}`;
const REASON = {
  sameUsername: (r) => `Same username: ${named(r.a)} and ${named(r.b)}`,
  sameStem: (r) => `${named(r.a)} and ${named(r.b)} are both based on "${r.stem}"`,
  otherOrder: (r) => `${named(r.a)} and ${named(r.b)} use the same words in another order`,
  sameNumber: (r) => `Same number: ${r.value}`,
  birthYear: (r) => `${r.value} is the birth year`,
  birthDate: (r) => `${r.value} is the date of birth`,
  fullName: (r) => `${r.value} is the full name`,
  initialLast: (r) => `${r.value} is an initial and the last name`,
  alias: (r) => `${r.value} is a known alias`,
  displayName: (r) => `The profile shows the name ${r.value}`,
  samePassword: (r) => `Same uncommon password: ${r.a.username} and ${r.b.username}`,
  sameContact: (r) => `Same contact details: ${r.value}`,
  common: (r) => `"${r.value}" is a common name`,
};
const explain = (reasons) => reasons.map((r) => REASON[r.code](r)).join('. ');

module.exports = { KIND, PERSON, sideOf, sideOfLeak, suggest, suggestionsFor, publicSide, explain };
