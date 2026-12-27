// File: backend/middleware/schemas.js
// Zod schemas for all entity types + validate() middleware factory.
// Usage: router.post('/', requireAuth, validate(PersonCreateSchema), handler)

const { z } = require('zod');

// ── validate factory ──────────────────────────────────────────────────────────

function validate(schema) {
  return (req, res, next) => {
    const result = schema.safeParse(req.body);
    if (!result.success) {
      return res.status(400).json({
        error: 'Validation failed',
        fields: result.error.flatten().fieldErrors,
      });
    }
    req.body = result.data; // coerced + unknown-fields stripped
    next();
  };
}

// ── reusable field builders ───────────────────────────────────────────────────
// Real request bodies are messier than the happy path: edit forms send null for
// cleared fields, HTML inputs send '' when empty, and <select>/<input> values
// arrive as strings even for numeric fields. These builders accept all of that
// (unions keep the generated OpenAPI spec representable, unlike z.preprocess):
//   optStr — string | null, '' allowed
//   optNum — number | numeric string (coerced) | '' → null | null
//   optId  — positive integer flavour of optNum
//   optAmount — money or coins; text stays text, so no decimal is lost

const optStr = (max) => z.union([z.string().max(max), z.null()]).optional();

const optNum = (inner) =>
  z
    .union([
      inner,
      z.string().min(1).transform(Number).pipe(inner),
      z.literal('').transform(() => null),
      z.null(),
    ])
    .optional();

const optId = () => optNum(z.number().int().positive());

const AMOUNT = 'Enter a number like 1250 or 0.005: no thousands separators, at most 30 decimals';
const optAmount = () =>
  z
    .union([
      z.number().nonnegative().lt(1e30),
      z.string().trim().regex(/^(?=\.?\d)\d{0,30}(\.\d{0,30})?(e-?\d)?$/i, AMOUNT),
      z.literal('').transform(() => null),
      z.null(),
    ], { error: AMOUNT })
    .optional();

// Required id: same coercion as optId (numeric string, number), but rejects
// null/''/undefined — for project_id, which is a NOT NULL FK on every
// case-scoped table (issue #83).
const reqId = (label) =>
  z
    .union([z.number(), z.string().min(1, `${label} is required`).transform(Number)])
    .pipe(z.number().int().positive({ message: `${label} must be a positive integer` }));

const dateString = z
  .union([
    z
      .string()
      .refine((v) => v === '' || !isNaN(Date.parse(v)), { message: 'Invalid date' })
      .transform((v) => (v === '' ? null : v)),
    z.null(),
  ])
  .optional();

// Arrays: treat null like "not provided" so edit forms can't crash list fields.
const optArray = (item) =>
  z.union([z.array(item), z.null().transform(() => [])]).default([]);

// ── Links ─────────────────────────────────────────────────────────────────────
// What a link can say beyond its type and note (utils/linkDetails.js). Shared
// by the relationships routes, a person's connections and the import.

const partialDate = z
  .union([
    z.string().regex(/^\d{4}(-(0[1-9]|1[0-2])(-(0[1-9]|[12]\d|3[01]))?)?$/, 'Use YYYY, YYYY-MM or YYYY-MM-DD'),
    z.literal('').transform(() => null),
    z.null(),
  ])
  .optional()
  .describe('YYYY, YYYY-MM or YYYY-MM-DD: as precise as it is known');

