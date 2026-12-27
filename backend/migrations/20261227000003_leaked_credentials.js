// File: backend/migrations/20261227000003_leaked_credentials.js
//
// Logins known from data leaks (online-accounts plan, part 3). Off until an
// admin turns it on. secret_enc is encrypted (utils/secretBox.js) and
// secret_fp only answers "is this the same password?" inside one project.
// Not in the search index on purpose.

exports.up = async function up(knex) {
  await knex.raw(`
    CREATE TABLE leaked_credentials (
      id SERIAL PRIMARY KEY,
      project_id INTEGER NOT NULL REFERENCES projects(id),
      person_id INTEGER REFERENCES people(id) ON DELETE SET NULL,
      business_id INTEGER REFERENCES businesses(id) ON DELETE SET NULL,
      account_id INTEGER REFERENCES online_accounts(id) ON DELETE SET NULL,
      login VARCHAR(255),
      service VARCHAR(255),
      leak_name VARCHAR(255),
      leak_date VARCHAR(10),
      found_in VARCHAR(500),
      found_on VARCHAR(10),
      kind VARCHAR(20) NOT NULL DEFAULT 'none',
      hash_type VARCHAR(50),
      secret_enc TEXT,
      secret_fp CHAR(64),
      secret_common BOOLEAN NOT NULL DEFAULT FALSE,
      verification VARCHAR(20),
      notes TEXT,
      created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
      CONSTRAINT leaked_credentials_one_owner CHECK (person_id IS NULL OR business_id IS NULL),
      CONSTRAINT leaked_credentials_kind CHECK (kind IN ('password', 'hash', 'none')),
      CONSTRAINT leaked_credentials_secret CHECK ((kind = 'none') = (secret_enc IS NULL) AND (secret_enc IS NULL) = (secret_fp IS NULL))
    )
  `);
  await knex.raw(`CREATE TRIGGER set_timestamp BEFORE UPDATE ON leaked_credentials
    FOR EACH ROW EXECUTE PROCEDURE trigger_set_timestamp()`);
  await knex.raw('CREATE INDEX leaked_credentials_secret_fp ON leaked_credentials (project_id, secret_fp)');
  await knex.raw('CREATE INDEX leaked_credentials_person ON leaked_credentials (person_id)');
  await knex.raw('CREATE INDEX leaked_credentials_business ON leaked_credentials (business_id)');
  await knex.raw('CREATE INDEX leaked_credentials_account ON leaked_credentials (account_id)');
};

exports.down = async function down(knex) {
  await knex.raw('DROP TABLE leaked_credentials');
};
