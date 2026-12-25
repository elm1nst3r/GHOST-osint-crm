// File: backend/migrations/20261225000001_crypto_wallet_network_nano.js
//
// Adds Nano (XNO) to the shipped crypto wallet networks (issue #82 list:
// Bitcoin, Ethereum, Solana, Tron, Other). Nano addresses look like
// nano_1... / nano_3... (legacy xrb_), so a wallet on that network no longer
// has to be filed under 'Other'.
//
// seedDefaults.js inserts 'nano' on every boot, but its ON CONFLICT DO NOTHING
// can't renumber 'other' on databases seeded before this change, so 'nano'
// would tie with it at 5. Same approach as
// 20260808000002_ownership_chains_and_transaction_tags.js: insert, then move
// 'other' down by one. Idempotent: 'other' is only moved while it is still on
// its original position, so a user's own ordering is left alone.

exports.up = async function up(knex) {
  await knex.raw(`
    INSERT INTO model_options (model_type, option_value, option_label, display_order)
    VALUES ('crypto_wallet_network', 'nano', 'Nano', 5)
    ON CONFLICT (model_type, option_value) DO NOTHING
  `);
  await knex('model_options')
    .where({ model_type: 'crypto_wallet_network', option_value: 'other', display_order: 5 })
    .update({ display_order: 6 });
};

// No-op down, as in 20260724000001: wallets may already store network 'nano',
// and deleting the option would leave them pointing at a value the pickers no
// longer list.
exports.down = async function down() {};
