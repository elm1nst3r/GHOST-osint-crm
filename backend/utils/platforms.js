// Social media and other platforms: which one a link belongs to and whose
// profile it is, without asking the platform (online-accounts plan). The same
// profile written several ways (twitter.com, x.com, @name, ?s=20) comes out
// as one account.
//
// Mirrored in backend/utils/platforms.js and frontend/src/utils/platforms.js:
// everything above the last line must stay identical (platforms.test.js).

// How to read a username from the path. Each gets the path's parts and the
// URL, and returns { username } or { id }, with how many parts it used.
const single = (s) => s[0] && { username: s[0], used: 1 };
const at = (s) => s[0]?.length > 1 && s[0].startsWith('@') && { username: s[0].slice(1), used: 1 };
const after = (...words) => (s) => words.includes(s[0]?.toLowerCase()) && s[1] && { username: s[1], used: 2 };
const idAfter = (...words) => (s) => words.includes(s[0]?.toLowerCase()) && s[1] && { id: s[1], used: 2 };
const words = (list) => new Set(list.split(' '));

const PLATFORMS = [
  {
    id: 'x', name: 'X (Twitter)', aliases: ['x', 'twitter'], hosts: ['x.com', 'twitter.com'],
    read: [(s) => s[0] === 'i' && s[1] === 'user' && s[2] && { id: s[2], used: 3 }, single],
    reserved: words('home explore search i intent share hashtag settings messages notifications login signup tos privacy compose about jobs'),
    link: (u) => `https://x.com/${u}`, idLink: (id) => `https://x.com/i/user/${id}`,
  },
  {
    id: 'instagram', name: 'Instagram', aliases: ['instagram', 'insta', 'ig'], hosts: ['instagram.com'],
    read: [after('stories'), single],
    reserved: words('p reel reels stories explore accounts tv direct about developer legal highlights'),
    link: (u) => `https://www.instagram.com/${u}/`,
  },
  {
    id: 'facebook', name: 'Facebook', aliases: ['facebook', 'fb'], hosts: ['facebook.com', 'fb.com'],
    read: [
      (s, url) => s[0] === 'profile.php' && url.searchParams.get('id') && { id: url.searchParams.get('id'), used: 1 },
      (s) => s[0] === 'people' && /^\d+$/.test(s[2] || '') && { id: s[2], used: 3 },
      after('pg'), single,
    ],
    reserved: words('groups pages people watch events marketplace photo photo.php story.php sharer sharer.php share login login.php help permalink.php profile.php media hashtag gaming reel dialog plugins l.php home.php search pg policies privacy'),
    link: (u) => `https://www.facebook.com/${u}`, idLink: (id) => `https://www.facebook.com/profile.php?id=${id}`,
  },
  {
    id: 'tiktok', name: 'TikTok', aliases: ['tiktok'], hosts: ['tiktok.com'], read: [at],
    link: (u) => `https://www.tiktok.com/@${u}`,
  },
  {
    id: 'youtube', name: 'YouTube', aliases: ['youtube', 'yt'], hosts: ['youtube.com'],
    read: [at, idAfter('channel'), after('c', 'user')],
    link: (u) => `https://www.youtube.com/@${u}`, idLink: (id) => `https://www.youtube.com/channel/${id}`,
  },
  {
    // A company page is another account than a person with the same name.
    id: 'linkedin', name: 'LinkedIn', aliases: ['linkedin'], hosts: ['linkedin.com'],
    read: [after('in'), (s) => ['company', 'school'].includes(s[0]) && s[1] && { username: `${s[0]}/${s[1]}`, used: 2 }],
    link: (u) => `https://www.linkedin.com/${u.includes('/') ? u : `in/${u}`}`,
  },
  {
    id: 'telegram', name: 'Telegram', aliases: ['telegram', 'tg'], hosts: ['t.me', 'telegram.me'],
    read: [after('s'), (s) => !s[0]?.startsWith('+') && single(s)],
    reserved: words('joinchat addstickers addemoji share s c proxy socks iv addlist setlanguage bg login boost invoice'),
    link: (u) => `https://t.me/${u}`,
  },
  {
    id: 'vk', name: 'VK', aliases: ['vk', 'vkontakte', 'вк', 'вконтакте'], hosts: ['vk.com', 'vk.ru'],
    read: [(s) => !/^(wall|photo|video|album|topic|doc|audio|club|public|event|clip|market|app)s?-?\d/.test(s[0] || '') && single(s)],
    reserved: words('feed im login search groups friends video music apps market about dev support share.php away.php albums clips'),
    link: (u) => `https://vk.com/${u}`,
  },
  {
    id: 'reddit', name: 'Reddit', aliases: ['reddit'], hosts: ['reddit.com'], read: [after('user', 'u')],
    link: (u) => `https://www.reddit.com/user/${u}`,
  },
  {
    id: 'github', name: 'GitHub', aliases: ['github'], hosts: ['github.com'], read: [single],
    reserved: words('orgs topics search login settings marketplace explore features about pricing sponsors notifications issues pulls enterprise collections trending join security apps new codespaces customer-stories readme contact'),
    link: (u) => `https://github.com/${u}`,
  },
  {
    id: 'discord', name: 'Discord', aliases: ['discord'], hosts: ['discord.com', 'discordapp.com'], read: [idAfter('users')],
    idLink: (id) => `https://discord.com/users/${id}`,
  },
  {
    id: 'snapchat', name: 'Snapchat', aliases: ['snapchat', 'snap'], hosts: ['snapchat.com'], read: [after('add'), at],
    link: (u) => `https://www.snapchat.com/add/${u}`,
  },
  {
    id: 'threads', name: 'Threads', aliases: ['threads'], hosts: ['threads.net', 'threads.com'], read: [at],
    link: (u) => `https://www.threads.net/@${u}`,
  },
  {
    id: 'bluesky', name: 'Bluesky', aliases: ['bluesky', 'bsky'], hosts: ['bsky.app'], read: [after('profile')],
    link: (u) => `https://bsky.app/profile/${u}`,
  },
  {
    // No host of its own: the username includes the server (ivan@mastodon.social).
    id: 'mastodon', name: 'Mastodon', aliases: ['mastodon'], hosts: ['mastodon.social', 'mastodon.online', 'mstdn.social'],
    read: [(s, url) => { const m = at(s); return m && { ...m, username: `${m.username}@${bareHost(url)}` }; }],
    link: (u) => { const [name, server] = u.split('@'); return server ? `https://${server}/@${name}` : null; },
  },
  {
    id: 'steam', name: 'Steam', aliases: ['steam'], hosts: ['steamcommunity.com'], read: [after('id'), idAfter('profiles')],
    link: (u) => `https://steamcommunity.com/id/${u}`, idLink: (id) => `https://steamcommunity.com/profiles/${id}`,
  },
  {
    id: 'twitch', name: 'Twitch', aliases: ['twitch'], hosts: ['twitch.tv'], read: [single],
    reserved: words('directory videos settings p downloads jobs search subscriptions turbo store login signup'),
    link: (u) => `https://www.twitch.tv/${u}`,
  },
  {
    id: 'pinterest', name: 'Pinterest', aliases: ['pinterest'], hosts: ['pinterest.com'], read: [single],
    reserved: words('pin search ideas today business login settings about'),
    link: (u) => `https://www.pinterest.com/${u}/`,
  },
];

