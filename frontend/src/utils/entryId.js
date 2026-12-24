// Readable entry IDs (discussion #140): PER-0042 instead of a bare 42, so an
// ID in a note or a message says what kind of record it belongs to.
//
// Only a way of writing the database id: nothing extra is stored, and existing
// records have one already. Not translated, so everyone on a team sees the
// same ID.
const PREFIX = { person: 'PER', business: 'BUS' };

export const entryId = (type, id) => `${PREFIX[type]}-${String(id).padStart(4, '0')}`;

/** Did someone type this record's ID? "PER-0042", "per-42" and "per 42" all
 *  match person 42. A bare number doesn't: it may be part of a name. */
export const matchesEntryId = (type, id, text) => {
  const m = /^([a-z]+)[-\s]?0*(\d+)$/i.exec(String(text).trim());
  return !!m && m[1].toUpperCase() === PREFIX[type] && Number(m[2]) === Number(id);
};
