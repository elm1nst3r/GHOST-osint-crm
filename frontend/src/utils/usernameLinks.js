// Where a username could be tried by hand, and suggestion reasons in words.
import { PLATFORMS, platformName, profileUrl, usernameKey } from './platforms';

// Platforms where a username alone makes a profile link, with what it may hold.
const ALLOWED = {
  x: /^\w{1,15}$/, instagram: /^[\w.]{1,30}$/, facebook: /^[a-z0-9.]{5,50}$/i, tiktok: /^[\w.]{2,24}$/, youtube: /^[\w.-]{3,30}$/, telegram: /^[a-z]\w{4,31}$/i,
  vk: /^[\w.]{5,32}$/, reddit: /^[\w-]{3,20}$/, github: /^[a-z0-9]+(-[a-z0-9]+)*$/i, threads: /^[\w.]{1,30}$/, twitch: /^\w{4,25}$/, pinterest: /^\w{3,30}$/, steam: /^[\w-]{3,32}$/,
};

// → [{ platform, name, url }], without the accounts already stored.
export function placesToTry(username, accounts = []) {
  const known = new Set(accounts.filter((a) => a.username).map((a) => `${a.platform}:${usernameKey(a.username)}`));
  return PLATFORMS.filter((p) => ALLOWED[p.id]?.test(username) && !known.has(`${p.id}:${usernameKey(username)}`))
    .map((p) => ({ platform: p.id, name: p.name, url: profileUrl(p.id, { username }) }));
}

const named = (t, u) => (u.platform ? `${u.username} (${u.platform === 'email' ? t('usernames.email') : platformName(u.platform)})` : u.username);
export const reasonText = (t, r) => t(`usernames.reason.${r.code}`, { value: r.value, stem: r.stem, a: r.a && named(t, r.a), b: r.b && named(t, r.b) });

export const habitText = (t, h) => t(`usernames.habit.${h.code}${h.code === 'number' && h.meaning ? h.meaning[0].toUpperCase() + h.meaning.slice(1) : ''}`, { value: h.value });