const BY_ID = new Map(PLATFORMS.map((p) => [p.id, p]));
const BY_ALIAS = new Map(PLATFORMS.flatMap((p) => [[p.name.toLowerCase(), p], ...p.aliases.map((a) => [a, p])]));
// Parts of a platform's own site that hold no profiles.
const NOT_PROFILES = words('help support developer developers api blog about business ads vm vt cdn status careers docs investor policies l lm');

function bareHost(url) { return url.hostname.toLowerCase().replace(/^(www|m|mobile)\./, ''); }

const platformName = (id) => BY_ID.get(id)?.name || id || '';
// "Twitter", "x", "Instagram" → the platform, or null.
const platformFor = (name) => BY_ALIAS.get(String(name ?? '').trim().toLowerCase()) || null;

// "x.com/ivan", "https://…" → URL, or null when it isn't a web address.
function toUrl(raw) {
  const v = String(raw ?? '').trim();
  if (!v || /\s/.test(v)) return null;
  const full = /^https?:\/\//i.test(v) ? v : /^[\w-]+(\.[\w-]+)+\//.test(v) ? `https://${v}` : null;
  if (!full) return null;
  try { return new URL(full); } catch { return null; }
}

const decode = (part) => { try { return decodeURIComponent(part); } catch { return part; } };

// A link → { platform, username | platform_user_id, exact } or null when it's
// no known platform or no profile. exact: the link is the profile itself, not
// a post or a page below it.
function recogniseUrl(raw) {
  const url = toUrl(raw);
  if (!url) return null;
  const host = bareHost(url);
  const platform = PLATFORMS.find((p) => p.hosts.some((h) => {
    if (host === h) return true;
    return host.endsWith(`.${h}`) && !host.slice(0, -h.length - 1).split('.').some((sub) => NOT_PROFILES.has(sub));
  }));
  if (!platform) return null;
  const parts = url.pathname.split('/').filter(Boolean).map(decode);
  for (const read of platform.read) {
    const found = read(parts, url);
    if (!found) continue;
    const name = found.username ?? found.id;
    if (/\s/.test(name) || (found.used === 1 && found.username && platform.reserved?.has(name.toLowerCase()))) continue;
    return {
      platform: platform.id,
      ...(found.id ? { platform_user_id: found.id } : { username: found.username }),
      exact: parts.length === found.used,
    };
  }
  return null;
}

