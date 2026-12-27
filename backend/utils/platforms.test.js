const fs = require('fs');
const path = require('path');
const { recogniseUrl, resolveAccount, accountIdentity, accountFromEntry, PLATFORMS, profileUrl } = require('./platforms');
const { identifierOf } = require('./identifiers');

const who = (url) => { const r = recogniseUrl(url); return r && `${r.platform}:${r.username ?? `id:${r.platform_user_id}`}${r.exact ? '' : ' +'}`; };

describe('recognising a link', () => {
  test.each([
    ['https://x.com/ivan', 'x:ivan'], ['https://twitter.com/ivan?s=20', 'x:ivan'], ['mobile.twitter.com/ivan/', 'x:ivan'],
    ['https://x.com/ivan/status/123', 'x:ivan +'], ['https://x.com/home', null], ['https://x.com/i/user/12', 'x:id:12'],
    ['https://www.instagram.com/ivan/?igsh=abc', 'instagram:ivan'], ['https://instagram.com/p/Cabc/', null], ['https://instagram.com/stories/ivan/1', 'instagram:ivan +'],
    ['https://www.facebook.com/profile.php?id=1000', 'facebook:id:1000'], ['https://de-de.facebook.com/ivan.p', 'facebook:ivan.p'], ['https://facebook.com/groups/abc', null],
    ['https://www.tiktok.com/@ivan', 'tiktok:ivan'], ['https://vm.tiktok.com/Zabc/', null],
    ['https://youtube.com/channel/UCabC', 'youtube:id:UCabC'], ['https://youtube.com/@ivan', 'youtube:ivan'], ['https://youtube.com/watch?v=1', null],
    ['https://uk.linkedin.com/in/ivan-p-123', 'linkedin:ivan-p-123'], ['https://linkedin.com/company/acme', 'linkedin:company/acme'],
    ['https://t.me/ivan', 'telegram:ivan'], ['https://t.me/s/ivan', 'telegram:ivan'], ['https://t.me/+AbCd', null], ['https://t.me/joinchat/abc', null],
    ['https://vk.com/id123', 'vk:id123'], ['https://vk.com/wall-1_2', null],
    ['https://old.reddit.com/user/ivan', 'reddit:ivan'], ['https://reddit.com/r/osint', null],
    ['https://github.com/ivan/repo', 'github:ivan +'], ['https://help.github.com/ivan', null],
    ['https://mastodon.social/@ivan', 'mastodon:ivan@mastodon.social'], ['https://bsky.app/profile/ivan.bsky.social', 'bluesky:ivan.bsky.social'],
    ['https://notx.com/ivan', null], ['https://example.org/ivan', null], ['ivan', null], ['', null],
  ])('%s', (url, expected) => expect(who(url)).toBe(expected));

  test('the link it builds is recognised as the same account', () => {
    for (const p of PLATFORMS) {
      const username = p.id === 'mastodon' ? 'ivan@example.social' : 'ivan';
      if (p.link) expect(resolveAccount({ platform: p.id, url: profileUrl(p.id, { username }) }).username).toBe(username);
      if (p.idLink) expect(resolveAccount({ url: profileUrl(p.id, { platform_user_id: '123' }) })).toMatchObject({ platform: p.id, platform_user_id: '123' });
    }
  });
});

describe('completing an account', () => {
  test('from a link, a name, or a link in the name field', () => {
    const same = { platform: 'x', username: 'Ivan', username_key: 'ivan', url: 'https://x.com/Ivan' };
    expect(resolveAccount({ url: 'https://twitter.com/Ivan?s=20' })).toMatchObject(same);
    expect(resolveAccount({ platform: 'Twitter', username: '@Ivan' })).toMatchObject(same);
    expect(resolveAccount({ username: 'x.com/Ivan' })).toMatchObject(same);
  });
  test('other sites go under their domain', () => {
    expect(resolveAccount({ url: 'https://www.forum.example/u/77?utm_source=x&tab=1#top' }))
      .toMatchObject({ platform: 'forum.example', username: null, url: 'https://www.forum.example/u/77?tab=1' });
    expect(resolveAccount({ platform: 'mastodon', url: 'https://social.example/@ivan' })).toMatchObject({ username: 'ivan@social.example' });
  });
  test('says what is missing, and only takes web links', () => {
    expect(resolveAccount({ username: 'ivan' }).error).toBe('platform');
    expect(resolveAccount({ platform: 'x' }).error).toBe('account');
    expect(resolveAccount({ platform: 'x', url: 'javascript:alert(1)' }).error).toBe('url');
  });
});

describe('OSINT entries', () => {
  const id = (type, value) => { const a = accountFromEntry(type, value); return a && accountIdentity(a); };
  test('one account however it was written', () => {
    for (const [type, value] of [['Social Media', 'https://x.com/ivan'], ['Website', 'twitter.com/Ivan?s=20'], ['Twitter', '@ivan'], ['Social Media', 'X: ivan']]) {
      expect(id(type, value)).toBe('x:ivan');
    }
  });
  test('not without a platform, nor for anything that is no username', () => {
    for (const [type, value] of [['Username', 'ivan'], ['Social Media', '@ivan'], ['Telegram', '+79990001122'], ['Instagram', 'has two accounts'],
      ['Twitter', 'ivan@example.org'], ['Website', 'https://x.com/ivan/status/1'], ['Email', 'a@b.org'], ['Other', 'Note: something']]) {
      expect(id(type, value)).toBeNull();
    }
  });
  test('the same name on two platforms is not the same identifier', () => {
    const a = identifierOf('Instagram', 'ivan'); const b = identifierOf('Twitter', 'ivan');
    expect(a).toMatchObject({ kind: 'account', key: 'instagram:ivan' });
    expect(b).toMatchObject({ kind: 'account', key: 'x:ivan' });
    expect(identifierOf('Social Media', 'https://twitter.com/ivan?s=20').key).toBe(b.key);
  });
});

const front = path.join(__dirname, '..', '..', 'frontend', 'src', 'utils', 'platforms.js');
(fs.existsSync(front) ? test : test.skip)('the frontend has the same list', () => {
  const body = (file, last) => { const s = fs.readFileSync(file, 'utf8'); return s.slice(0, s.lastIndexOf(last)); };
  expect(body(front, 'export {')).toBe(body(path.join(__dirname, 'platforms.js'), 'module.exports'));
});
