// seedDefaults adds the new wallet networks on boot, but can't move "Other"
// behind them on an existing database. Only where it still has the position
// it shipped with, so an order set in Settings → Data Model stays.
const move = (knex, from, to) => knex('model_options')
  .where({ model_type: 'crypto_wallet_network', option_value: 'other', display_order: from })
  .update({ display_order: to });

exports.up = (knex) => move(knex, 5, 99);
exports.down = (knex) => move(knex, 99, 5);
