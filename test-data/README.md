# Test data: Middle-earth

`middle-earth.json` is GHOST's standard test data set (`middle-earth-leaks.json` is the same with leaked credentials, see below): a fictional
investigation themed on *The Lord of the Rings*. Use it to try GHOST out, to
test a change against data that touches every section, or to take
screenshots. Everything in it is made up.

## What's in it

| | |
|---|---|
| **People** | 23: hobbits, the Fellowship, Saruman and his agents, people of Bree and Rohan. Aliases, patronymics ("Gimli son of Glóin"), ages, categories and statuses |
| **Cases** | 4: The One Ring, Isengard Industries, The Fellowship, Scouring of the Shire. Two people have no case; two have died |
| **Relationships** | 34 between people, with the family types (guardian, parent, sibling, partner, spouse), plus business owners and employees. Five carry evidence: confirmed, disputed, unverified and refuted |
| **Online accounts** | 18: people's, businesses', and four without an owner. Earlier usernames, partial dates, every status, and one account shared by Saruman and Sauron |
| **Crypto wallets** | 10 on Bitcoin, Ethereum, Tron, Litecoin and Dogecoin, most with an owner. Links to a blockchain explorer |
| **Locations** | 2 per person on average. Coordinates are **New Zealand filming locations** (Hobbiton is Matamata, Mount Doom is Ngauruhoe), so the map shows real places |
| **Travel** | Frodo's route from Bree to Mount Doom, Merry's into Fangorn, Saruman's trip to the Shire |
| **Businesses** | 5, with an ownership chain: Isengard Industries owns Sackville-Baggins Holdings. Trade names, and one government body without an owner |
| **Properties** | 5 (Bag End, Orthanc, Meduseld, Barad-dûr, Brandy Hall) |
| **Assets** | 7 (the One Ring, Sting, the mithril shirt, Andúril, the palantír, Bill the Pony, the phial) |
| **Transactions** | 18: gifts, sales, hand-overs, a loan between businesses, a bribe, a seizure. Every asset has a chain of custody; some transactions have tags. Six go through crypto wallets |
| **Wireless networks** | 6 at places of interest, linked to people and businesses |
| **OSINT data** | Emails, phones, usernames, websites, an IP address and a document ID, and Merry's and Pippin's profiles for GHOST to move to online accounts |
| **Saved records** | 5 integration records (prison register, interrogation log, town register, court rolls, a forum leak), with OSINT entries taken from them |
| **To-dos** | 6, in different states |
| **Profile pictures** | A drawn portrait for each person (`avatars.mjs`, GHOST's own, embedded as small SVG `data:` addresses) |

Emails use the reserved `.example` domain, phone numbers the fictional
`555-01xx` range, and the IP address a documentation range (`192.0.2.0/24`). Online accounts are on
`.example` sites, or have a handle longer than the platform allows, so nobody
can have it.

Wallet addresses are valid, so an explorer opens them, but they are computed from
a text instead of a key: nobody can own them, and anything sent there is lost.
They are empty, and the transaction ids aren't on any blockchain. The Cracks of
Doom is Ethereum's well-known burn address, which has real history.

## Importing it

1. Create an empty project, for example "Middle-earth", and select it.
2. As an admin, go to **Settings → Import / Export**, choose
   `middle-earth.json` and import.

The data lands in the selected project. If a case of the same name already
exists in another project, the imported case gets the project's name added
(`The One Ring (Middle-earth)`), so nothing is mixed into the other project.
To remove the data again, delete the project.

## Things to try

- **Online Accounts → suggestions:** who owns the Snapchat account, the pony
  dealer's and Sharkey's?
- **Frodo → Accounts:** his username pattern, and an earlier username.
- **Merry or Pippin → Accounts:** move their OSINT entries to online accounts.
- **Crypto Wallets:** follow the money from the Orthanc treasury through the
  mixer to the Chief's purse, in the graph or under Transactions.
- **Entity Network:** Saruman and Sauron share an account. Open a link to see
  its evidence.

### Leaked credentials

`middle-earth-leaks.json` has nine leaked logins on top, encrypted with the
passphrase **`speak friend and enter`**.

1. Set a `SECRETS_KEY` on the server and switch leaked credentials on in
   **Settings → Security** (see
   [USER_MANAGEMENT.md](../USER_MANAGEMENT.md#leaked-credentials)).
2. Import the file **instead of** `middle-earth.json`, into an empty project,
   and enter the passphrase.
3. Frodo uses one password twice. Saruman and "sharkey" share an uncommon one,
   which adds to the suggestion. Lotho and Butterbur share a common one, which
   doesn't.
4. **Bill Ferny → Records → Bree Gatekeepers Forum** has a password to move out
   of the record. It's in there twice, so GHOST warns about the second place.

The data set has no files. To write an import file of your own, see
[docs/import-format.md](../docs/import-format.md).

## Changing it

The file is generated: edit `build-middle-earth.mjs` and run

```bash
node test-data/build-middle-earth.mjs
```

It writes both files. Keep it fictional, and keep contact details and handles
to the rules above.
