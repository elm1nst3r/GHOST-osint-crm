// Is a leaked password so common that two logins sharing it says nothing?
// Only used to keep such a password out of the suggestions.
const crypto = require('crypto');

const WORDS = `password passwort passw0rd p@ssw0rd p@ssword pass qwerty qwertz azerty qwertyuiop qwerty123 1q2w3e4r 1q2w3e 1q2w3e4r5t 1qaz2wsx qazwsx zaq12wsx
  q1w2e3r4 asdfgh asdfghjkl zxcvbn zxcvbnm asdf qweasd qweasdzxc abc abc123 abcd abcdef abcdefg a1b2c3 aa123456 letmein welcome admin administrator root
  toor user guest test tester testing demo login access master superman batman spiderman pokemon naruto dragon monkey donkey tiger lion panther eagle
  football baseball basketball soccer hockey liverpool arsenal chelsea barcelona juventus realmadrid iloveyou ilove loveyou love lovely sunshine princess
  shadow michael jordan jennifer jessica ashley daniel thomas robert andrew charlie george maria anna natasha alexander nicole samsung iphone google
  facebook internet computer secret changeme default hello freedom whatever trustno1 starwars mustang ferrari mercedes corvette harley killer hunter
  ranger buster summer winter spring autumn flower cookie pepper ginger cheese chocolate banana orange apple matrix phoenix diamond silver golden
  ninja mynoob solo lovelove пароль йцукен любовь привет наташа марина`.split(/\s+/).filter(Boolean);
const COMMON = new Set(WORDS);
const LEET = { 0: 'o', 1: 'i', 3: 'e', 4: 'a', 5: 's', 7: 't', '@': 'a', $: 's', '!': 'i' };
const plain = (s) => s.replace(/[013457@$!]/g, (c) => LEET[c]);
const RUNS = ['01234567890123456789', '98765432109876543210', 'abcdefghijklmnopqrstuvwxyz', 'qwertyuiopasdfghjklzxcvbnm'];

function isCommonPassword(password) {
  const p = String(password).trim().toLowerCase();
  if (p.length < 6 || new Set(p).size < 3) return true;
  if (/^\d{1,8}$/.test(p)) return true; // short numbers and dates
  if (RUNS.some((run) => run.includes(p))) return true;
  // "Password123!" is "password" with the usual ending.
  const base = p.replace(/[^\p{L}]+$/u, '');
  return [p, base, plain(p), plain(base)].some((v) => COMMON.has(v));
}

// Unsalted hashes of the most common ones.
const HASHES = new Set([...WORDS, '123456', '12345678', '123456789', '1234567890', '111111', '000000', '123123', '654321', 'password1', 'password123', 'Password1', 'Password', 'admin123']
  .flatMap((w) => ['md5', 'sha1', 'sha256'].map((alg) => crypto.createHash(alg).update(w).digest('hex'))));
const isCommonHash = (hash) => HASHES.has(String(hash).trim().toLowerCase());

module.exports = { isCommonPassword, isCommonHash };