const cleanUsername = (platform, username) => {
  const name = String(username ?? '').trim().replace(/\/+$/, '');
  return name.replace(/^@/, '');
};

// The form two usernames are compared in. No platform tells Ivan from ivan.
const usernameKey = (username) => String(username ?? '').trim().replace(/^@/, '').toLowerCase();

const profileUrl = (platform, { username, platform_user_id: id } = {}) => {
  const p = BY_ID.get(platform);
  if (username && p?.link) return p.link(username);
  if (id && p?.idLink) return p.idLink(id);
  return null;
};

// Parameters that only say where a click came from.
const TRACKING = /^(utm_.*|fbclid|gclid|igsh|igshid|mibextid|ref_src|ref_url)$/i;
function tidyUrl(url) {
  const u = new URL(url.href);
  [...u.searchParams.keys()].forEach((k) => { if (TRACKING.test(k)) u.searchParams.delete(k); });
  u.hash = '';
  return u.href;
}

// What someone typed or pasted → a complete account, or { error }.
// error: 'platform' (none given or recognised), 'account' (no username, id
// or link), 'url' (not a web address).
function resolveAccount(input = {}) {
  let { username, url } = input;
  // A link pasted into the username field.
  if (!url && username && toUrl(username)) { url = username; username = ''; }
  const parsed = url ? toUrl(url) : null;
  if (url && !parsed) return { error: 'url' };
  const seen = parsed && recogniseUrl(parsed.href);

  const given = String(input.platform ?? '').trim();
  let platform = given ? platformFor(given)?.id || given.toLowerCase() : seen?.platform || (parsed && bareHost(parsed)) || '';
  // A Mastodon server we don't know by name, with the platform chosen.
  const mastodon = platform === 'mastodon' && parsed && !seen ? at(parsed.pathname.split('/').filter(Boolean)) : null;
  if (!platform) return { error: 'platform' };

  const fits = seen && seen.platform === platform ? seen : null;
  let name = cleanUsername(platform, username)
    || fits?.username || (mastodon ? `${mastodon.username}@${bareHost(parsed)}` : '') || null;
  const id = String(input.platform_user_id ?? '').trim() || fits?.platform_user_id || null;
  if (!name && !id && !parsed) return { error: 'account' };
  if (name && name.length > 255) name = name.slice(0, 255);

  const link = parsed
    ? (((fits?.exact || mastodon) && profileUrl(platform, fits?.platform_user_id ? { platform_user_id: id } : { username: name })) || tidyUrl(parsed))
    : profileUrl(platform, { username: name, platform_user_id: id });
  return { platform, username: name, username_key: name ? usernameKey(name) : null, platform_user_id: id, url: link };
}

// Same account = same identity.
function accountIdentity({ platform, username, platform_user_id: id, url }) {
  if (username) return `${platform}:${usernameKey(username)}`;
  if (id) return `${platform}:id:${id}`;
  return `${platform}:url:${String(url || '').toLowerCase()}`;
}

// An OSINT entry ("Social Media: x.com/ivan", "Instagram: ivan", a type named
// after the platform) → the account it names, or null when the platform isn't
// clear. A bare "Username: ivan" could be anywhere, so it isn't one.
function accountFromEntry(type, value) {
  const v = String(value ?? '').trim();
  if (!v || v.length > 1000) return null;
  if (toUrl(v)) return recogniseUrl(v)?.exact ? resolveAccount({ url: v }) : null;
  const labelled = /^([^:/]{1,20}):\s*(\S.*)$/.exec(v);
  if (labelled && platformFor(labelled[1])) return accountFromEntry(labelled[1], labelled[2]);
  const platform = platformFor(type);
  // Not a sentence, an email or a phone number.
  if (!platform || !/^@?[\p{L}\p{N}_.-]{1,100}(@[\w-]+(\.[\w-]+)+)?$/u.test(v) || /^[\d.-]{7,}$/.test(v)) return null;
  if (/^[^@]+@/.test(v) && platform.id !== 'mastodon') return null;
  return resolveAccount({ platform: platform.id, username: v });
}

module.exports = { PLATFORMS, platformName, platformFor, recogniseUrl, usernameKey, profileUrl, resolveAccount, accountIdentity, accountFromEntry };
