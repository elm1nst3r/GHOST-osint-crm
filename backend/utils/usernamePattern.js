// Patterns in how people choose usernames (online-accounts plan, part 2).
// Plain rules over what is stored, each with a reason that can be shown:
// ivan.petrov, ivan_petrov, 1van_petrov and ivanpetrov89 share the stem
// "ivanpetrov". Pure: utils/usernameSuggestions.js reads the database.

// Letters written as digits. Only between letters: digits at the end are
// a number (ivan3 is not "ivane").
const DIGIT_LETTERS = { 0: 'o', 1: 'i', 3: 'e', 4: 'a', 5: 's', 7: 't', 8: 'b' };

// Russian, Ukrainian and Belarusian names as people usually type them.
const CYRILLIC = Object.fromEntries(('а a б b в v г g д d е e ё e ж zh з z и i й y к k л l м m н n о o п p р r с s т t у u ф f х kh ц ts ч ch ш sh '
  + 'щ shch ъ  ы y ь  э e ю yu я ya і i ї yi є ye ґ g ў u').split(/ (?=[а-яёіїєґў])/).map((s) => [s[0], s.slice(1).trim()]));
const EXTRA = { ß: 'ss', ø: 'o', ł: 'l', đ: 'd', æ: 'ae', œ: 'oe', ı: 'i' };

// Any text → plain latin letters and digits, for comparing.
const latin = (text) => String(text ?? '').toLowerCase().replace(/[а-яёіїєґў]/g, (c) => CYRILLIC[c] ?? '')
  .replace(/[ßøłđæœı]/g, (c) => EXTRA[c]).normalize('NFD').replace(/\p{M}/gu, '');
const lettersOf = (text) => latin(text).replace(/[^\p{L}]/gu, '');

// Too common to mean anything without a second signal.
const COMMON = new Set(('admin administrator info contact sales support office mail email hello team user username guest test tester demo root webmaster '
  + 'news media press shop store official real thereal gamer gaming player killer ninja king queen boss master lord angel devil dragon wolf tiger lion '
  + 'shadow ghost hunter sniper anonymous anon unknown nobody hacker crypto bitcoin trader music love lover baby princess prince star super mega pro '
  + 'alex alexander alexandra anna andrew andrey anton artem ben boris chris christian daniel dasha david dima dmitry elena emma eric eugene ivan '
  + 'jack james jan jason jennifer jessica john jonas joseph kate katya kevin kim laura lena lisa maria marina mark martin mary max maxim michael '
  + 'mike mohammed muhammad natasha nick nikita nikolai olga oleg oliver paul pavel peter roman sam sara sarah sasha sergey simon sofia stefan '
  + 'steven tanya thomas tim tom victor vlad vladimir yulia').split(/\s+/));
const MIN_STEM = 5;
const EVERYDAY_NUMBER = /^(0+|0*[1-9]|12|123|1234|12345|123456|777|666|69|420|007|11|22|99|100|111|1111|2000)$/;

