// Online accounts in the interface: what to call them, and the form's values.
// Recognising platforms and links is utils/platforms.js.
import { platformName, platformFor, recogniseUrl, resolveAccount, profileUrl, usernameKey } from './platforms';
import { linkDraft, linkPayload, linkDraftProblem, isPartialDate } from './linkDetails';
import { formatPersonName } from './personName';

export const ACCOUNT_STATUSES = ['active', 'private', 'suspended', 'deleted', 'unknown'];
export const ACCOUNT_DATES = ['created_on', 'first_seen', 'last_seen', 'last_checked'];

export const accountName = (a) => a.username || a.display_name || a.platform_user_id || a.url || '';
export const accountTitle = (a) => `${platformName(a.platform)}: ${accountName(a)}`;
export const ownerName = (a) => (a.person_id ? formatPersonName(a, `#${a.person_id}`) : a.business_id ? a.business_name || `#${a.business_id}` : '');

const TEXT = ['username', 'url', 'platform_user_id', 'display_name', 'linked_email', 'linked_phone', 'notes', ...ACCOUNT_DATES];
const PLAIN = Object.fromEntries(TEXT.map((k) => [k, '']));

export function accountDraft(account) {
  const a = account || {};
  return {
    ...PLAIN,
    ...Object.fromEntries(TEXT.map((k) => [k, a[k] || ''])),
    platform: a.platform ? platformName(a.platform) : '',
    status: a.status || 'unknown',
    owner: a.person_id ? 'person' : a.business_id ? 'business' : '',
    owner_id: a.person_id || a.business_id || '',
    case_id: a.case_id || '',
    details: linkDraft(a),
    keepOld: true,
  };
}

// One field changed. A pasted profile link fills in the rest, wherever it was
// pasted; a new platform or username rebuilds a link GHOST made itself.
export function changeDraft(draft, key, value) {
  const next = { ...draft, [key]: value };
  if (key === 'url' || key === 'username') {
    const seen = recogniseUrl(value);
    if (seen?.exact) {
      const a = resolveAccount({ url: value });
      return { ...next, platform: platformName(a.platform), username: a.username || '', platform_user_id: a.platform_user_id || '', url: a.url };
    }
  }
  if (key === 'platform' || key === 'username') {
    const made = (d) => profileUrl(platformFor(d.platform)?.id, { username: d.username.trim().replace(/^@/, '') });
    if (!draft.url || draft.url === made(draft)) next.url = made(next) || '';
  }
  return next;
}

// The username someone is replacing, to keep as an earlier one.
export const replacedUsername = (account, draft) => (account?.username && draft.username.trim()
  && platformName(account.platform) === draft.platform && usernameKey(draft.username) !== usernameKey(account.username) ? account.username : null);

// What's wrong with a draft: a key under onlineAccounts.errors, or null.
export function accountProblem(draft) {
  const { error } = resolveAccount(draft);
  if (error) return error;
  if (!ACCOUNT_DATES.every((k) => isPartialDate(draft[k].trim()))) return 'date';
  if (draft.owner && !draft.owner_id) return 'owner';
  return linkDraftProblem(draft.details) ? 'details' : null;
}

export function accountPayload(draft, account, today) {
  const { confidence, verification, evidence } = linkPayload(draft.details);
  const { platform, username, platform_user_id: id, url } = resolveAccount(draft);
  const old = draft.keepOld && replacedUsername(account, draft);
  return {
    ...Object.fromEntries(TEXT.map((k) => [k, draft[k].trim() || null])),
    platform, username, platform_user_id: id, url,
    status: draft.status,
    person_id: draft.owner === 'person' ? Number(draft.owner_id) : null,
    business_id: draft.owner === 'business' ? Number(draft.owner_id) : null,
    case_id: draft.case_id ? Number(draft.case_id) : null,
    confidence, verification, evidence,
    ...(old ? { previous_usernames: [...(account.previous_usernames || []), { username: old, until: today }] } : {}),
  };
}
