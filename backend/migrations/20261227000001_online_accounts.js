// Accounts on social media and other sites (online-accounts plan, part 1).
// The owner is a person, a business, or nobody yet. Dates are text because
// often only the year or month is known (YYYY, YYYY-MM or YYYY-MM-DD).
const TITLE = `COALESCE(NULLIF(r.username, ''), NULLIF(r.display_name, ''), NULLIF(r.platform_user_id, ''), r.url)`;

exports.up = async function up(knex) {
  await knex.raw(`
    CREATE TABLE online_accounts (
      id SERIAL PRIMARY KEY,
      project_id INTEGER NOT NULL REFERENCES projects(id),
      case_id INTEGER REFERENCES cases(id) ON DELETE SET NULL,
      person_id INTEGER REFERENCES people(id) ON DELETE SET NULL,
      business_id INTEGER REFERENCES businesses(id) ON DELETE SET NULL,
      platform VARCHAR(100) NOT NULL,
      username VARCHAR(255),
      username_key VARCHAR(255),
      platform_user_id VARCHAR(255),
      url TEXT,
      display_name VARCHAR(255),
      status VARCHAR(20) NOT NULL DEFAULT 'unknown',
      confidence SMALLINT,
      verification VARCHAR(20),
      linked_email VARCHAR(255),
      linked_phone VARCHAR(100),
      created_on VARCHAR(10),
      first_seen VARCHAR(10),
      last_seen VARCHAR(10),
      last_checked VARCHAR(10),
      previous_usernames JSONB NOT NULL DEFAULT '[]'::jsonb,
      evidence JSONB NOT NULL DEFAULT '[]'::jsonb,
      notes TEXT,
      created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
      CONSTRAINT online_accounts_one_owner CHECK (person_id IS NULL OR business_id IS NULL),
      CONSTRAINT online_accounts_identified CHECK (username IS NOT NULL OR platform_user_id IS NOT NULL OR url IS NOT NULL)
    )
  `);
  await knex.raw(`CREATE TRIGGER set_timestamp BEFORE UPDATE ON online_accounts
    FOR EACH ROW EXECUTE PROCEDURE trigger_set_timestamp()`);
  await knex.raw('CREATE INDEX online_accounts_identity ON online_accounts (project_id, platform, username_key)');
  await knex.raw('CREATE INDEX online_accounts_person ON online_accounts (person_id)');
  await knex.raw('CREATE INDEX online_accounts_business ON online_accounts (business_id)');

  // Searchable like every other record (20261121000002_search_index.js).
  await knex.raw(`
    CREATE FUNCTION search_doc_online_accounts(r online_accounts) RETURNS void LANGUAGE sql AS $$
      SELECT search_index_put('online_account', r.id, r.project_id, ${TITLE},
        concat_ws(' · ', r.platform, NULLIF(r.display_name, '')),
        concat_ws(' ', r.url, r.platform_user_id, r.linked_email, r.linked_phone, r.notes,
          (SELECT string_agg(p->>'username', ' ') FROM jsonb_array_elements(r.previous_usernames) p),
          (SELECT string_agg(concat_ws(' ', e->>'source', e->>'url', e->>'note'), ' ') FROM jsonb_array_elements(r.evidence) e)))
    $$
  `);
  await knex.raw(`CREATE TRIGGER search_index_online_accounts AFTER INSERT OR UPDATE OR DELETE ON online_accounts
    FOR EACH ROW EXECUTE FUNCTION search_index_trigger('online_account')`);
};

exports.down = async function down(knex) {
  await knex.raw(`DELETE FROM search_index WHERE entity_type = 'online_account'`);
  await knex.raw('DROP TRIGGER IF EXISTS search_index_online_accounts ON online_accounts');
  await knex.raw('DROP FUNCTION IF EXISTS search_doc_online_accounts(online_accounts)');
  await knex.raw('DROP TABLE online_accounts');
};
