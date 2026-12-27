# Import format

GHOST exports and imports investigation data as one JSON file. You can write
such a file yourself, from a script, a converter or another tool, and import it
into a project. [`import-example.json`](import-example.json) is a small complete
example.

This page describes **format 1.7** (GHOST 3.8.0 and later). Files in format 1.5
and 1.6 import the same way. What a later format added is marked *1.6* or *1.7*;
an older GHOST ignores those fields and lists.

## What you can rely on

- New versions only add optional fields. A file that follows this page keeps
  importing in later 1.x formats.
- Fields GHOST doesn't know are ignored without a warning, so check your
  spelling.

## Importing

- **In the app:** Settings → Import / Export (admins only). Pick the project.
- **By API:** `POST /api/import?project_id=<id>` with the file as the JSON body
  and an admin's API token (`Authorization: Bearer …`). The limit is 10 MB.

Every record gets a **new id**. The ids in your file only tie its records
together, so start at 1 if you like. This also means that **importing a file
twice creates everything twice**: GHOST doesn't look for duplicates.

A record that fails is skipped and the rest is imported. The answer is then
HTTP 207, with the skipped records under `errors`. Add `&strict=1` to import
everything or nothing: try new files that way, in an empty project.

The answer also has the new ids under `ids`, by section, for every record that
had an `id` in the file *(GHOST 3.7.0 and later)*:

```json
{ "ids": { "people": { "1": 57, "2": 58 }, "businesses": { "1": 12 }, "relationships": {} } }
```

The sections are `cases`, `people`, `businesses`, `properties`, `assets`,
`cryptoWallets`, `relationships` and, since format 1.7, `onlineAccounts`. With the new id you can update a record
through the API, for example `PUT /api/people/57`.

## The file

```json
{ "version": "1.7", "data": { "people": [], "businesses": [], "relationships": [] } }
```

`version` and `data` are required. Every list in `data` is optional:
`cases`, `people`, `businesses`, `onlineAccounts`, `cryptoWallets`,
`relationships`, `properties`, `assets`, `transactions`, `wirelessNetworks`,
`travelHistory`, `todos`, `osintRecords`, `customFields`, `modelOptions`,
`tools`. The first six are described below; for the others, export a project that has them and follow that.

Dates are `YYYY-MM-DD` unless noted. A person's or business's dates must be full
dates: leave the field out and put "born 1979" in the notes if that's all you know.

A GHOST export can also have a block `leakedCredentials` next to `data`. It is
encrypted with a passphrase and only meant for another GHOST: leave it out of
files you write yourself.

### `cases`

| Field | |
| --- | --- |
| `case_name` | Required. A case of this name in the project is reused. |
| `description`, `status` | Text |

Other records join a case with `case_name`.

### `people`

| Field | |
| --- | --- |
| `id` | Number, needed for links to this person |
| `first_name` | Required |
| `last_name`, `patronymic` | Text |
| `aliases` | List of text |
| `date_of_birth`, `date_of_death` | Full dates |
| `deceased` | `true` when dead; implied by `date_of_death` |
| `category`, `status`, `crm_status` | Values from Settings → Data Model |
| `case_name`, `notes`, `profile_picture_url` | Text |
| `osint_data` | List of `{ "type", "value", "notes" }`. The built-in types are `Email`, `Phone`, `Social Media`, `Website`, `Username`, `IP Address`, `Vehicle`, `Financial`, `Document ID` and `Other`; other text works too. |
| `locations` | List of `{ "type", "label", "address", "city", "state", "country", "postal_code", "latitude", "longitude", "notes" }` |
| `custom_fields` | Object, one entry per custom field name |

### `businesses`

| Field | |
| --- | --- |
| `id` | Number, needed for links to this business |
| `name` | Required |
| `trade_names` | List of text |
| `type`, `industry`, `status` | Text |
| `registration_number`, `registration_date` | Text, full date |
| `address`, `city`, `state`, `country`, `postal_code`, `latitude`, `longitude` | |
| `phone`, `email`, `website`, `notes`, `case_name` | Text |
| `owner_person_id`, `owner_business_id` | Id of the owner in this file |
| `no_owner` | `true` for bodies nobody owns, such as authorities |
| `employees` | List of `{ "name", "role", "person_id", "is_decision_maker" }` |

### `onlineAccounts`

*1.7.* Accounts on social media and other sites. A platform with a username or a
link is enough, and so is just a link to a known platform.

