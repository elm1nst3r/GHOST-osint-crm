// Trade names ("doing business as") and spotting a business that is already
// in the project under another of its names (discussion #140).

/** "Acme; Acme Tools" → ['Acme', 'Acme Tools'] */
export const parseTradeNames = (text) =>
  [...new Set(String(text || '').split(';').map((s) => s.trim()).filter(Boolean))];

const LEGAL_FORM = /\s(?:incorporated|inc|corporation|corp|company|co|limited|ltd|llc|llp|lp|plc|gmbh|ag|kg|sa|sarl|srl|bv|nv|ooo|ооо|ао)$/u;

// Case, spacing, punctuation and the legal form don't make it a
// different company: "ACME, Inc." is "Acme".
const normalize = (name) => {
  const plain = String(name || '').toLowerCase()
    .replace(/[.'’]/g, '')
    .replace(/[^\p{L}\p{M}\p{N}&+]+/gu, ' ')
    .trim();
  return plain.replace(LEGAL_FORM, '');
};

/** Businesses that share a name or trade name with `names`, except `ownId`. */
export const findSameNamed = (names, businesses, ownId) => {
  const wanted = new Set(names.map(normalize).filter(Boolean));
  return businesses.filter((b) => b.id !== ownId
    && [b.name, ...(b.trade_names || [])].some((n) => wanted.has(normalize(n))));
};
