// Amounts were DECIMAL(14, 2), so 0.004 BTC was stored as 0.00 without a word.
// Plain NUMERIC keeps every decimal as entered; what's already rounded stays
// rounded. The number of digits is limited in middleware/schemas.js (amount).
exports.up = (knex) => knex.raw(`
  ALTER TABLE transactions ALTER COLUMN value TYPE NUMERIC;
  ALTER TABLE assets ALTER COLUMN estimated_value TYPE NUMERIC;
`);

// Rounds to two decimals again.
exports.down = (knex) => knex.raw(`
  ALTER TABLE transactions ALTER COLUMN value TYPE DECIMAL(14, 2);
  ALTER TABLE assets ALTER COLUMN estimated_value TYPE DECIMAL(14, 2);
`);