const evidenceSchema = z.object({
  source: z.string().trim().min(1, 'source is required').max(500).describe('Where it comes from: a register, a court file, a website, a person'),
  url: z.union([z.string().max(2000).regex(/^https?:\/\//i, 'Must start with http:// or https://'), z.literal('').transform(() => null), z.null()]).optional(),
  date: partialDate,
  note: optStr(5000).describe('What it says, e.g. a quote'),
  contradicts: z.boolean().optional().describe('true: this speaks against the link'),
});

const linkDetailFields = {
  confidence: optNum(z.number().int().min(0).max(100)).describe('How sure the link is, 0 to 100'),
  verification: z.union([z.enum(['unverified', 'confirmed', 'disputed', 'refuted']), z.literal('').transform(() => null), z.null()]).optional(),
  valid_from: partialDate,
  valid_to: partialDate,
  evidence: z.union([z.array(evidenceSchema).max(100), z.null().transform(() => [])]).optional(),
};

const LinkDetailsSchema = z.object(linkDetailFields);

// ── People ────────────────────────────────────────────────────────────────────
// NOTE: people.js uses camelCase body keys (firstName, lastName, etc.)

const personLocationSchema = z.object({
  type: optStr(100),
  label: optStr(500),
  address: optStr(500),
  city: optStr(255),
  state: optStr(255),
  country: optStr(255),
  postal_code: optStr(50),
  notes: optStr(1000),
  latitude: optNum(z.number().min(-90).max(90)),
  longitude: optNum(z.number().min(-180).max(180)),
});

const personBaseFields = {
  lastName: optStr(255),
  patronymic: optStr(255),
  date_of_birth: dateString,
  dateOfBirth: dateString,
  deceased: z.boolean().optional(),
  dateOfDeath: dateString,
  category: optStr(1000),
  status: optStr(1000),
  crmStatus: optStr(1000),
  caseName: optStr(1000), // deprecated (issue #83) — case_id is now the real grouping, see CaseManagement.js
  case_id: optId(),
  notes: optStr(1000),
  profilePictureUrl: optStr(2000),
  aliases: optArray(z.string()),
  locations: optArray(personLocationSchema),
  // JSONB blobs stored as-is by the route. They MUST be declared here even
  // though we don't validate their internals — validate() strips unknown
  // fields, and the route writes `field || []`, so an undeclared field
  // doesn't just fail to save: editing a person WIPES it to empty.
  // connections entries without a person_id can't be rendered or resolved
  // (a null person_id used to crash the Entity Network view, issue #56), so
  // they are dropped rather than rejected — rejecting would make a person
  // with one bad legacy entry uneditable.
  connections: optArray(z.looseObject(linkDetailFields)).transform((arr) =>
    arr.filter((c) => c && c.person_id != null)
  ),
  osintData: optArray(z.record(z.string(), z.any())),
  attachments: optArray(z.record(z.string(), z.any())),
  custom_fields: z
    .union([z.record(z.string(), z.any()), z.null().transform(() => ({}))])
    .optional(),
};

const PersonCreateSchema = z.object({
  firstName: z.string().min(1, 'First name is required').max(255),
  // Required on create, immutable via the generic update route (issue #83) —
  // moving a person between projects is a deliberate future action, not
  // absorbed here.
  project_id: reqId('project_id'),
  ...personBaseFields,
});

const PersonUpdateSchema = z
  .object({
    firstName: z.string().min(1).max(255).optional(),
    ...personBaseFields,
  });

// ── Businesses ────────────────────────────────────────────────────────────────

const employeeSchema = z.object({
  name: z.string(),
  // Real reference to a person record. Entries created before this existed —
  // and any typed in free-hand — carry only a name, so the graph still falls
  // back to name matching when it's absent (issue #65).
  person_id: optId(),
  // zbyte64's ask: separate decision makers from employees. Deliberately a
  // boolean, not a role enum — "those role labels are largely superficial,
  // they describe expected rituals, but not the dynamic of collective
  // decision making". The specific title stays in the free-text role field.
  is_decision_maker: z.union([z.boolean(), z.null().transform(() => false)]).optional(),
  role: optStr(500),
  department: optStr(500),
  email: optStr(500),
  notes: optStr(2000),
});

const businessBaseFields = {
  type: optStr(255),
  industry: optStr(255),
  status: optStr(255),
  email: z.union([z.string().email(), z.literal(''), z.null()]).optional(),
  website: z.union([z.string().url(), z.literal(''), z.null()]).optional(),
  phone: z
    .union([
      z.string().regex(/^[\d\s\-\+\(\)]+$/, 'Invalid phone format'),
      z.literal(''),
      z.null(),
    ])
    .optional(),
  address: optStr(500),
  city: optStr(500),
  state: optStr(500),
  country: optStr(500),
  postal_code: optStr(500),
  registration_number: optStr(500),
  notes: optStr(500),
  registration_date: dateString,
  latitude: optNum(z.number().min(-90).max(90)),
  longitude: optNum(z.number().min(-180).max(180)),
  owner_person_id: optId(),
  // A business can be owned by another business, so ownership chains (holding
  // companies, shells) are representable rather than collapsing to one hop.
  owner_business_id: optId(),
  // Known to have no owner, e.g. a government body (discussion #140).
  no_owner: z.boolean().optional(),
  // "Doing business as". No default: a client that doesn't send the field
  // must not clear it (the route keeps the stored names).
  trade_names: z.array(z.string().trim().max(255)).max(50)
    .transform((names) => [...new Set(names.filter(Boolean))]).optional(),
  employees: optArray(employeeSchema),
  case_id: optId(),
};

const BusinessCreateSchema = z.object({
  name: z.string().min(1, 'Business name is required').max(255),
  project_id: reqId('project_id'),
  ...businessBaseFields,
});

const BusinessUpdateSchema = z.object({
  name: z.string().min(1, 'Business name is required').max(255),
  ...businessBaseFields,
});

// ── Settings: geocoding provider (issue #62) ─────────────────────────────────
// Each key is three-state: absent means "leave the stored key alone" (the form
// never echoes a key back), '' means "clear it". The provider list comes from
// the registry so adding a provider doesn't need a schema edit.
const { PROVIDER_IDS } = require('../services/geocodingProviders');

const apiKeyField = z.union([z.string().max(255), z.null().transform(() => '')]).optional();

const SettingsGeocodingUpdateSchema = z.object({
  provider: z.enum(PROVIDER_IDS).optional(),
  apiKeys: z.object(
    Object.fromEntries(PROVIDER_IDS.map((id) => [id, apiKeyField]))
  ).partial().optional(),
});

const SettingsUpdateCheckSchema = z.object({
  updateCheckEnabled: z.boolean(),
});

// Server-side global app settings (issue #91): branding + the system-wide
// defaults for language/theme that a user's own preference (auth.js /me)
// can override. All fields optional — PUT sends only what changed, same
// convention as SettingsGeocodingUpdateSchema.
const SettingsBrandingUpdateSchema = z.object({
  appName: optStr(120),
  appLogo: z.union([z.string().max(500), z.null()]).optional(),
  defaultLanguage: z.union([z.string().regex(/^[a-z]{2}(-[A-Z]{2})?$/), z.null()]).optional(),
  defaultThemeMode: z.enum(['light', 'dark', 'system']).optional(),
  // A theme id from frontend/src/themes/themes.js; an unknown one shows GHOST.
  defaultTheme: z.string().regex(/^[a-z][a-z-]{1,30}$/).optional(),
});

// Archived-project retention (issue #88): number of days a project may sit
// in 'closed' status before the retention scheduler deletes it and all its
// data. 0 = never (the default). Capped at 10 years.
const SettingsProjectRetentionSchema = z.object({
  retentionDays: z.number().int().min(0).max(3650),
});

// ── Tools ─────────────────────────────────────────────────────────────────────

const toolBaseFields = {
  link: z.union([z.string().url(), z.literal(''), z.null()]).optional(),
  description: optStr(1000),
  category: optStr(1000),
  status: optStr(255),
  tags: optArray(z.string()),
  notes: optStr(1000),
};

// Bulk import. Rows are validated individually and reported per row rather
// than rejecting the whole file for one bad URL — a 200-row tool list with one
// typo should import 199 tools and tell you about the one.
const ToolImportRowSchema = z.object({
  name: z.string().min(1).max(255),
  // Deliberately laxer than ToolCreateSchema: spreadsheets are full of bare
  // domains like "shodan.io". Normalised to a URL by the route rather than
  // rejected.
  link: optStr(2000),
  description: optStr(1000),
  category: optStr(1000),
  status: optStr(255),
  tags: optArray(z.string()),
  notes: optStr(1000),
});

const ToolBulkImportSchema = z.object({
  tools: z.array(ToolImportRowSchema).min(1, 'No rows to import').max(2000),
  // How to treat a row whose name already exists.
  mode: z.enum(['skip', 'update']).default('skip'),
});

// Integrated tools and sharing (issue #96). All optional: a field that isn't
// sent keeps its current value on update, so older clients (and the MCP
// server) that only send the base fields don't reset a tool's sharing.
// project_ids is deliberately NOT optArray: that defaults to [], which would
// clear a tool's projects on every update that omits it.
const toolSharingFields = {
  kind: z.enum(['link', 'integration']).optional(),
  integration_id: optStr(64),
  visibility: z.enum(['all', 'projects', 'private']).optional(),
  project_ids: z.array(z.number().int().positive()).max(500).optional(),
  enabled: z.boolean().optional(),
  credential_mode: z.enum(['shared', 'per_user']).optional(),
};

const ToolCreateSchema = z.object({
  name: z.string().min(1, 'Tool name is required').max(255),
  ...toolBaseFields,
  ...toolSharingFields,
});

const ToolUpdateSchema = z.object({
  name: z.string().min(1, 'Tool name is required').max(255),
  ...toolBaseFields,
  ...toolSharingFields,
});

// scope 'shared': the tool's key for everyone (managers of the tool only).
// scope 'mine': the caller's own key, for tools set to per-user keys.
const ToolCredentialSchema = z.object({
  scope: z.enum(['shared', 'mine']),
  secret: z.string().min(1, 'Enter the API key').max(2000),
});

const ToolRunSchema = z.object({
  operation: z.string().min(1).max(41),
  // Empty is allowed for searches that take no input; every other kind
  // rejects an empty value itself (normalizeInput).
  input: z.string().max(2000).default(''),
  person_id: optId(),
});

const ToolExportSchema = z.object({
  include_config: z.boolean().default(false),
  passphrase: optStr(200),
  tool_ids: z.array(z.number().int().positive()).max(5000).optional(),
});

const ToolFileImportSchema = z.object({
  data: z.record(z.string(), z.any()),
  include_config: z.boolean().default(false),
  passphrase: optStr(200),
  mode: z.enum(['skip', 'update']).default('skip'),
  // Assign every imported tool to this project instead of what the file says.
  project_id: optId(),
});

const IntegrationImportSchema = z.object({
  manifest: z.record(z.string(), z.any()),
  replace: z.boolean().optional(),
});

// Integration builder: one test call for a manifest that isn't installed,
// and a mapping preview on a response the builder already has.
const IntegrationDraftTestSchema = z.object({
  manifest: z.record(z.string(), z.any()),
  operation_id: optStr(41),
  input: z.string().max(2000).default(''),
  secret: optStr(2000),
});

const IntegrationDraftMapSchema = z.object({
  results: z.record(z.string(), z.any()),
  json: z.any(),
});

const SettingsToolsSchema = z.object({
  allow_user_tools: z.boolean(),
});

// Single sign-on (issue #105): an admin links a waiting sign-in to a user,
// or creates a user for it.
const SsoLinkSchema = z.object({ user_id: z.number().int().positive() });
const SsoCreateSchema = z.object({ role: z.enum(['admin', 'user']).optional() });

// Sections switched off for the whole instance (utils/modules.js).
const SettingsModulesSchema = z.object({
  disabled: z.array(z.enum(require('../utils/modules').SWITCHABLE_MODULES)).max(20),
});

// Deleting the people selected in the table view (discussion #140).
const PeopleBulkDeleteSchema = z.object({
  ids: z.array(z.number().int().positive()).min(1).max(500),
});

// Appending OSINT data found by an integration to a person (issue #96).
const PersonOsintAppendSchema = z.object({
  entries: z.array(z.object({
    type: z.string().min(1).max(100),
    value: z.string().min(1).max(1000),
    notes: optStr(1000),
    source: z.object({
      tool_id: z.number().int().positive().optional(),
      tool_name: z.string().max(255).optional(),
      integration_id: z.string().max(64).optional(),
      operation: z.string().max(100).optional(),
      query: z.string().max(2000).optional(),
      retrieved_at: z.string().max(40).optional(),
      // How many times the value occurred in that search's results (#96).
      occurrences: z.number().int().min(1).max(1000000000).optional(),
      // Where the records it occurred in say they come from (a provider's
      // `database` field), and the saved record a value was taken from.
      record_sources: z.array(z.string().min(1).max(200)).max(20).optional(),
      record_id: z.number().int().positive().optional(),
      record_path: z.string().max(500).optional(),
    }).optional(),
  })).min(1).max(200),
});

// Saving full integration records on a person (issue #96). Each record's size
// and depth are checked in the route (utils/osintRecords.js).
const OsintRecordsAddSchema = z.object({
  person_id: z.number().int().positive(),
  records: z.array(z.object({
    data: z.union([z.record(z.string(), z.any()), z.array(z.any())]),
    record_source: z.string().max(200).optional(),
    occurrences: z.number().int().min(1).max(1000000000).optional(),
    source: z.object({
      tool_id: z.number().int().positive().optional(),
      tool_name: z.string().max(255).optional(),
      integration_id: z.string().max(64).optional(),
      operation: z.string().max(100).optional(),
      query: z.string().max(2000).optional(),
      retrieved_at: z.string().max(40).optional(),
    }).optional(),
  })).min(1).max(200),
});

// ── Cases ─────────────────────────────────────────────────────────────────────

// Status vocabularies must match what the UI actually sends (CaseManagement.js
// and Dashboard.js option lists), not an idealised set.
const caseBaseFields = {
  description: optStr(2000),
  status: z.enum(['active', 'on_hold', 'closed']).nullable().optional(),
};

const CaseCreateSchema = z.object({
  case_name: z.string().min(1, 'Case name is required').max(255),
  project_id: reqId('project_id'),
  ...caseBaseFields,
});

const CaseUpdateSchema = z.object({
  case_name: z.string().min(1, 'Case name is required').max(255),
  ...caseBaseFields,
});

// ── Projects ──────────────────────────────────────────────────────────────────
// The hard isolation boundary (issue #83) — a project is close to "a fresh
// database" per investigation. Cases (above) nest inside a project.

const projectBaseFields = {
  description: optStr(2000),
  status: z.enum(['active', 'on_hold', 'closed']).nullable().optional(),
  allow_cross_linking: z.boolean().nullable().optional(),
  icon: optStr(8),
};

const ProjectCreateSchema = z.object({
  name: z.string().min(1, 'Project name is required').max(255),
  ...projectBaseFields,
});

const ProjectUpdateSchema = z.object({
  name: z.string().min(1, 'Project name is required').max(255),
  ...projectBaseFields,
});

// ── Project Members (issue #84) ──────────────────────────────────────────────
// project_role lives on the membership row, not on `users` -- the same user
// can be a manager on one project and an investigator on another.

const ProjectMemberCreateSchema = z.object({
  user_id: reqId('user_id'),
  project_role: z.enum(['owner', 'manager', 'investigator']),
});

const ProjectMemberUpdateSchema = z.object({
  project_role: z.enum(['owner', 'manager', 'investigator']),
});

// ── Relationships ─────────────────────────────────────────────────────────────
// Real rows as of issue #83 (previously only JSONB `connections` on people /
// `employees` + owner_* on businesses, which stay as-is — see the migration
// comment in 20260818000003_relationships_table.js). source_id/target_id are
// unconstrained ints: Postgres has no polymorphic FK across people/businesses,
// same looseness this codebase already accepts for subject/holder columns.

const entityTypeEnum = z.enum(['person', 'business', 'crypto_wallet']);

const relationshipBaseFields = {
  case_id: optId(),
  relationship_type: z.string().min(1, 'relationship_type is required').max(100),
  note: optStr(2000),
  ...linkDetailFields,
};

const RelationshipCreateSchema = z.object({
  project_id: reqId('project_id'),
  source_type: entityTypeEnum,
  source_id: reqId('source_id'),
  target_type: entityTypeEnum,
  target_id: reqId('target_id'),
  ...relationshipBaseFields,
});

const RelationshipUpdateSchema = z.object({
  ...relationshipBaseFields,
});

// ── Todos ─────────────────────────────────────────────────────────────────────

const TODO_STATUSES = ['open', 'in_progress', 'on_hold', 'attention', 'done', 'cancelled'];

const TodoCreateSchema = z.object({
  text: z.string().min(1, 'Todo text is required').max(2000),
  status: z.enum(TODO_STATUSES).nullable().optional().default('open'),
  last_update_comment: optStr(1000),
  project_id: reqId('project_id'),
  case_id: optId(),
});

const TodoUpdateSchema = z
  .object({
    text: z.string().min(1).max(2000).optional(),
    status: z.enum(TODO_STATUSES).nullable().optional(),
    last_update_comment: optStr(1000),
    case_id: optId(),
  })
  .refine((data) => data.text !== undefined || data.status !== undefined, {
    message: 'text or status is required',
  });

// ── Travel History ────────────────────────────────────────────────────────────

const travelHistoryBaseFields = {
  location_type: optStr(255),
  location_name: optStr(255),
  address: optStr(255),
  city: optStr(255),
  state: optStr(255),
  country: optStr(255),
  postal_code: optStr(255),
  latitude: optNum(z.number().min(-90).max(90)),
  longitude: optNum(z.number().min(-180).max(180)),
  arrival_date: dateString,
  departure_date: dateString,
  purpose: optStr(1000),
  transportation_mode: optStr(1000),
  notes: optStr(1000),
};

const TravelHistoryCreateSchema = z.object({ ...travelHistoryBaseFields });
const TravelHistoryUpdateSchema = z.object({ ...travelHistoryBaseFields });

// ── Properties ────────────────────────────────────────────────────────────────

const propertyBaseFields = {
  property_type: optStr(500),
  description: optStr(500),
  address: optStr(500),
  city: optStr(500),
  state: optStr(500),
  country: optStr(500),
  postal_code: optStr(500),
  notes: optStr(500),
  latitude: optNum(z.number().min(-90).max(90)),
  longitude: optNum(z.number().min(-180).max(180)),
  owner_person_id: optId(),
  case_id: optId(),
  area_sqm: optNum(z.number().nonnegative()),
  purchase_value: optNum(z.number().nonnegative()),
};

const PropertyCreateSchema = z.object({
  name: z.string().min(1, 'Property name is required').max(255),
  project_id: reqId('project_id'),
  ...propertyBaseFields,
});

const PropertyUpdateSchema = z.object({
  name: z.string().min(1, 'Property name is required').max(255),
  ...propertyBaseFields,
});

// ── Assets ────────────────────────────────────────────────────────────────────

const assetBaseFields = {
  category: optStr(500),
  identifier: optStr(500),
  description: optStr(500),
  notes: optStr(500),
  location_mode: z
    .enum(['with_holder', 'fixed_known', 'fixed_custom', 'unknown'])
    .nullable()
    .optional()
    .default('with_holder'),
  status: optStr(100),
  estimated_value: optAmount(),
  currency: optStr(10),
  latitude: optNum(z.number().min(-90).max(90)),
  longitude: optNum(z.number().min(-180).max(180)),
  location_name: optStr(255),
  address: optStr(255),
  city: optStr(255),
  state: optStr(255),
  country: optStr(255),
  postal_code: optStr(255),
  location_person_id: optId(),
  location_ref: z.union([z.string(), z.number(), z.null()]).optional(),
  owner_person_id: optId(),
  case_id: optId(),
};

// Optional initial holder on create — seeds an acquisition transaction.
// Must be declared here or validate()'s unknown-field stripping deletes it
// before the route can read it.
const initialHolderSchema = z
  .object({
    person_id: optId(),
    business_id: optId(),
    external: optStr(255),
    occurred_on: dateString,
  })
  .nullable()
  .optional();

const AssetCreateSchema = z.object({
  name: z.string().min(1, 'Asset name is required').max(255),
  initial_holder: initialHolderSchema,
  project_id: reqId('project_id'),
  ...assetBaseFields,
});

const AssetUpdateSchema = z.object({
  name: z.string().min(1, 'Asset name is required').max(255),
  ...assetBaseFields,
});

// ── Crypto Wallets (issue #82) ───────────────────────────────────────────────
// Wallets are a first-class entity, not chain analysis -- see the migration
// comment in 20260819000001_crypto_wallets.js. network/status are open
// vocabularies backed by model_options (crypto_wallet_network/asset_status-
// style), same as assetBaseFields.category/status above, so plain optStr
// rather than z.enum.

const cryptoWalletBaseFields = {
  network: optStr(100),
  label: optStr(255),
  tags: optArray(z.string().max(100)),
  external_reference_url: optStr(1000),
  notes: optStr(1000),
  status: optStr(50),
  case_id: optId(),
};

const CryptoWalletCreateSchema = z.object({
  address: z.string().min(1, 'address is required').max(255),
  project_id: reqId('project_id'),
  ...cryptoWalletBaseFields,
});

const CryptoWalletUpdateSchema = z.object({
  address: z.string().min(1, 'address is required').max(255),
  ...cryptoWalletBaseFields,
});

// ── Online accounts ───────────────────────────────────────────────────────────
// A platform plus a username, id or link; a link to a known platform is enough
// on its own (utils/platforms.js). Nothing has a default here: on an edit,
// what isn't sent stays as it is.

const onlineAccountFields = {
  platform: optStr(100).describe('e.g. x, instagram, telegram; a site\'s domain for others. Taken from url when left out'),
  username: optStr(255),
  platform_user_id: optStr(255).describe('The platform\'s own id for the account; stays the same when it is renamed'),
  url: optStr(2000).describe('Link to the profile. Filled in from the platform and username when left out'),
  display_name: optStr(255),
  status: z.union([z.enum(['active', 'private', 'suspended', 'deleted', 'unknown']), z.literal('').transform(() => null), z.null()]).optional(),
  person_id: optId().describe('Owner. Leave both owners out when it is unknown'),
  business_id: optId().describe('Owner'),
  confidence: optNum(z.number().int().min(0).max(100)).describe('How sure it belongs to the owner, 0 to 100'),
  verification: linkDetailFields.verification,
  linked_email: optStr(255),
  linked_phone: optStr(100),
  created_on: partialDate,
  first_seen: partialDate,
  last_seen: partialDate,
  last_checked: partialDate,
  previous_usernames: z.array(z.object({ username: z.string().trim().min(1).max(255), until: partialDate })).max(100).optional(),
  evidence: linkDetailFields.evidence.describe('Where it was found, and when'),
  notes: optStr(10000),
  case_id: optId(),
};

const OnlineAccountUpdateSchema = z.object(onlineAccountFields);
const OnlineAccountCreateSchema = z.object({ project_id: reqId('project_id'), ...onlineAccountFields });
const OnlineAccountMoveSchema = z.object({
  entries: z.array(z.object({
    person_id: reqId('person_id'), type: z.string().min(1).max(100), value: z.string().min(1).max(1000),
  })).min(1).max(1000),
});

// ── Username suggestions (online-accounts plan, part 2) ───────────────────────
const UsernameSuggestionAcceptSchema = z.object({
  project_id: reqId('project_id'),
  id: z.string().min(1).max(600),
  // How the two are linked; not used when an account gets its owner.
  relationship_type: z.string().max(100).nullish(),
  // Why, in the reader's own language; GHOST writes one when it's left out.
  note: z.string().max(5000).nullish(),
});
const UsernameSuggestionDismissSchema = z.object({
  project_id: reqId('project_id'),
  ids: z.array(z.string().min(1).max(600)).min(1).max(500),
  dismissed: z.boolean().default(true),
});

// ── Leaked credentials (online-accounts plan, part 3) ─────────────────────────
// `secret` is never returned by any list; what isn't sent on an edit stays.
const leakFields = {
  person_id: optId().describe('Whose login it is. Leave both owners out when it is unknown'),
  business_id: optId().describe('Whose login it is'),
  account_id: optId().describe('The online account it belongs to; the account\'s owner then counts as the owner'),
  login: optStr(255).describe('The email address, username or phone number in the leak'),
  service: optStr(255).describe('The website or service the login is for'),
  leak_name: optStr(255).describe('The leak it comes from, e.g. "Collection #1"'),
  leak_date: partialDate,
  found_in: optStr(500).describe('Where you found it: a tool, a website, a file'),
  found_on: partialDate,
  kind: z.enum(['password', 'hash', 'none']).optional().describe('none: only known to be exposed'),
  hash_type: optStr(50).describe('e.g. md5, sha1, bcrypt'),
  secret: optStr(4000).describe('The password or hash. Stored encrypted; left out on an edit, it stays'),
  verification: linkDetailFields.verification,
  notes: optStr(10000),
};
const LeakedCredentialUpdateSchema = z.object(leakFields);
const LeakedCredentialCreateSchema = z.object({ project_id: reqId('project_id'), ...leakFields });
const { secret: _secret, ...leakFieldsWithoutSecret } = leakFields;
const LeakedCredentialFromRecordSchema = z.object({
  record_id: reqId('record_id'),
  path: z.string().min(1).max(2000).describe('Where the password is in the record, e.g. result[2].password'),
  ...leakFieldsWithoutSecret,
  kind: z.enum(['password', 'hash']).default('password'),
});
const SettingsLeakedCredentialsSchema = z.object({ enabled: z.boolean() });
const ExportWithLeaksSchema = z.object({
  project_id: optId(),
  passphrase: z.string().min(8, 'The passphrase must be at least 8 characters').max(500),
});

// ── Files (issue #97) ─────────────────────────────────────────────────────────
// The upload is multipart: multer fills req.body with these as strings before
// validate() runs, which is why ids go through the coercing helpers. One of
// project_id or person_id is required; with person_id the project comes from
// the person (checked in the route).

const FileUploadSchema = z.object({
  project_id: optId(),
  person_id: optId(),
  description: optStr(2000),
});

// person_id: null moves a person's file to project level; a number attaches
// it to that person (same project only).
const FileUpdateSchema = z.object({
  description: optStr(2000),
  person_id: optId(),
});

// ── Transactions ──────────────────────────────────────────────────────────────
// Complex polymorphic rules are handled by the existing validateTransactionShape()
// in transactionHelpers.js.  Zod only enforces basic types here.

const TransactionCreateSchema = z.object({
  transaction_type: z.string().min(1, 'transaction_type is required'),
  occurred_on: dateString,
  value: optAmount(),
  currency: optStr(10),
  notes: optStr(1000),
  // Investigator-defined labels (e.g. 'city-council-conflict-of-interest') for
  // filtering and for driving an MCP/LLM pass over a subset (issue #65).
  tags: optArray(z.string().max(100)),
  item_label: optStr(1000),
  item_category: optStr(1000),
  from_person_id: optId(),
  to_person_id: optId(),
  from_business_id: optId(),
  to_business_id: optId(),
  from_wallet_id: optId(),
  to_wallet_id: optId(),
  tx_hash: optStr(255),
  from_external: optStr(255),
  to_external: optStr(255),
  subject_asset_id: optId(),
  subject_business_id: optId(),
  subject_property_id: optId(),
  location_business_id: optId(),
  location_property_id: optId(),
  location_name: optStr(255),
  location_address: optStr(255),
  location_city: optStr(255),
  location_country: optStr(255),
  location_latitude: optNum(z.number().min(-90).max(90)),
  location_longitude: optNum(z.number().min(-180).max(180)),
  // transaction body also uses address/city/country/state/postal_code for geocoding
  address: optStr(255),
  city: optStr(255),
  state: optStr(255),
  country: optStr(255),
  postal_code: optStr(255),
  latitude: optNum(z.number().min(-90).max(90)),
  longitude: optNum(z.number().min(-180).max(180)),
  case_id: optId(),
  project_id: reqId('project_id'),
});

// project_id is required on create, immutable via the generic update route
// (issue #83) — everything else about a transaction stays freely editable.
const TransactionUpdateSchema = TransactionCreateSchema.omit({ project_id: true });

// ── Settings — Custom Fields ──────────────────────────────────────────────────
// POST /custom-fields: field_name + field_label + field_type required
// PUT  /custom-fields/:id: field_label + field_type required (field_name immutable)

const SettingsCustomFieldCreateSchema = z.object({
  field_name: z
    .string()
    .min(1, 'field_name is required')
    .max(255)
    .regex(/^[a-zA-Z0-9_]+$/, 'field_name can only contain alphanumeric characters and underscores'),
  field_label: z.string().min(1, 'field_label is required').max(255),
  field_type: z.enum(['text', 'number', 'date', 'boolean', 'select'], {
    required_error: 'field_type is required',
  }),
  options: optArray(z.string()),
  is_active: z.boolean().nullable().optional(),
});

const SettingsCustomFieldUpdateSchema = z.object({
  field_label: z.string().min(1, 'field_label is required').max(255),
  field_type: z.enum(['text', 'number', 'date', 'boolean', 'select'], {
    required_error: 'field_type is required',
  }),
  options: optArray(z.string()),
  is_active: z.boolean().nullable().optional(),
});

// ── Settings — Model Options ──────────────────────────────────────────────────

const SettingsModelOptionCreateSchema = z.object({
  model_type: z.string().min(1, 'model_type is required').max(100),
  option_value: z.string().min(1, 'option_value is required').max(255),
  option_label: z.string().min(1, 'option_label is required').max(255),
  display_order: optNum(z.number().int()),
});

const SettingsModelOptionUpdateSchema = z.object({
  option_label: z.string().max(255).optional(),
  is_active: z.boolean().nullable().optional(),
  display_order: optNum(z.number().int()),
});

// ── Scratchpad ───────────────────────────────────────────────────────────────
// Private per-user notepad. Settings are a closed set of cosmetic/behaviour
// keys; unknown keys are stripped so the stored JSON can't grow arbitrarily.

const SCRATCHPAD_MAX_CONTENT = 20000;

const ScratchpadEntryCreateSchema = z.object({
  content: z.string().min(1, 'Content is required').max(SCRATCHPAD_MAX_CONTENT),
  source_label: optStr(255),
});

const ScratchpadEntryUpdateSchema = z.object({
  content: z.string().min(1, 'Content is required').max(SCRATCHPAD_MAX_CONTENT),
});

const SCRATCHPAD_CORNERS = ['bottom-right', 'bottom-left', 'top-right', 'top-left'];
const SCRATCHPAD_COLORS = ['default', 'amber', 'emerald', 'sky', 'violet', 'rose', 'slate'];
const SCRATCHPAD_FONT_SIZES = ['sm', 'md', 'lg'];

const ScratchpadSettingsSchema = z.object({
  enabled: z.boolean().optional(),
  showTodos: z.boolean().optional(),
  selectionButton: z.boolean().optional(),
  corner: z.enum(SCRATCHPAD_CORNERS).optional(),
  color: z.enum(SCRATCHPAD_COLORS).optional(),
  opacity: z.number().int().min(50).max(100).optional(),
  fontSize: z.enum(SCRATCHPAD_FONT_SIZES).optional(),
});

// ── exports ───────────────────────────────────────────────────────────────────

// ── Two-factor sign-in, passkeys and API tokens (issue #90) ──────────────────

// Second sign-in step: a code from the authenticator app, or a recovery code.
const MfaVerifySchema = z.object({
  code: z.string().max(20).optional(),
  recovery_code: z.string().max(40).optional(),
}).refine((b) => Boolean(b.code) !== Boolean(b.recovery_code), {
  message: 'Send either code or recovery_code',
});

// A WebAuthn response from the browser (@simplewebauthn/browser). Its inner
// structure is checked by @simplewebauthn/server, not here.
const webauthnResponse = z.object({ id: z.string().max(1024) }).passthrough();

const PasskeySignInSchema = z.object({
  response: webauthnResponse,
});

const TotpEnableSchema = z.object({
  code: z.string().max(20),
});

// Removing a sign-in method, new recovery codes: the current password again.
// The password is left out by accounts without one (single sign-on, #105):
// those confirm with a recent sign-in instead (routes/account.js).
const PasswordConfirmSchema = z.object({
  password: z.string().min(1).max(1024).optional(),
});

const PasskeyCreateSchema = z.object({
  response: webauthnResponse,
  name: z.string().trim().min(1).max(100),
});

const ApiTokenCreateSchema = z.object({
  name: z.string().trim().min(1).max(100),
  expires_in_days: z.union([z.literal(30), z.literal(90), z.literal(365)]).nullable().default(null),
  password: z.string().min(1).max(1024).optional(),
});

const SettingsSecuritySchema = z.object({
  mfa_required: z.boolean(),
});

module.exports = {
  validate,
  MfaVerifySchema,
  PasskeySignInSchema,
  TotpEnableSchema,
  PasswordConfirmSchema,
  PasskeyCreateSchema,
  ApiTokenCreateSchema,
  SettingsSecuritySchema,
  PersonCreateSchema,
  PersonUpdateSchema,
  BusinessCreateSchema,
  BusinessUpdateSchema,
  ToolBulkImportSchema,
  ToolCredentialSchema,
  ToolRunSchema,
  ToolExportSchema,
  ToolFileImportSchema,
  IntegrationImportSchema,
  IntegrationDraftTestSchema,
  IntegrationDraftMapSchema,
  SettingsToolsSchema,
  PersonOsintAppendSchema,
  PeopleBulkDeleteSchema,
  ToolImportRowSchema,
  ToolCreateSchema,
  ToolUpdateSchema,
  CaseCreateSchema,
  CaseUpdateSchema,
  ProjectCreateSchema,
  ProjectUpdateSchema,
  ProjectMemberCreateSchema,
  ProjectMemberUpdateSchema,
  LinkDetailsSchema,
  RelationshipCreateSchema,
  RelationshipUpdateSchema,
  TodoCreateSchema,
  TodoUpdateSchema,
  TravelHistoryCreateSchema,
  TravelHistoryUpdateSchema,
  PropertyCreateSchema,
  PropertyUpdateSchema,
  AssetCreateSchema,
  AssetUpdateSchema,
  CryptoWalletCreateSchema,
  CryptoWalletUpdateSchema,
  OnlineAccountCreateSchema,
  OnlineAccountUpdateSchema,
  OnlineAccountMoveSchema,
  UsernameSuggestionAcceptSchema,
  UsernameSuggestionDismissSchema,
  LeakedCredentialCreateSchema,
  LeakedCredentialUpdateSchema,
  LeakedCredentialFromRecordSchema,
  SettingsLeakedCredentialsSchema,
  ExportWithLeaksSchema,
  FileUploadSchema,
  FileUpdateSchema,
  OsintRecordsAddSchema,
  SettingsModulesSchema,
  SsoLinkSchema,
  SsoCreateSchema,
  TransactionCreateSchema,
  TransactionUpdateSchema,
  SettingsCustomFieldCreateSchema,
  SettingsCustomFieldUpdateSchema,
  SettingsGeocodingUpdateSchema,
  SettingsUpdateCheckSchema,
  SettingsBrandingUpdateSchema,
  SettingsProjectRetentionSchema,
  SettingsModelOptionCreateSchema,
  SettingsModelOptionUpdateSchema,
  ScratchpadEntryCreateSchema,
  ScratchpadEntryUpdateSchema,
  ScratchpadSettingsSchema,
};
