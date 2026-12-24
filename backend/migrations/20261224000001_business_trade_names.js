// Trade names ("doing business as") and "has no owner" on businesses
// (discussion #140).
//
//   trade_names  other names the business trades under, so the same company
//                isn't entered twice under its legal name and its shop sign
//   no_owner     known to have no owner (a government body, for example), as
//                opposed to an owner nobody has entered yet
//
// Trade names are searchable: the business entry in search_index gets them.
const { SOURCES } = require('./20261121000002_search_index');

const business = SOURCES.find((s) => s.table === 'businesses');

const searchDoc = (body) => `
  CREATE OR REPLACE FUNCTION search_doc_businesses(r businesses) RETURNS void LANGUAGE sql AS $$
    SELECT search_index_put('${business.type}', r.id, r.project_id, ${business.title}, ${business.subtitle}, ${body})
  $$
`;

exports.up = async function up(knex) {
  await knex.raw(`
    ALTER TABLE businesses
      ADD COLUMN trade_names TEXT[] NOT NULL DEFAULT '{}',
      ADD COLUMN no_owner BOOLEAN NOT NULL DEFAULT FALSE
  `);
  await knex.raw(searchDoc(`concat_ws(' ', array_to_string(r.trade_names, ' '), ${business.body})`));
};

exports.down = async function down(knex) {
  await knex.raw(searchDoc(business.body));
  await knex.raw('ALTER TABLE businesses DROP COLUMN trade_names, DROP COLUMN no_owner');
  // Entries keep no trace of the dropped names.
  await knex.raw('SELECT search_doc_businesses(b) FROM businesses b');
};