| Field | |
| --- | --- |
| `id` | Number, only needed to find the account under `ids` afterwards |
| `platform` | `x`, `instagram`, `facebook`, `tiktok`, `youtube`, `linkedin`, `telegram`, `vk`, `reddit`, `github`, `discord`, `snapchat`, `threads`, `bluesky`, `mastodon`, `steam`, `twitch` or `pinterest`. For any other site use its domain, such as `forum.example`. Taken from `url` when left out. |
| `username` | Without the `@`. On Mastodon with the server: `ada@mastodon.social` |
| `url` | Link to the profile. Filled in from the platform and username when left out |
| `platform_user_id` | The platform's own id for the account |
| `person_id` or `business_id` | Id of the owner in this file, one of the two. Leave both out when the owner is unknown |
| `display_name`, `linked_email`, `linked_phone`, `notes` | Text |
| `status` | `active`, `private`, `suspended`, `deleted` or `unknown` |
| `created_on`, `first_seen`, `last_seen`, `last_checked` | Full or partial dates: `2019`, `2019-06` or `2019-06-15` |
| `confidence`, `verification` | How sure it is that the account is the owner's, as for a link (see `relationships`) |
| `evidence` | Where and when it was found: a list, as for a link |
| `previous_usernames` | List of `{ "username", "until" }`, `until` being a full or partial date |

Someone's accounts can still go in `osint_data` as `Social Media`. GHOST offers to
turn those that name a known platform into online accounts.

### `cryptoWallets`

| Field | |
| --- | --- |
| `id` | Number, needed for links to this wallet |
| `address` | Required |
| `network` | e.g. `bitcoin`, `ethereum` (Settings → Data Model) |
| `label`, `notes`, `external_reference_url`, `case_name` | Text |
| `tags` | List of text |

### `relationships`

The links between people, businesses and wallets.

| Field | |
| --- | --- |
| `source_type`, `target_type` | Required: `person`, `business` or `crypto_wallet` |
| `source_id`, `target_id` | Required: ids from this file |
| `relationship_type` | Required. GHOST ships `family`, `parent`, `child`, `spouse`, `sibling`, `partner`, `guardian`, `ward`, `friend`, `associate`, `employer`, `employee`, `board_member`, `enemy`, `suspect`, `witness`, `victim` and `other`; others work too, and an admin can add them under Settings → Data Model. |
| `note` | Text |
| `case_name` | Text |
| `confidence` | *1.6.* Whole number from 0 to 100 |
| `verification` | *1.6.* `unverified`, `confirmed`, `disputed` or `refuted` |
| `valid_from`, `valid_to` | *1.6.* `1998`, `1998-06` or `1998-06-15` |
| `evidence` | *1.6.* List, see below |

`relationship_type` says what the **target** is to the source: `employer` from
Ada to a person means that person is Ada's employer, and `parent` that they are
Ada's parent, and `guardian` their guardian. `parent`, `child`, `spouse` and
`sibling` are built in since GHOST 3.7.0, `partner`, `guardian` and `ward` since
3.8.0.

**One exception:** when a business owns another business, the `owner` link goes
from the owner to the business it owns. When a person owns a business, it goes
from the business to the person, as usual.

A link is stored once, on its source, and shows on both sides. Add a second one
the other way round only if you want it marked as two-way. The two are then
separate links, each with its own note, dates and evidence.

If your file has a `relationships` list, even an empty one, GHOST takes links
only from there. A business's owner and employees then need their link in the
list as well: from the business to the person, with the type `owner`, `employee`
or, for decision makers, `board_member`. A business owned by another business
needs the `owner` link described above.

`owner` isn't in the `modelOptions` list, because GHOST creates it itself.

Each entry in `evidence`:

| Field | |
| --- | --- |
| `source` | Required. Where it comes from, up to 500 characters |
| `url` | `http://` or `https://` |
| `date` | Full or partial date |
| `note` | What it says, such as a quote, up to 5,000 characters |
| `contradicts` | `true` when it speaks against the link |

### `modelOptions`

The choices from Settings → Data Model. An export always has all of them;
deactivated ones have `is_active: false`. Recognise an option by `model_type`
and `option_value`: the ids differ between installations and have gaps that mean
nothing.

Options in an imported file change the label, position and `is_active` of the
same options for the **whole installation**, not just the project. Leave the
list out unless you want that.
