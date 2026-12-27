// docs/import-format.md promises its example can be imported as it is.
const fs = require('fs');
const path = require('path');
const { remapRelationship } = require('./importRemap');
const { LinkDetailsSchema, OnlineAccountUpdateSchema } = require('../middleware/schemas');
const { DETAIL_COLUMNS } = require('./linkDetails');
const { accountRow } = require('./onlineAccounts');
const { PLATFORMS } = require('./platforms');

const docs = path.join(__dirname, '..', '..', 'docs');
const guide = path.join(docs, 'import-format.md');
// The backend image has no docs folder.
(fs.existsSync(guide) ? describe : describe.skip)('the documented import format', () => {
  const { data } = JSON.parse(fs.readFileSync(path.join(docs, 'import-example.json'), 'utf8'));
  const ids = (rows) => Object.fromEntries(rows.map((r) => [r.id, r.id + 100]));
  const maps = { person: ids(data.people), business: ids(data.businesses), crypto_wallet: ids(data.cryptoWallets) };

  test('every link in the example is complete and valid', () => {
    for (const link of data.relationships) {
      expect(remapRelationship(link, maps).ok).toBe(true);
      expect(LinkDetailsSchema.safeParse(link).error).toBeUndefined();
    }
  });

  test('every account in the example is valid, every field and platform described', () => {
    const text = fs.readFileSync(guide, 'utf8');
    for (const account of data.onlineAccounts) {
      const parsed = OnlineAccountUpdateSchema.safeParse(account);
      expect(parsed.error).toBeUndefined();
      expect(accountRow(parsed.data).error).toBeUndefined();
    }
    for (const k of Object.keys(OnlineAccountUpdateSchema.shape)) if (k !== 'case_id') expect(text).toContain(`\`${k}\``);
    for (const p of PLATFORMS) expect(text).toContain(`\`${p.id}\``);
  });

  test('every link detail is described', () => {
    const text = fs.readFileSync(guide, 'utf8');
    for (const c of DETAIL_COLUMNS) expect(text).toContain(`\`${c}\``);
  });
});
