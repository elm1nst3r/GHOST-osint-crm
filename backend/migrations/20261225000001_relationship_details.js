// What backs a link up, and when it held: confidence, status, dates and
// evidence. Dates are text because often only the year or month is known
// ("1998", "2011-03"). The checks also guard POST /import, which writes rows
// without going through the route schemas.
const DATE = '^[0-9]{4}(-(0[1-9]|1[0-2])(-(0[1-9]|[12][0-9]|3[01]))?)?$';

exports.up = (knex) => knex.raw(`
  ALTER TABLE relationships
    ADD COLUMN confidence SMALLINT CHECK (confidence BETWEEN 0 AND 100),
    ADD COLUMN verification VARCHAR(20) CHECK (verification IN ('unverified', 'confirmed', 'disputed', 'refuted')),
    ADD COLUMN valid_from VARCHAR(10) CHECK (valid_from ~ '${DATE}'),
    ADD COLUMN valid_to VARCHAR(10) CHECK (valid_to ~ '${DATE}'),
    ADD COLUMN evidence JSONB NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(evidence) = 'array')
`.replace(/\?/g, '\\?'));

exports.down = (knex) => knex.raw(`
  ALTER TABLE relationships
    DROP COLUMN confidence, DROP COLUMN verification, DROP COLUMN valid_from,
    DROP COLUMN valid_to, DROP COLUMN evidence
`);
