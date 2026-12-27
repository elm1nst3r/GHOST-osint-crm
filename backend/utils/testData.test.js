// test-data/ is what README and the wiki tell people to import first.
const fs = require('fs');
const path = require('path');
const { remapRelationship } = require('./importRemap');
const { LinkDetailsSchema, OnlineAccountUpdateSchema } = require('../middleware/schemas');
const { accountRow } = require('./onlineAccounts');
const { decryptWithPassphrase } = require('./secretBox');

const dir = path.join(__dirname, '..', '..', 'test-data');
// The backend image has no test-data folder.
(fs.existsSync(dir) ? describe : describe.skip)('the Middle-earth test data', () => {
  const read = (name) => JSON.parse(fs.readFileSync(path.join(dir, name), 'utf8'));
  const base = read('middle-earth.json');
  const ids = (rows) => Object.fromEntries(rows.map((r) => [r.id, r.id + 100]));

  test('every link and account is valid and points at someone in the file', () => {
    const maps = { person: ids(base.data.people), business: ids(base.data.businesses), crypto_wallet: ids(base.data.cryptoWallets) };
    for (const link of base.data.relationships) {
      expect(remapRelationship(link, maps).ok).toBe(true);
      expect(LinkDetailsSchema.safeParse(link).error).toBeUndefined();
    }
    for (const account of base.data.onlineAccounts) {
      const parsed = OnlineAccountUpdateSchema.safeParse(account);
      expect(parsed.error).toBeUndefined();
      expect(accountRow(parsed.data).error).toBeUndefined();
      if (account.person_id) expect(maps.person[account.person_id]).toBeDefined();
      if (account.business_id) expect(maps.business[account.business_id]).toBeDefined();
    }
  });

  test('every wallet in a transaction is in the file', () => {
    const wallets = ids(base.data.cryptoWallets);
    const used = base.data.transactions.flatMap((t) => [t.from_wallet_id, t.to_wallet_id]).filter(Boolean);
    expect(used.length).toBeGreaterThan(0);
    for (const id of used) expect(wallets[id]).toBeDefined();
  });

  test('the file with leaks is the same file, and opens with the documented passphrase', () => {
    const { leakedCredentials, ...rest } = read('middle-earth-leaks.json');
    expect(rest).toEqual(base);
    const passphrase = fs.readFileSync(path.join(dir, 'README.md'), 'utf8').match(/passphrase \*\*`(.+?)`\*\*/)[1];
    expect(JSON.parse(decryptWithPassphrase(passphrase, leakedCredentials.sealed))).toHaveLength(leakedCredentials.count);
  });
});
