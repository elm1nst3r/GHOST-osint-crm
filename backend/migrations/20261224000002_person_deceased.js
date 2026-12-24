// Being dead is a fact about a person, not a state of the investigation
// (discussion #140): a dead person can still be "Being Investigated". So it
// has its own field next to `status`. The date is separate because it is
// often known that someone died, but not when.
exports.up = (knex) => knex.raw(`
  ALTER TABLE people
    ADD COLUMN deceased BOOLEAN NOT NULL DEFAULT FALSE,
    ADD COLUMN date_of_death DATE
`);

exports.down = (knex) => knex.raw('ALTER TABLE people DROP COLUMN deceased, DROP COLUMN date_of_death');
