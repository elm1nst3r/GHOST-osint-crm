// The optional details of a link (relationships row): how sure, whether it
// was checked, from when to when, and the evidence. Shared by the
// relationships routes, the person and business forms' syncs and the import.

const DETAIL_COLUMNS = ['confidence', 'verification', 'valid_from', 'valid_to', 'evidence'];

const has = (obj, key) => Object.prototype.hasOwnProperty.call(obj || {}, key) && obj[key] !== undefined;

// A value as it goes into its column.
const toColumn = (column, value) => (column === 'evidence'
  ? JSON.stringify(Array.isArray(value) ? value : [])
  : value ?? null);

// All five, for an INSERT: what isn't there is empty.
const detailValues = (link) => DETAIL_COLUMNS.map((c) => toColumn(c, link?.[c]));

// Only the ones that were sent, so a client that doesn't know about them
// can't clear them.
const sentDetails = (link) => Object.fromEntries(DETAIL_COLUMNS.filter((c) => has(link, c)).map((c) => [c, link[c]]));

// Which stored link each wanted one continues. A form sends the whole list
// back without ids, so they are matched by their ends: first with the same
// type and note, then the same type, then just the same two ends (the type
// was changed). Whatever is left over in `stored` was removed.
// → { matched: [[stored, wanted]], added: [wanted], removed: [stored] }
function matchLinks(stored, wanted) {
  const left = [...stored];
  const matches = new Map();
  const sameEnds = (s, w) => s.target_type === w.target_type && Number(s.target_id) === Number(w.target_id);
  const sameType = (s, w) => s.relationship_type === w.relationship_type;
  const sameNote = (s, w) => (s.note || null) === (w.note || null);
  for (const fits of [
    (s, w) => sameEnds(s, w) && sameType(s, w) && sameNote(s, w),
    (s, w) => sameEnds(s, w) && sameType(s, w),
    sameEnds,
  ]) {
    for (const w of wanted) {
      if (matches.has(w)) continue;
      const i = left.findIndex((s) => fits(s, w));
      if (i >= 0) matches.set(w, left.splice(i, 1)[0]);
    }
  }
  return {
    matched: wanted.filter((w) => matches.has(w)).map((w) => [matches.get(w), w]),
    added: wanted.filter((w) => !matches.has(w)),
    removed: left,
  };
}

module.exports = { DETAIL_COLUMNS, detailValues, sentDetails, toColumn, matchLinks };
