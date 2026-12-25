// What a link says beyond its type and note: confidence, status, dates and
// evidence (backend utils/linkDetails.js). Pure, so it's tested without a UI.

export const LINK_DETAIL_KEYS = ['confidence', 'verification', 'valid_from', 'valid_to', 'evidence'];
export const VERIFICATIONS = ['unverified', 'confirmed', 'disputed', 'refuted'];

const PARTIAL_DATE = /^\d{4}(-(0[1-9]|1[0-2])(-(0[1-9]|[12]\d|3[01]))?)?$/;
export const isPartialDate = (value) => !value || PARTIAL_DATE.test(value);
export const isWebUrl = (value) => /^https?:\/\//i.test(value || '');

const isSet = (value) => (Array.isArray(value) ? value.length > 0 : value !== null && value !== undefined && value !== '');
export const hasLinkDetails = (link) => LINK_DETAIL_KEYS.some((k) => isSet(link?.[k]));

// The details of a link, empty ones left out.
export const pickLinkDetails = (link) => Object.fromEntries(
  LINK_DETAIL_KEYS.filter((k) => isSet(link?.[k])).map((k) => [k, link[k]]));

// A link's details as form values, and back. All five are always sent, so
// clearing a field clears it on the server.
export const linkDraft = (link) => ({
  confidence: link?.confidence ?? '',
  verification: link?.verification || '',
  valid_from: link?.valid_from || '',
  valid_to: link?.valid_to || '',
  evidence: (link?.evidence || []).map((e) => ({ ...e })),
});

const blank = (e) => !['source', 'url', 'date', 'note'].some((k) => (e[k] || '').trim());

export const linkPayload = (draft) => ({
  confidence: draft.confidence === '' || draft.confidence == null ? null : Number(draft.confidence),
  verification: draft.verification || null,
  valid_from: draft.valid_from.trim() || null,
  valid_to: draft.valid_to.trim() || null,
  evidence: draft.evidence.filter((e) => !blank(e)).map((e) => ({
    source: (e.source || '').trim() || (e.url || '').trim(),
    url: (e.url || '').trim() || null,
    date: (e.date || '').trim() || null,
    note: (e.note || '').trim() || null,
    contradicts: Boolean(e.contradicts),
  })),
});

// What's wrong with a draft: a key under linkDetails.errors, or null.
export function linkDraftProblem(draft) {
  const c = draft.confidence === '' ? 0 : Number(draft.confidence);
  if (!Number.isInteger(c) || c < 0 || c > 100) return 'confidence';
  const evidence = draft.evidence.filter((e) => !blank(e));
  if (![draft.valid_from, draft.valid_to, ...evidence.map((e) => e.date)].every((d) => isPartialDate((d || '').trim()))) return 'date';
  if (evidence.some((e) => (e.url || '').trim() && !isWebUrl(e.url.trim()))) return 'url';
  if (evidence.some((e) => !(e.source || '').trim() && !(e.url || '').trim())) return 'source';
  return null;
}
