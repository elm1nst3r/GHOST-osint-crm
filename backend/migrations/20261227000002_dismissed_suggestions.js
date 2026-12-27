// File: backend/migrations/20261227000002_dismissed_suggestions.js
//
// Suggested links someone said no to (online-accounts plan, part 2).
// Suggestions themselves are worked out from what is stored each time, so
// only the refusals need keeping. `kind` leaves room for other sorts of
// suggestions (relationship discovery); `fingerprint` names the two sides
// and what they share. Goes with its project.

exports.up = async function up(knex) {
  await knex.raw(`
    CREATE TABLE IF NOT EXISTS dismissed_suggestions (
      id SERIAL PRIMARY KEY,
      project_id INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
      kind VARCHAR(50) NOT NULL,
      fingerprint TEXT NOT NULL,
      dismissed_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
      dismissed_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
      CONSTRAINT dismissed_suggestions_unique UNIQUE (project_id, kind, fingerprint)
    );
  `);
};

exports.down = async function down(knex) {
  await knex.raw('DROP TABLE IF EXISTS dismissed_suggestions');
};