// "@Ivan.Petrov_89" → its parts, or null when nothing is left to compare.
function takeApart(username, platform = '') {
  let name = String(username ?? '').trim().replace(/^@/, '');
  if (platform === 'mastodon' || platform === 'bluesky') name = name.replace(/@.*$/, '').replace(/\.bsky\.social$/i, '');
  if (platform === 'email') name = name.replace(/@.*$/, '').replace(/\+.*$/, '');
  if (platform === 'discord') name = name.replace(/#\d+$/, '');
  if (platform === 'linkedin') name = name.replace(/^(company|school)\//, '').replace(/-(?=[a-z]*\d)[0-9a-z]{6,12}$/i, '');
  const plain = latin(name);
  const separators = [...new Set(plain.match(/[._-]/g) || [])];
  let rest = plain.replace(/^[._-]+|[._-]+$/g, '');
  let number = '';
  const end = /[._-]*(\d+)$/.exec(rest);
  const start = /^(\d{2,})[._-]*/.exec(rest);
  if (end && end.index > 0) { number = end[1]; rest = rest.slice(0, end.index); } else if (start) { number = start[1]; rest = rest.slice(start[0].length); }
  let swapped = false;
  const words = rest.split(/[^\p{L}\p{N}]+/u).filter(Boolean).map((w) => (/\p{L}/u.test(w)
    ? w.replace(/[0134578]/g, (d) => { swapped = true; return DIGIT_LETTERS[d]; }) : w));
  const stem = words.join('');
  if (!/\p{L}/u.test(stem)) return null;
  return {
    username: String(username).trim(), key: name.toLowerCase(), stem, words, number, separators, digitsAsLetters: swapped,
    reversed: words.length === 2 ? `${words[1]}${words[0]}` : null,
  };
}

// What a number says about someone born on `birth` (YYYY-MM-DD).
function numberMeaning(number, birth) {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(birth || ''));
  if (!m || !number) return null;
  const [, y, mo, d] = m;
  if (number === y || number === y.slice(2)) return 'birthYear';
  return [d + mo, mo + d, d + mo + y, mo + d + y, y + mo + d, d + mo + y.slice(2), mo + d + y.slice(2), y.slice(2) + mo + d].includes(number) ? 'birthDate' : null;
}

// How a stem relates to a name: fullName, initialLast, firstInitial, alias,
// firstName, lastName, or null.
function nameMeaning(stem, person) {
  if (!person) return null;
  const first = lettersOf(person.first_name); const last = lettersOf(person.last_name); const middle = lettersOf(person.patronymic);
  if (first && last) {
    if ([first + last, last + first, middle && first + middle + last, middle && last + first + middle].includes(stem)) return 'fullName';
    if (last.length > 2 && [first[0] + last, last + first[0], middle && first[0] + middle[0] + last, middle && last + first[0] + middle[0]].includes(stem)) return 'initialLast';
    if (first.length > 2 && stem === first + last[0]) return 'firstInitial';
  }
  if ((person.aliases || []).some((a) => lettersOf(a) === stem)) return 'alias';
  if (first && stem === first) return 'firstName';
  if (last && stem === last) return 'lastName';
  if (person.name && lettersOf(person.name) === stem) return 'fullName'; // a business
  return null;
}

const tooCommon = (stem, people = []) => stem.length < MIN_STEM || COMMON.has(stem)
  || people.some((p) => ['firstName', 'lastName'].includes(nameMeaning(stem, p)));

const mode = (list) => {
  const n = new Map();
  for (const v of list) n.set(v, (n.get(v) || 0) + 1);
  return [...n].sort((a, b) => b[1] - a[1])[0]?.[0];
};

// Someone's usernames grouped by stem, most used first.
// uses: [{ username, platform, … }] → [{ stem, meaning, platforms, uses, habits }]
function groupsOf(uses, owner) {
  const groups = new Map();
  for (const use of uses) {
    const p = takeApart(use.username, use.platform);
    if (!p) continue;
    const stem = !groups.has(p.stem) && p.reversed && groups.has(p.reversed) ? p.reversed : p.stem;
    if (!groups.has(stem)) groups.set(stem, []);
    groups.get(stem).push({ ...use, parts: p });
  }
  return [...groups].map(([stem, list]) => {
    const habits = [];
    const count = (f) => list.filter((u) => f(u.parts)).length;
    for (const s of ['.', '_', '-']) if (count((p) => p.separators.includes(s))) habits.push({ code: 'separator', value: s, count: count((p) => p.separators.includes(s)) });
    for (const number of new Set(list.map((u) => u.parts.number).filter(Boolean))) {
      habits.push({ code: 'number', value: number, meaning: numberMeaning(number, owner?.date_of_birth), count: count((p) => p.number === number) });
    }
    if (count((p) => p.digitsAsLetters)) habits.push({ code: 'digitsAsLetters', count: count((p) => p.digitsAsLetters) });
    if (count((p) => p.stem !== stem)) habits.push({ code: 'otherOrder', count: count((p) => p.stem !== stem) });
    return {
      stem, meaning: nameMeaning(stem, owner), habits,
      platforms: [...new Set(list.map((u) => u.platform).filter((x) => x && x !== 'email'))],
      uses: list.map(({ parts, ...use }) => use),
    };
  }).sort((a, b) => b.uses.length - a.uses.length || a.stem.localeCompare(b.stem));
}

// Usernames worth trying by hand: the ones in use first, then variations on
// the most used stem, or on the name when no username is known.
const MAX_VARIANTS = 12;
function variantsOf(uses, owner) {
  const parts = uses.map((u) => takeApart(u.username, u.platform)).filter(Boolean);
  const out = [];
  const add = (v) => { if (v && v.length > 3 && !out.includes(v) && out.length < MAX_VARIANTS) out.push(v); };
  const keys = parts.map((p) => p.key).filter((k) => /^[\w.-]+$/.test(k));
  const known = [...new Set(keys)].sort((a, b) => keys.filter((k) => k === b).length - keys.filter((k) => k === a).length);
  known.slice(0, 6).forEach(add);
  const first = lettersOf(owner?.first_name); const last = lettersOf(owner?.last_name);
  const usable = parts.filter((p) => !COMMON.has(p.stem));
  const best = mode(usable.map((p) => p.stem));
  const words = usable.filter((p) => p.stem === best).map((p) => p.words).sort((a, b) => b.length - a.length)[0]
    || (first && last ? [first, last] : null);
  if (!words) return out;
  // The stem of an unseparated name still splits where the name does.
  const split = words.length === 1 && first && last && [first + last, last + first].includes(words[0])
    ? (words[0] === first + last ? [first, last] : [last, first]) : words;
  const numbers = [...new Set(usable.map((p) => p.number).filter(Boolean))].slice(0, 2);
  const joined = split.length > 1 ? ['', '.', '_', '-'].map((s) => split.join(s)) : [split[0]];
  joined.forEach(add);
  for (const n of numbers) { add(`${joined[0]}${n}`); if (joined[2]) add(`${joined[2]}${n}`); }
  if (!known.length) add(`${first[0]}${last}`);
  return out;
}

// ── Comparing two owners ─────────────────────────────────────────────────────

const digits = (v) => String(v || '').replace(/\D/g, '').replace(/^00/, '');
const samePhone = (a, b) => a.length >= 7 && b.length >= 7 && (a === b || (a.slice(-9) === b.slice(-9) && a.slice(-9).length === 9));

// Two "sides" → { stem, score, strength, reasons } or null. A side:
// { person?, uses: [{ username, platform, parts }], emails, phones, displayNames }
// `crowded`: more than a handful of owners in the project share the stem.
function compareSides(a, b, crowded = () => false) {
  const people = [a.person, b.person].filter(Boolean);
  let best = null;
  for (const x of a.uses) {
    for (const y of b.uses) {
      const straight = x.parts.stem === y.parts.stem;
      const turned = !straight && (x.parts.reversed === y.parts.stem || y.parts.reversed === x.parts.stem);
      if (!straight && !turned) continue;
      const { stem } = x.parts;
      const same = x.parts.key === y.parts.key;
      const common = tooCommon(stem, people) || crowded(stem);
      const reasons = [{ code: same ? 'sameUsername' : turned ? 'otherOrder' : 'sameStem', a: use(x), b: use(y), stem }];
      let score = common ? 0 : same ? 2 : 1;
      const number = x.parts.number;
      if (!same && number.length > 1 && number === y.parts.number && !EVERYDAY_NUMBER.test(number)) { score += 1; reasons.push({ code: 'sameNumber', value: number }); }
      for (const [parts, other] of [[x.parts, b.person], [y.parts, a.person]]) {
        const meaning = numberMeaning(parts.number, other?.date_of_birth);
        if (meaning) { score += 1; reasons.push({ code: meaning, value: parts.number }); break; }
      }
      if (common) reasons.push({ code: 'common', value: stem });
      if (!best || score > best.score) best = { stem, score, reasons };
    }
  }
  const signals = [];
  // An account without an owner against someone's name. Two people with the
  // same name say nothing by this, so only when one side has no name.
  const [named, bare] = a.person && !b.person ? [a, b] : b.person && !a.person ? [b, a] : [null, null];
  if (named) {
    for (const u of bare.uses) {
      const meaning = nameMeaning(u.parts.stem, named.person);
      if (!['fullName', 'initialLast', 'alias'].includes(meaning)) continue;
      const year = numberMeaning(u.parts.number, named.person.date_of_birth);
      if (!best) best = { stem: u.parts.stem, score: 0, reasons: [] };
      signals.push({ code: meaning, value: u.username });
      if (year && !best.reasons.some((r) => r.code === year)) signals.push({ code: year, value: u.parts.number });
      break;
    }
    const full = [lettersOf(`${named.person.first_name || ''}${named.person.last_name || ''}`), lettersOf(`${named.person.last_name || ''}${named.person.first_name || ''}`), lettersOf(named.person.name)];
    const shown = named.person.last_name || named.person.name ? bare.displayNames.find((d) => lettersOf(d) && full.includes(lettersOf(d))) : null;
    if (shown) signals.push({ code: 'displayName', value: shown });
  }
  const email = a.emails.find((e) => b.emails.includes(e));
  const phone = a.phones.find((p) => b.phones.some((q) => samePhone(p, q)));
  if (email || phone) signals.push({ code: 'sameContact', value: email || phone, points: 2 });
  if (!best) {
    // Without a username in common, only what is tied to an account counts.
    if (!named || !signals.length) return null;
    best = { stem: bare.uses[0]?.parts.stem || '', score: 0, reasons: [] };
  }
  const score = best.score + signals.reduce((n, s) => n + (s.points || 1), 0);
  if (score < 1) return null;
  const onlyInitial = score === 1 && signals.length === 1 && signals[0].code === 'initialLast';
  if (onlyInitial) return null;
  return { stem: best.stem, score, strength: score >= 3 ? 'strong' : score === 2 ? 'medium' : 'weak', reasons: [...best.reasons, ...signals.map(({ points, ...s }) => s)] };
}
const use = (u) => ({ username: u.username, platform: u.platform, ...(u.earlier ? { earlier: true } : {}) });

module.exports = { takeApart, numberMeaning, nameMeaning, tooCommon, groupsOf, variantsOf, compareSides, lettersOf, digits };
