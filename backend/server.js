// File: backend/server.js
const express = require('express');
const cors = require('cors');
const { Pool } = require('pg');
const path = require('path');
const fs = require('fs');
const multer = require('multer');
const session = require('express-session');
const helmet = require('helmet');
const pgSession = require('connect-pg-simple')(session);

// All geocoding goes through ImprovedGeocodingService (Nominatim-throttled,
// DB-cached). The legacy services/geocodingService.js was removed — its
// exports were required but never called, and it bypassed the throttle.
let improvedGeocodingService;
const ImprovedGeocodingService = require('./services/improvedGeocodingService');

const app = express();
const PORT = process.env.PORT || 3001;

// --- Multer Configuration for Logo Uploads ---
const LOGO_UPLOAD_DIR = path.join(__dirname, 'public', 'uploads', 'logos');
if (!fs.existsSync(LOGO_UPLOAD_DIR)) {
  fs.mkdirSync(LOGO_UPLOAD_DIR, { recursive: true });
  console.log(`Created logo upload directory: ${LOGO_UPLOAD_DIR}`);
}

const logoStorage = multer.diskStorage({
  destination: function (req, file, cb) {
    cb(null, LOGO_UPLOAD_DIR);
  },
  filename: function (req, file, cb) {
    const uniqueSuffix = Date.now() + '-' + Math.round(Math.random() * 1E9);
    cb(null, 'app-logo-' + uniqueSuffix + path.extname(file.originalname));
  }
});

const logoUpload = multer({
  storage: logoStorage,
  limits: { fileSize: 5 * 1024 * 1024 }, // 5MB limit
  fileFilter: function (req, file, cb) {
    checkFileType(file, /jpeg|jpg|png|gif/, cb);
  }
});

function checkFileType(file, filetypes, cb) {
  const extname = filetypes.test(path.extname(file.originalname).toLowerCase());
  const mimetype = filetypes.test(file.mimetype);
  if (mimetype && extname) {
    return cb(null, true);
  } else {
    cb('Error: Images Only (jpeg, jpg, png, gif)!');
  }
}

// Uploaded files (issue #97) are stored outside public/ — see
// services/fileStorage.js. Created up front so the first upload can't fail on
// a missing directory.
require('./services/fileStorage').ensureDirs();

// Validate critical environment variables — required in all environments
const requiredEnvVars = ['SESSION_SECRET'];
const missingVars = requiredEnvVars.filter(varName => !process.env[varName]);
if (missingVars.length > 0) {
  console.error('CRITICAL ERROR: Missing required environment variables:');
  missingVars.forEach(varName => console.error(`  - ${varName}`));
  process.exit(1);
}

if (process.env.SESSION_SECRET.length < 32) {
  console.error('CRITICAL ERROR: SESSION_SECRET must be at least 32 characters long.');
  process.exit(1);
}

// Additional production hardening checks
if (process.env.NODE_ENV === 'production') {
  if (!process.env.DB_PASSWORD) {
    console.error('CRITICAL ERROR: DB_PASSWORD is required in production.');
    process.exit(1);
  }

  const weakPasswords = ['changeme', 'password', 'admin', 'postgres', '12345678'];
  if (weakPasswords.includes(process.env.DB_PASSWORD.toLowerCase())) {
    console.error('CRITICAL ERROR: DB_PASSWORD is too weak for production use.');
    process.exit(1);
  }
}

if (process.env.NODE_ENV !== 'production') {
  if (!process.env.DB_PASSWORD || process.env.DB_PASSWORD === 'changeme') {
    console.warn('WARNING: Using default database password. Do NOT use in production.');
  }
}

const pool = new Pool({
  user: process.env.DB_USER || 'postgres',
  host: process.env.DB_HOST || 'db',
  database: process.env.DB_NAME || 'osint_crm_db',
  password: process.env.DB_PASSWORD,
  port: parseInt(process.env.DB_PORT || '5432', 10),
});

// Expose pool on app.locals so middleware can access it without circular requires
app.locals.pool = pool;

// ── Database bootstrap ────────────────────────────────────────────────────────
// Schema lives in Knex migrations (backend/migrations/, issue #48). On boot:
// run pending migrations, then ensure default model options (seeding re-runs
// every start so upgrades can introduce new defaults). Schema changes go in
// NEW migration files — never back into this file.
const { seedDefaults } = require('./config/seedDefaults');

const initializeDatabase = async () => {
  const knex = require('knex')(require('./knexfile'));
  try {
    const [batchNo, applied] = await knex.migrate.latest();
    console.log(applied.length
      ? `Applied ${applied.length} database migration(s) in batch ${batchNo}: ${applied.join(', ')}`
      : 'Database schema is up to date.');
  } finally {
    await knex.destroy();
  }
  await seedDefaults(pool);
  // Built-in OSINT tool integrations (issue #96) ship as JSON files; refresh
  // them on every start so an upgrade brings the new versions.
  const synced = await require('./services/integrations/registry').syncBuiltins(pool);
  console.log(`Built-in integrations available: ${synced}`);
};

initializeDatabase().then(() => {
  // Initialize improved geocoding service after database is ready
  improvedGeocodingService = new ImprovedGeocodingService(pool);
  app.locals.improvedGeocodingService = improvedGeocodingService;
  console.log('Improved geocoding service initialized');

  // Update availability check — reads the public releases API, downloads
  // nothing, and can be disabled entirely in Settings.
  const { UpdateCheckService } = require('./services/updateCheckService');
  app.locals.updateCheckService = new UpdateCheckService(pool, APP_VERSION);

  // Archived-project retention sweep (issue #88). Off unless an operator sets
  // a retention window in Settings; reads the policy live on each run.
  const { ProjectRetentionService } = require('./services/projectRetentionService');
  app.locals.projectRetentionService = new ProjectRetentionService(pool);
  app.locals.projectRetentionService.start();

  // Uploaded files (issue #97): removes stored files whose row is gone, e.g.
  // after a project delete.
  const { FileSweepService } = require('./services/fileStorage');
  app.locals.fileSweepService = new FileSweepService(pool);
  app.locals.fileSweepService.start();
  app.locals.projectRetentionService.onProjectDeleted = () => app.locals.fileSweepService.requestSweep();

  // Photo metadata (file-metadata plan): files uploaded before it existed are
  // read once, a few at a time, in the background.
  const { MetadataBackfill } = require('./services/fileMetadata');
  app.locals.metadataBackfill = new MetadataBackfill(pool);
  app.locals.metadataBackfill.start();
}).catch((err) => {
  console.error('Error during database initialization:', err.stack);
  // An unreachable database otherwise shows up only as "container is
  // unhealthy" in `docker compose up` (issue #94), so name the likely cause.
  if (['ENOTFOUND', 'EAI_AGAIN', 'ECONNREFUSED', 'ETIMEDOUT'].includes(err.code)) {
    const target = `${process.env.DB_HOST || 'db'}:${process.env.DB_PORT || '5432'}`;
    console.error(`Cannot reach PostgreSQL at ${target}. If you use the bundled database, check that ` +
      'the db container is running (`docker compose ps -a`). If you use your own server, check ' +
      'DB_HOST/DB_PORT in .env.');
  }
  process.exit(1);
});

// Proxies allowed to name the client's address for the rate limits: GHOST's
// nginx by default; TRUST_PROXY=2 behind one more reverse proxy (#115).
const trustProxy = require('./utils/trustProxy').readTrustProxy(process.env.TRUST_PROXY);
if (trustProxy.warning) console.warn(trustProxy.warning);
app.set('trust proxy', trustProxy.value);

// Security headers on every API response (helmet). The frontend's pages get
// theirs from nginx (frontend/security-headers.conf). The API returns JSON
// and files, never pages, so its policy blocks everything; the API docs page
// and file downloads set their own. HSTS is left to nginx, which sends it
// only behind an HTTPS proxy. Referrer-Policy is no-referrer (helmet default).
app.use(helmet({
  contentSecurityPolicy: {
    useDefaults: false,
    directives: { defaultSrc: ["'none'"], frameAncestors: ["'none'"], baseUri: ["'none'"], formAction: ["'none'"] },
  },
  strictTransportSecurity: false,
  xFrameOptions: { action: 'deny' },
}));

app.use(cors({
  origin: process.env.FRONTEND_URL || 'http://localhost:3000',
  credentials: true
}));
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true, limit: '10mb' }));
app.use('/public', express.static(path.join(__dirname, 'public')));

// Personal API tokens (issue #90): "Authorization: Bearer ghost_…" signs a
// request in as the token's owner. Runs first; such requests skip the
// session store entirely.
const { apiTokenAuth } = require('./middleware/apiToken');
app.use(apiTokenAuth(pool));

// Session configuration
const sessionMiddleware = session({
  store: new pgSession({
    pool: pool,
    tableName: 'user_sessions',
    createTableIfMissing: true
  }),
  secret: process.env.SESSION_SECRET,
  resave: false,
  saveUninitialized: false,
  cookie: {
    secure: process.env.NODE_ENV === 'production',
    httpOnly: true,
    sameSite: 'strict',
    maxAge: 30 * 24 * 60 * 60 * 1000 // 30 days
  }
});
app.use(require('./middleware/insecureCookieHint').insecureCookieHint({ secureCookie: process.env.NODE_ENV === 'production' }));
app.use((req, res, next) => (req.apiToken ? next() : sessionMiddleware(req, res, next)));

// Single sign-on sessions end when the identity provider's session ends
// (issue #105); see the middleware for how.
const { ssoSessionCheck } = require('./middleware/ssoSessionCheck');
app.use(ssoSessionCheck());

// Import audit logging middleware
const { auditMiddleware } = require('./middleware/auditLog');
const { requireAuth, requireAdmin } = require('./middleware/auth');
app.use(auditMiddleware);

// Import and mount routes
const authRoutes = require('./routes/auth');
const oidcRoutes = require('./routes/oidc');
const accountRoutes = require('./routes/account');
const usersRoutes = require('./routes/users');
const auditLogsRoutes = require('./routes/auditLogs');
const businessesRoutes = require('./routes/businesses');
const relationshipsRoutes = require('./routes/relationships');
const casesRoutes = require('./routes/cases');
const projectsRoutes = require('./routes/projects');
const geocodingRoutes = require('./routes/geocoding');
const locationsRoutes = require('./routes/locations');
const peopleRoutes = require('./routes/people');
const searchRoutes = require('./routes/search');
// Single source of truth for the running version — surfaced by /api/version
// and used to decide whether a newer release exists.
const APP_VERSION = require('./package.json').version;
const { installInfo } = require('./services/updateCheckService');

const settingsRoutes = require('./routes/settings');
const todosRoutes = require('./routes/todos');
const toolsRoutes = require('./routes/tools');
const travelHistoryRoutes = require('./routes/travelHistory');
const wirelessNetworksRoutes = require('./routes/wirelessNetworks');
const propertiesRoutes = require('./routes/properties');
const assetsRoutes = require('./routes/assets');
const cryptoWalletsRoutes = require('./routes/cryptoWallets');
const onlineAccountsRoutes = require('./routes/onlineAccounts');
const usernamesRoutes = require('./routes/usernames');
const leakedCredentialsRoutes = require('./routes/leakedCredentials');
const { validate, ExportWithLeaksSchema, LeakedCredentialUpdateSchema } = require('./middleware/schemas');
const { FIELDS: LEAK_FIELDS, leaksVisible, leakRow, insertLeak, openLeak } = require('./utils/leakedCredentials');
const { encryptWithPassphrase, decryptWithPassphrase } = require('./utils/secretBox');
const transactionsRoutes = require('./routes/transactions');
const ledgerRoutes = require('./routes/ledger');
const graphRoutes = require('./routes/graph');
const filesRoutes = require('./routes/files');
const osintRecordsRoutes = require('./routes/osintRecords');
const integrationsRoutes = require('./routes/integrations');
const scratchpadRoutes = require('./routes/scratchpad');
const openapiSpec = require('./utils/openapiSpec');

// Machine-readable API description generated from the Zod schemas (issue #44).
// Mounted before the generic /api routers so no catch-all pattern shadows it.
app.get('/api/openapi.json', requireAuth, (req, res) => {
  res.json(openapiSpec);
});

// Browsable version of that document (issue #93). On by default; an operator
// who doesn't want it reachable can switch it off.
if (process.env.API_DOCS_ENABLED !== 'false') {
  app.use('/api/docs', require('./routes/apiDocs'));
}

app.use('/api/auth/oidc', oidcRoutes);
app.use('/api/auth', authRoutes);
app.use('/api/account', accountRoutes);
app.use('/api/users', usersRoutes);
app.use('/api/audit-logs', auditLogsRoutes);
app.use('/api/businesses', businessesRoutes);
app.use('/api/relationships', relationshipsRoutes);
app.use('/api/cases', casesRoutes);
app.use('/api/projects', projectsRoutes);
app.use('/api/geocode', geocodingRoutes);
app.use('/api/locations', locationsRoutes);
app.use('/api/people', peopleRoutes);
app.use('/api/search', searchRoutes);
app.use('/api/settings', settingsRoutes);
app.use('/api/todos', todosRoutes);
app.use('/api/scratchpad', scratchpadRoutes);
app.use('/api/tools', toolsRoutes);
app.use('/api', travelHistoryRoutes);
app.use('/api/wireless-networks', wirelessNetworksRoutes);
app.use('/api/properties', propertiesRoutes);
app.use('/api/assets', assetsRoutes);
app.use('/api/crypto-wallets', cryptoWalletsRoutes);
app.use('/api/online-accounts', onlineAccountsRoutes);
app.use('/api/usernames', usernamesRoutes);
app.use('/api/leaked-credentials', leakedCredentialsRoutes);
app.use('/api/transactions', transactionsRoutes);
app.use('/api', ledgerRoutes);
app.use('/api/graph', graphRoutes);
app.use('/api/files', filesRoutes);
app.use('/api/records', osintRecordsRoutes);
app.use('/api/integrations', integrationsRoutes);

app.get('/api', (req, res) => {
  res.json({ message: "Hello from the OSINT CRM Backend!" });
});

// Health check endpoint for Docker healthcheck and monitoring
// Release notes and how this instance is installed (for the update dialog's
// commands) are for admins only; everyone else gets the version numbers.
app.get('/api/version', requireAuth, async (req, res) => {
  const service = req.app.locals.updateCheckService;
  if (!service) return res.json({ currentVersion: APP_VERSION, checkEnabled: false, updateAvailable: false });
  try {
    const { releases, ...status } = await service.getStatus({ force: req.query.force === '1' });
    if (req.session.userRole !== 'admin') return res.json(status);
    res.json({ ...status, releases: releases || [], install: installInfo() });
  } catch (err) {
    console.error('Error checking for updates:', err.message);
    res.json({ currentVersion: APP_VERSION, checkEnabled: true, updateAvailable: false, checkFailed: true });
  }
});

app.get('/api/health', async (req, res) => {
  try {
    // Check database connectivity
    await pool.query('SELECT 1');
    res.status(200).json({
      status: 'healthy',
      timestamp: new Date().toISOString(),
      uptime: process.uptime(),
      database: 'connected'
    });
  } catch (error) {
    console.error('Health check failed:', error.message);
    res.status(503).json({
      status: 'unhealthy',
      timestamp: new Date().toISOString(),
      database: 'disconnected'
    });
  }
});

app.post('/api/upload/logo', requireAdmin, logoUpload.single('appLogo'), (req, res) => {
  if (!req.file) {
    return res.status(400).json({ error: 'No file uploaded or file type incorrect.' });
  }
  const logoUrl = `/public/uploads/logos/${req.file.filename}`;
  res.json({ message: 'Logo uploaded successfully!', logoUrl: logoUrl });
});


// Export/Import endpoints
//
// Export 1.5: everything the import can bring back, for the whole instance or
// (?project_id=) one project. Relationships and crypto wallets were missing
// before 1.5, so links between people, businesses and wallets were lost (the
// people.connections column the file still carries stopped being written in
// #83). Not in the file, by design: users and project memberships (they
// belong to the instance), uploaded files' contents (back up the files_data
// volume), scratchpad notes (private), API keys. For a full backup use
// pg_dump plus the files_data volume.
//
// Leaked credentials are left out here; POST /api/export adds them, encrypted
// with a passphrase.
async function buildExport(projectId) {
  const scoped = (table) => (projectId
    ? pool.query(`SELECT * FROM ${table} WHERE project_id = $1 ORDER BY id`, [projectId])
    : pool.query(`SELECT * FROM ${table} ORDER BY id`));
  const [
    people, todos, customFields, modelOptions, cases, travelHistory, businesses, properties,
    assets, transactions, wirelessNetworks, osintRecords, cryptoWallets, relationships, projects, tools, onlineAccounts,
  ] = await Promise.all([
    scoped('people'),
    scoped('todos'),
    pool.query('SELECT * FROM custom_person_fields ORDER BY id'),
    pool.query('SELECT * FROM model_options ORDER BY id'),
    scoped('cases'),
    scoped('travel_history'),
    scoped('businesses'),
    scoped('properties'),
    scoped('assets'),
    scoped('transactions'),
    scoped('wireless_networks'),
    projectId
      ? pool.query('SELECT r.* FROM osint_records r JOIN people p ON p.id = r.person_id WHERE p.project_id = $1 ORDER BY r.id', [projectId])
      : pool.query('SELECT * FROM osint_records ORDER BY id'),
    scoped('crypto_wallets'),
    scoped('relationships'),
    pool.query(`SELECT id, name, description, status, allow_cross_linking, icon, created_at FROM projects
                ${projectId ? 'WHERE id = $1' : ''} ORDER BY id`, projectId ? [projectId] : []),
    // Tools belong to the instance, not to a project: whole-instance exports only.
    projectId ? { rows: [] } : pool.query('SELECT * FROM tools ORDER BY id'),
    scoped('online_accounts'),
  ]);

  return {
    version: '1.7',
    exportDate: new Date().toISOString(),
    scope: projectId ? 'project' : 'all',
    data: {
      projects: projects.rows,
      people: people.rows,
      businesses: businesses.rows,
      cryptoWallets: cryptoWallets.rows,
      onlineAccounts: onlineAccounts.rows,
      relationships: relationships.rows,
      properties: properties.rows,
      assets: assets.rows,
      transactions: transactions.rows,
      wirelessNetworks: wirelessNetworks.rows,
      osintRecords: osintRecords.rows,
      tools: tools.rows,
      todos: todos.rows,
      customFields: customFields.rows,
      modelOptions: modelOptions.rows,
      cases: cases.rows,
      travelHistory: travelHistory.rows,
    },
  };
}

// → the project's id, null for the whole instance; throws with a statusCode.
async function exportScope(value) {
  if (value == null) return null;
  const projectId = parseInt(value, 10);
  if (!(projectId > 0)) throw Object.assign(new Error('project_id must be a project id'), { statusCode: 400 });
  if (!(await pool.query('SELECT 1 FROM projects WHERE id = $1', [projectId])).rows.length) throw Object.assign(new Error('Project not found'), { statusCode: 404 });
  return projectId;
}

function sendExport(res, projectId, exportData) {
  res.setHeader('Content-Type', 'application/json');
  res.setHeader('Content-Disposition',
    `attachment; filename="osint-crm-export-${projectId ? `project-${projectId}-` : ''}${Date.now()}.json"`);
  res.json(exportData);
}

function exportFailed(res, err) {
  if (err.statusCode) return res.status(err.statusCode).json({ error: err.message });
  console.error('Error exporting data:', err);
  return res.status(500).json({ error: 'Failed to export data' });
}

app.get('/api/export', requireAdmin, async (req, res) => {
  try {
    const projectId = await exportScope(req.query.project_id);
    sendExport(res, projectId, await buildExport(projectId));
  } catch (err) {
    exportFailed(res, err);
  }
});

// The same file with the leaked credentials in it, sealed as one block: who
// and which service is as sensitive as the password. The passphrase is in the
// body, so it doesn't end up in an address or a proxy's log.
app.post('/api/export', requireAdmin, validate(ExportWithLeaksSchema), async (req, res) => {
  try {
    if (!await leaksVisible(req, pool)) return res.status(403).json({ error: 'Leaked credentials are switched off, or not available to API tokens' });
    const projectId = await exportScope(req.body.project_id);
    const exportData = await buildExport(projectId);
    const { rows } = await pool.query(
      `SELECT * FROM leaked_credentials ${projectId ? 'WHERE project_id = $1' : ''} ORDER BY id`, projectId ? [projectId] : []);
    const records = rows.map((r) => ({ id: r.id, ...Object.fromEntries(LEAK_FIELDS.map((k) => [k, r[k]])), secret: r.secret_enc ? openLeak(r.secret_enc) : null }));
    await pool.query(
      `INSERT INTO audit_logs (entity_type, entity_id, field_name, old_value, new_value, action, user_id)
       VALUES ('leaked_credential', $1, 'export', NULL, $2, 'view', $3)`,
      [projectId || 0, `${rows.length} exported, encrypted with a passphrase${projectId ? ` (project ${projectId})` : ''}`, req.session.userId]);
    exportData.leakedCredentials = {
      count: records.length,
      unreadable: records.filter((r) => r.kind !== 'none' && r.secret === null).length,
      sealed: encryptWithPassphrase(req.body.passphrase, JSON.stringify(records)),
    };
    sendExport(res, projectId, exportData);
  } catch (err) {
    exportFailed(res, err);
  }
});

app.post('/api/import', requireAdmin, async (req, res) => {
  const importData = req.body;

  if (!importData || !importData.version || !importData.data) {
    return res.status(400).json({ error: 'Invalid import data format' });
  }

  // ?strict=1 — roll back on any record failure instead of best-effort partial import
  const strictMode = req.query.strict === '1';

  // Leaked credentials in the file: read before anything is written, so a
  // wrong passphrase doesn't leave half an import behind.
  let leaks = [];
  let leaksSkipped = null;
  if (importData.leakedCredentials?.sealed) {
    if (!await leaksVisible(req, pool)) leaksSkipped = 'leaked credentials are switched off here';
    else if (!importData.passphrase) leaksSkipped = 'no passphrase given';
    else {
      try {
        leaks = JSON.parse(decryptWithPassphrase(String(importData.passphrase), importData.leakedCredentials.sealed));
        if (!Array.isArray(leaks)) throw new Error('not a list');
      } catch (err) {
        return res.status(400).json({ error: err.message === 'Wrong passphrase' ? 'Wrong passphrase' : 'The leaked credentials in the file could not be read' });
      }
    }
  }

  // Every case-scoped table now has a NOT NULL project_id (issue #83), so
  // imported data has to land somewhere explicit -- there's no reasonable
  // default project to guess at import time.
  const importProjectId = req.query.project_id ? parseInt(req.query.project_id, 10) : null;
  if (!importProjectId) {
    return res.status(400).json({ error: 'project_id is required (pass ?project_id=<id> — choose the project this import should land in)' });
  }

  const { syncPersonConnections, syncBusinessRelationships, syncBusinessOwnership } = require('./routes/relationships');

  const client = await pool.connect();
  
  // Helper function to ensure proper JSON string for JSONB fields
  const toJSONString = (data) => {
    if (data === null || data === undefined) return '[]';
    if (typeof data === 'string') {
      try {
        JSON.parse(data);
        return data;
      } catch (e) {
        return JSON.stringify(data);
      }
    }
    return JSON.stringify(data);
  };
  
  const importErrors = [];

  // Each record behind a savepoint: in PostgreSQL one failed statement aborts
  // the whole transaction, so without it every record after a bad one failed
  // too and COMMIT quietly rolled everything back, while the answer said
  // "imported with some errors".
  const tryInsert = async (label, fn) => {
    await client.query('SAVEPOINT import_record');
    try {
      const value = await fn();
      await client.query('RELEASE SAVEPOINT import_record');
      return value;
    } catch (err) {
      await client.query('ROLLBACK TO SAVEPOINT import_record');
      console.warn('Import warning:', label, err.message);
      importErrors.push({ record: label, error: err.message });
      // In strict mode, re-throw so the transaction rolls back
      if (strictMode) throw err;
      return undefined;
    }
  };
  // Export 1.5 carries the relationships table itself; older files only
  // people.connections and the business owner/employee fields.
  const fileRelationships = Array.isArray(importData.data.relationships) ? importData.data.relationships : null;
  const imported = {};
  const count = (key) => { imported[key] = (imported[key] || 0) + 1; };

  try {
    await client.query('BEGIN');

    // Create a mapping for person IDs (old ID -> new ID)
    const personIdMapping = {};

    // Import in order to respect foreign key constraints.
    //
    // Case names are unique across the whole instance. A case of the same
    // name in the target project is reused (its description and status
    // updated); one in ANOTHER project is never touched or linked to: the
    // imported case gets the project's name appended instead. Without this,
    // importing the same file into a second project updated the first
    // project's case and linked the new records into it.
    // importedCases: name in the file -> { id, name } in this project.
    const importedCases = {};
    // Exported rows carry case_id; the file's own case list turns it into a name.
    const fileCaseName = {};
    for (const c of importData.data.cases || []) if (c && c.id != null) fileCaseName[c.id] = c.case_name;
    const caseNameOf = (row) => row.case_name || (row.case_id != null ? fileCaseName[row.case_id] : null) || null;
    if (importData.data.cases) {
      const projectName = (await client.query('SELECT name FROM projects WHERE id = $1', [importProjectId])).rows[0]?.name || `project ${importProjectId}`;
      for (const caseItem of importData.data.cases) {
        if (!caseItem.case_name) continue;
        await tryInsert(`case:${caseItem.case_name}`, async () => {
          const existing = await client.query('SELECT id, project_id FROM cases WHERE case_name = $1', [caseItem.case_name]);
          const row = existing.rows[0];
          if (row && row.project_id === importProjectId) {
            await client.query('UPDATE cases SET description = $1, status = $2 WHERE id = $3',
              [caseItem.description, caseItem.status, row.id]);
            importedCases[caseItem.case_name] = { id: row.id, name: caseItem.case_name };
            return;
          }
          let name = row ? `${caseItem.case_name} (${projectName})` : caseItem.case_name;
          for (let n = 2; (await client.query('SELECT 1 FROM cases WHERE case_name = $1', [name])).rows.length; n++) {
            name = `${caseItem.case_name} (${projectName} ${n})`;
          }
          const created = await client.query(
            'INSERT INTO cases (case_name, description, status, project_id) VALUES ($1, $2, $3, $4) RETURNING id',
            [name, caseItem.description, caseItem.status, importProjectId]
          );
          importedCases[caseItem.case_name] = { id: created.rows[0].id, name };
        });
      }
    }
    // A case named in a record but not in the file's case list may still
    // exist in the target project.
    const caseFor = async (caseName) => {
      if (!caseName) return null;
      if (importedCases[caseName]) return importedCases[caseName];
      const { rows } = await client.query('SELECT id FROM cases WHERE case_name = $1 AND project_id = $2', [caseName, importProjectId]);
      importedCases[caseName] = rows[0] ? { id: rows[0].id, name: caseName } : null;
      return importedCases[caseName];
    };

    if (importData.data.customFields) {
      for (const field of importData.data.customFields) {
        const optionsJSON = field.options ? toJSONString(field.options) : '[]';
        await tryInsert(`customField:${field.field_name}`, () => client.query(
          `INSERT INTO custom_person_fields (field_name, field_label, field_type, options, is_active)
           VALUES ($1, $2, $3, $4::jsonb, $5)
           ON CONFLICT (field_name) DO UPDATE
           SET field_label = EXCLUDED.field_label, field_type = EXCLUDED.field_type,
               options = EXCLUDED.options, is_active = EXCLUDED.is_active`,
          [field.field_name, field.field_label, field.field_type, optionsJSON, field.is_active]
        ));
      }
    }

    if (importData.data.modelOptions) {
      for (const option of importData.data.modelOptions) {
        await tryInsert(`modelOption:${option.model_type}/${option.option_value}`, () => client.query(
          `INSERT INTO model_options (model_type, option_value, option_label, is_active, display_order)
           VALUES ($1, $2, $3, $4, $5)
           ON CONFLICT (model_type, option_value) DO UPDATE
           SET option_label = EXCLUDED.option_label, is_active = EXCLUDED.is_active,
               display_order = EXCLUDED.display_order`,
          [option.model_type, option.option_value, option.option_label, option.is_active, option.display_order]
        ));
      }
    }

    if (importData.data.people) {
      for (const person of importData.data.people) {
        const osintDataJSON = person.osint_data ? toJSONString(person.osint_data) : '[]';
        const attachmentsJSON = person.attachments ? toJSONString(person.attachments) : '[]';
        const connectionsJSON = person.connections ? toJSONString(person.connections) : '[]';
        const locationsJSON = person.locations ? toJSONString(person.locations) : '[]';
        const customFieldsJSON = person.custom_fields ? toJSONString(person.custom_fields) : '{}';

        await tryInsert(`person:${person.first_name} ${person.last_name}`, async () => {
          // case_id is what groups people under a case (issue #83); case_name
          // alone left imported people outside every case.
          const personCase = await caseFor(caseNameOf(person));
          const result = await client.query(
            `INSERT INTO people (first_name, last_name, patronymic, aliases, date_of_birth, category, status,
                                 crm_status, case_name, case_id, profile_picture_url, notes, osint_data,
                                 attachments, connections, locations, custom_fields, project_id,
                                 deceased, date_of_death)
             VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13::jsonb, $14::jsonb, $15::jsonb, $16::jsonb, $17::jsonb, $18, $19, $20)
             RETURNING id`,
            [person.first_name, person.last_name, person.patronymic || null, person.aliases,
             person.date_of_birth, person.category, person.status, person.crm_status,
             personCase ? personCase.name : caseNameOf(person), personCase ? personCase.id : null,
             person.profile_picture_url, person.notes, osintDataJSON, attachmentsJSON,
             connectionsJSON, locationsJSON, customFieldsJSON, importProjectId,
             person.deceased === true || !!person.date_of_death, person.date_of_death || null]
          );
          if (person.id && result.rows[0]) {
            personIdMapping[person.id] = result.rows[0].id;
          }
          count('people');
        });
      }
    }

    if (importData.data.tools) {
      for (const tool of importData.data.tools) {
        await tryInsert(`tool:${tool.name}`, () => client.query(
          `INSERT INTO tools (name, link, description, category, status, tags, notes)
           VALUES ($1, $2, $3, $4, $5, $6, $7)`,
          [tool.name, tool.link, tool.description, tool.category, tool.status, tool.tags, tool.notes]
        ));
      }
    }

    if (importData.data.todos) {
      for (const todo of importData.data.todos) {
        await tryInsert(`todo:${todo.text?.slice(0, 30)}`, () => client.query(
          `INSERT INTO todos (text, status, last_update_comment, project_id)
           VALUES ($1, $2, $3, $4)`,
          [todo.text, todo.status, todo.last_update_comment, importProjectId]
        ));
      }
    }

    if (importData.data.travelHistory) {
      for (const travel of importData.data.travelHistory) {
        const newPersonId = personIdMapping[travel.person_id];
        if (newPersonId) {
          await tryInsert(`travel:person${travel.person_id}`, () => client.query(
            `INSERT INTO travel_history
             (person_id, location_type, location_name, address, city, state, country, postal_code,
              latitude, longitude, arrival_date, departure_date, purpose, transportation_mode, notes, project_id)
             VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16)`,
            [newPersonId, travel.location_type, travel.location_name, travel.address,
             travel.city, travel.state, travel.country, travel.postal_code,
             travel.latitude, travel.longitude, travel.arrival_date, travel.departure_date,
             travel.purpose, travel.transportation_mode, travel.notes, importProjectId]
          ));
        } else {
          importErrors.push({ record: `travel:person${travel.person_id}`, error: 'Person not found in import' });
        }
      }
    }

    // Cases of this project only (see importedCases above).
    const caseIdByName = {};
    for (const [fileName, c] of Object.entries(importedCases)) if (c) caseIdByName[fileName] = c.id;
    {
      const rows = await client.query('SELECT id, case_name FROM cases WHERE project_id = $1', [importProjectId]);
      rows.rows.forEach(r => { if (!(r.case_name in caseIdByName)) caseIdByName[r.case_name] = r.id; });
    }
    const remapCase = (row) => {
      const name = caseNameOf(row);
      return name && caseIdByName[name] ? caseIdByName[name] : null;
    };

    // Import businesses after people so owner_person_id can be remapped
    const businessIdMapping = {};
    if (importData.data.businesses) {
      for (const business of importData.data.businesses) {
        // Employees linked to a person point at that person's new id.
        const employees = Array.isArray(business.employees)
          ? business.employees.map((e) => (e && e.person_id != null ? { ...e, person_id: personIdMapping[e.person_id] || null } : e))
          : business.employees;
        const employeesJSON = employees ? toJSONString(employees) : '[]';
        const remappedOwnerId = business.owner_person_id
          ? (personIdMapping[business.owner_person_id] || null)
          : null;

        await tryInsert(`business:${business.name}`, async () => {
          const result = await client.query(
            `INSERT INTO businesses (name, type, industry, address, city, state, country, postal_code,
                                     latitude, longitude, phone, email, website, owner_person_id,
                                     registration_number, registration_date, status, employees, notes, case_id, project_id,
                                     trade_names, no_owner)
             VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18::jsonb, $19, $20, $21, $22, $23)
             RETURNING id`,
            [business.name, business.type, business.industry, business.address, business.city,
             business.state, business.country, business.postal_code, business.latitude, business.longitude,
             business.phone, business.email, business.website, remappedOwnerId,
             business.registration_number, business.registration_date, business.status,
             employeesJSON, business.notes, remapCase(business), importProjectId,
             Array.isArray(business.trade_names) ? business.trade_names : [], business.no_owner === true]
          );
          const newId = result.rows[0].id;
          // Older files have no relationships table: rebuild the owner and
          // employee links from the business's own fields (they were never
          // created on import before).
          if (!fileRelationships) {
            await syncBusinessRelationships(newId, importProjectId, remapCase(business),
              { ownerPersonId: remappedOwnerId, employees }, client);
          }
          // Last: a failed link undoes the whole business.
          if (business.id) businessIdMapping[business.id] = newId;
          count('businesses');
        });
      }
    }

    // ── Entities absent from the old export/import entirely (issue #74) ──────
    // Imported after people and businesses so their owner/party references can
    // be remapped onto the newly-inserted ids. Cases are matched by name, since
    // case_id is not stable across installs.
    const propertyIdMapping = {};
    if (importData.data.properties) {
      for (const prop of importData.data.properties) {
        await tryInsert(`property:${prop.name}`, async () => {
          const result = await client.query(
            `INSERT INTO properties (name, property_type, description, address, city, state, country,
                                     postal_code, latitude, longitude, owner_person_id, case_id, notes, project_id)
             VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14) RETURNING id`,
            [prop.name, prop.property_type, prop.description, prop.address, prop.city, prop.state,
             prop.country, prop.postal_code, prop.latitude, prop.longitude,
             prop.owner_person_id ? (personIdMapping[prop.owner_person_id] || null) : null,
             remapCase(prop), prop.notes, importProjectId]
          );
          if (prop.id && result.rows[0]) propertyIdMapping[prop.id] = result.rows[0].id;
        });
      }
    }

    const assetIdMapping = {};
    if (importData.data.assets) {
      for (const asset of importData.data.assets) {
        await tryInsert(`asset:${asset.name}`, async () => {
          const result = await client.query(
            `INSERT INTO assets (name, category, identifier, description, notes, estimated_value,
                                 currency, status, location_mode, location_person_id, location_ref,
                                 location_name, address, city, state, country, postal_code,
                                 latitude, longitude, case_id, project_id)
             VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, $19, $20, $21)
             RETURNING id`,
            [asset.name, asset.category, asset.identifier, asset.description, asset.notes,
             asset.estimated_value, asset.currency, asset.status, asset.location_mode,
             asset.location_person_id ? (personIdMapping[asset.location_person_id] || null) : null,
             asset.location_ref, asset.location_name, asset.address, asset.city, asset.state,
             asset.country, asset.postal_code, asset.latitude, asset.longitude, remapCase(asset), importProjectId]
          );
          if (asset.id && result.rows[0]) assetIdMapping[asset.id] = result.rows[0].id;
        });
      }
    }

    // Crypto wallets (issue #82; in the file since 1.5).
    const walletIdMapping = {};
    for (const wallet of importData.data.cryptoWallets || []) {
      await tryInsert(`cryptoWallet:${wallet.label || wallet.address}`, async () => {
        const { rows } = await client.query(
          `INSERT INTO crypto_wallets (address, network, label, tags, external_reference_url, notes, status, case_id, project_id)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9) RETURNING id`,
          [wallet.address, wallet.network, wallet.label, wallet.tags || [], wallet.external_reference_url,
           wallet.notes, wallet.status || 'active', remapCase(wallet), importProjectId]
        );
        if (wallet.id != null) walletIdMapping[wallet.id] = rows[0].id;
        count('cryptoWallets');
      });
    }

    // Online accounts (in the file since 1.7). An owner that isn't in the
    // file is reported, and the account kept without one.
    const accountIdMapping = {};
    const { accountRow, insertAccount } = require('./utils/onlineAccounts');
    const { OnlineAccountUpdateSchema } = require('./middleware/schemas');
    for (const account of importData.data.onlineAccounts || []) {
      const label = `onlineAccount:${account?.platform || ''}/${account?.username || account?.url || account?.id}`;
      await tryInsert(label, async () => {
        const parsed = OnlineAccountUpdateSchema.safeParse(account);
        if (!parsed.success) throw new Error(parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; '));
        const person = account.person_id != null ? personIdMapping[account.person_id] || null : null;
        const business = account.business_id != null ? businessIdMapping[account.business_id] || null : null;
        const { values, error } = accountRow({ ...parsed.data, person_id: person, business_id: business, case_id: remapCase(account) });
        if (error) throw new Error(error);
        const created = await insertAccount(client, importProjectId, values);
        if (account.id != null) accountIdMapping[account.id] = created.id;
        count('onlineAccounts');
        if ((account.person_id != null && !person) || (account.business_id != null && !business)) {
          importErrors.push({ record: label, error: 'imported without its owner, who is not in the file' });
        }
      });
    }

    // Leaked credentials: the block is only readable with its passphrase.
    if (leaksSkipped) importErrors.push({ record: `leakedCredentials (${importData.leakedCredentials.count ?? '?'})`, error: `skipped: ${leaksSkipped}` });
    for (const leak of leaks) {
      const label = `leakedCredential:${leak?.id}`;
      await tryInsert(label, async () => {
        const parsed = LeakedCredentialUpdateSchema.safeParse(leak);
        if (!parsed.success) throw new Error(parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; '));
        const mapped = (map, id) => (id != null ? map[id] || null : null);
        const placed = {
          person_id: mapped(personIdMapping, leak.person_id), business_id: mapped(businessIdMapping, leak.business_id), account_id: mapped(accountIdMapping, leak.account_id),
        };
        const { values, error } = leakRow({ ...parsed.data, ...placed }, importProjectId);
        if (error) throw new Error(error);
        await insertLeak(client, importProjectId, values);
        count('leakedCredentials');
        const lost = Object.keys(placed).filter((k) => leak[k] != null && !placed[k]);
        if (lost.length) importErrors.push({ record: label, error: `imported without its ${lost.map((k) => k.replace('_id', '')).join(' and ')}, not in the file` });
      });
    }

    if (importData.data.transactions) {
      for (const tx of importData.data.transactions) {
        await tryInsert(`transaction:${tx.item_label || tx.transaction_type}`, () => client.query(
          `INSERT INTO transactions (transaction_type, item_label, item_category, subject_asset_id,
                                     subject_business_id, subject_property_id, from_person_id,
                                     from_business_id, from_external, to_person_id, to_business_id,
                                     to_external, value, currency, occurred_on, location_business_id,
                                     location_property_id, location_name, address, city, state,
                                     country, postal_code, latitude, longitude, case_id, notes, tags, project_id,
                                     from_wallet_id, to_wallet_id, tx_hash)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18,
                   $19, $20, $21, $22, $23, $24, $25, $26, $27, $28, $29, $30, $31, $32)`,
          [tx.transaction_type, tx.item_label, tx.item_category,
           tx.subject_asset_id ? (assetIdMapping[tx.subject_asset_id] || null) : null,
           tx.subject_business_id ? (businessIdMapping[tx.subject_business_id] || null) : null,
           tx.subject_property_id ? (propertyIdMapping[tx.subject_property_id] || null) : null,
           tx.from_person_id ? (personIdMapping[tx.from_person_id] || null) : null,
           tx.from_business_id ? (businessIdMapping[tx.from_business_id] || null) : null,
           tx.from_external,
           tx.to_person_id ? (personIdMapping[tx.to_person_id] || null) : null,
           tx.to_business_id ? (businessIdMapping[tx.to_business_id] || null) : null,
           tx.to_external, tx.value, tx.currency, tx.occurred_on,
           tx.location_business_id ? (businessIdMapping[tx.location_business_id] || null) : null,
           tx.location_property_id ? (propertyIdMapping[tx.location_property_id] || null) : null,
           tx.location_name, tx.address, tx.city, tx.state, tx.country, tx.postal_code,
           tx.latitude, tx.longitude, remapCase(tx), tx.notes, tx.tags || [], importProjectId,
           tx.from_wallet_id ? (walletIdMapping[tx.from_wallet_id] || null) : null,
           tx.to_wallet_id ? (walletIdMapping[tx.to_wallet_id] || null) : null,
           tx.tx_hash || null]
        ).then(() => count('transactions')));
      }
    }

    if (importData.data.wirelessNetworks) {
      for (const net of importData.data.wirelessNetworks) {
        await tryInsert(`wirelessNetwork:${net.ssid || net.bssid}`, () => client.query(
          `INSERT INTO wireless_networks (ssid, bssid, latitude, longitude, accuracy, encryption,
                                          signal_strength, frequency, channel, network_type,
                                          confidence_level, first_seen, last_seen, scan_date,
                                          person_id, association_note, association_confidence,
                                          import_source, notes, tags, area_name, password,
                                          associated_person_ids, associated_business_ids, project_id)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18,
                   $19, $20, $21, $22, $23, $24, $25)`,
          [net.ssid, net.bssid, net.latitude, net.longitude, net.accuracy, net.encryption,
           net.signal_strength, net.frequency, net.channel, net.network_type, net.confidence_level,
           net.first_seen, net.last_seen, net.scan_date,
           net.person_id ? (personIdMapping[net.person_id] || null) : null,
           net.association_note, net.association_confidence, net.import_source, net.notes,
           net.tags || [], net.area_name, net.password,
           (net.associated_person_ids || []).map(id => personIdMapping[id] || id),
           (net.associated_business_ids || []).map(id => businessIdMapping[id] || id),
           importProjectId]
        ));
      }
    }

    // Saved integration records (issue #96, export 1.4). Values taken from a
    // record point at it by id in their finding (source.record_id), so those
    // ids are rewritten to the new records afterwards.
    if (importData.data.osintRecords) {
      const { recordHash, recordProblem } = require('./utils/osintRecords');
      const recordIdMapping = {};
      for (const rec of importData.data.osintRecords) {
        const personId = personIdMapping[rec.person_id];
        if (!personId || recordProblem(rec.data)) continue;
        await tryInsert(`osintRecord:${rec.id}`, async () => {
          const { rows } = await client.query(
            `INSERT INTO osint_records (person_id, data, data_hash, record_source, occurrences, tool_name,
                                        integration_id, operation, query, retrieved_at, created_at)
             VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, COALESCE($11, CURRENT_TIMESTAMP))
             ON CONFLICT ON CONSTRAINT osint_records_unique DO UPDATE SET retrieved_at = EXCLUDED.retrieved_at
             RETURNING id`,
            [personId, JSON.stringify(rec.data), recordHash(rec.data), rec.record_source || null, rec.occurrences || 1,
              rec.tool_name || null, rec.integration_id || '', rec.operation || null, rec.query ?? null,
              rec.retrieved_at || null, rec.created_at || null]
          );
          recordIdMapping[rec.id] = rows[0].id;
        });
      }
      for (const person of importData.data.people || []) {
        const newPersonId = personIdMapping[person.id];
        const osint = Array.isArray(person.osint_data) ? person.osint_data : [];
        if (!newPersonId || !osint.some((e) => (e.sources || []).some((src) => src.record_id))) continue;
        const remap = (src) => (src && src.record_id
          ? { ...src, record_id: recordIdMapping[src.record_id] || undefined }
          : src);
        const rewritten = osint.map((e) => ({ ...e, ...(e.source ? { source: remap(e.source) } : {}), ...(e.sources ? { sources: e.sources.map(remap) } : {}) }));
        await tryInsert(`osintRecordLinks:${newPersonId}`, () => client.query(
          'UPDATE people SET osint_data = $1::jsonb WHERE id = $2', [JSON.stringify(rewritten), newPersonId]
        ));
      }
    }

    // owner_business_id is a self-reference, so it can only be resolved once
    // every business exists (issue #65).
    if (importData.data.businesses) {
      for (const business of importData.data.businesses) {
        const newId = businessIdMapping[business.id];
        const newOwnerId = business.owner_business_id ? businessIdMapping[business.owner_business_id] : null;
        if (newId && newOwnerId) {
          await tryInsert(`businessOwner:${business.name}`, async () => {
            await client.query('UPDATE businesses SET owner_business_id = $1 WHERE id = $2', [newOwnerId, newId]);
            if (!fileRelationships) await syncBusinessOwnership(newId, importProjectId, null, null, newOwnerId, client);
          });
        }
      }
    }

    // The relationships table (export 1.5, details since 1.6): every link between people,
    // businesses and wallets, onto the new ids. A link whose other end isn't
    // in the file (a record in another project) can't be rebuilt.
    const relationshipIdMapping = {};
    if (fileRelationships) {
      const { remapRelationship, relationshipKey } = require('./utils/importRemap');
      const { detailValues } = require('./utils/linkDetails');
      const { LinkDetailsSchema } = require('./middleware/schemas');
      const maps = { person: personIdMapping, business: businessIdMapping, crypto_wallet: walletIdMapping };
      const seen = new Set();
      for (const rel of fileRelationships) {
        const r = remapRelationship(rel, maps);
        const label = `relationship:${rel?.source_type}${rel?.source_id}-${rel?.relationship_type}-${rel?.target_type}${rel?.target_id}`;
        if (!r.ok) { importErrors.push({ record: label, error: r.reason }); continue; }
        const key = relationshipKey(r, rel.relationship_type, rel.note);
        if (seen.has(key)) continue;
        seen.add(key);
        await tryInsert(label, async () => {
          const details = LinkDetailsSchema.safeParse(rel);
          if (!details.success) {
            throw new Error(details.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; '));
          }
          const { rows } = await client.query(
            `INSERT INTO relationships (project_id, case_id, source_type, source_id, target_type, target_id, relationship_type, note,
                                        confidence, verification, valid_from, valid_to, evidence)
             VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13::jsonb) RETURNING id`,
            [importProjectId, remapCase(rel), r.source_type, r.source_id, r.target_type, r.target_id,
             rel.relationship_type, rel.note ?? null, ...detailValues(details.data)]
          );
          if (rel.id != null) relationshipIdMapping[rel.id] = rows[0].id;
          count('relationships');
        });
      }
    }

    await client.query('COMMIT');

    // Remap connections onto the new person IDs and write them into
    // relationships (issue #83 -- connections is a computed field over that
    // table now, so writing the JSONB column here would be silently
    // ignored on every subsequent read). Done after COMMIT: syncPersonConnections
    // writes through the shared pool, not this transaction's client, so it
    // needs the imported people to actually exist first.
    if (importData.data.people && !fileRelationships) {
      for (const person of importData.data.people) {
        if (person.connections && person.connections.length > 0) {
          const newPersonId = personIdMapping[person.id];
          if (newPersonId) {
            const remappedConnections = person.connections
              .filter(conn => conn && conn.person_id != null)
              .map(conn => ({
                ...conn,
                person_id: personIdMapping[conn.person_id] || conn.person_id,
              }));
            try {
              await syncPersonConnections(newPersonId, importProjectId, null, remappedConnections);
            } catch (err) {
              console.warn('Import warning: connections for person', person.id, err.message);
              importErrors.push({ record: `connections:person${person.id}`, error: err.message });
            }
          }
        }
      }
    }

    // The new id of every record that had one in the file, so a converter can
    // update its records afterwards.
    const caseIdMapping = {};
    for (const c of importData.data.cases || []) {
      if (c.id != null && importedCases[c.case_name]) caseIdMapping[c.id] = importedCases[c.case_name].id;
    }
    const ids = {
      cases: caseIdMapping, people: personIdMapping, businesses: businessIdMapping, properties: propertyIdMapping,
      assets: assetIdMapping, cryptoWallets: walletIdMapping, relationships: relationshipIdMapping,
      onlineAccounts: accountIdMapping,
    };

    if (importErrors.length > 0) {
      // 207 Multi-Status: transaction committed but some records were skipped (issue #37)
      return res.status(207).json({
        partial: true,
        message: 'Data imported with some errors',
        imported,
        ids,
        errors: importErrors
      });
    }
    res.json({ partial: false, message: 'Data imported successfully', imported, ids });
  } catch (err) {
    await client.query('ROLLBACK');
    console.error('Error importing data:', err);
    if (strictMode) {
      return res.status(400).json({ error: 'Import rolled back due to record failure', details: err.message });
    }
    res.status(500).json({ error: 'Failed to import data: ' + err.message });
  } finally {
    client.release();
  }
});

// Docker control endpoints removed — shell-backed container management must not be exposed via the application API.


// System Health endpoint
app.get('/api/system/health', requireAuth, requireAdmin, async (req, res) => {
  try {
    const health = {
      status: 'healthy',
      timestamp: new Date().toISOString(),
      uptime: Math.floor(process.uptime()),
      memory: {
        used: Math.round(process.memoryUsage().heapUsed / 1024 / 1024), // MB
        total: Math.round(process.memoryUsage().heapTotal / 1024 / 1024), // MB
        rss: Math.round(process.memoryUsage().rss / 1024 / 1024), // MB
        external: Math.round(process.memoryUsage().external / 1024 / 1024) // MB
      },
      cpu: {
        usage: process.cpuUsage()
      },
      database: {
        status: 'connected',
        connections: pool.totalCount || 0,
        idle: pool.idleCount || 0,
        waiting: pool.waitingCount || 0
      },
      counts: {}
    };

    // Get data counts
    try {
      const peopleResult = await pool.query('SELECT COUNT(*) as count FROM people');
      health.counts.people = parseInt(peopleResult.rows[0].count);

      const businessesResult = await pool.query('SELECT COUNT(*) as count FROM businesses');
      health.counts.businesses = parseInt(businessesResult.rows[0].count);

      const toolsResult = await pool.query('SELECT COUNT(*) as count FROM tools');
      health.counts.tools = parseInt(toolsResult.rows[0].count);

      const todosResult = await pool.query('SELECT COUNT(*) as count FROM todos WHERE status != \'done\' AND status != \'cancelled\'');
      health.counts.activeTodos = parseInt(todosResult.rows[0].count);

      // Get recent activity
      const recentActivityResult = await pool.query(`
        SELECT COUNT(*) as count 
        FROM audit_logs 
        WHERE created_at > NOW() - INTERVAL '24 hours'
      `);
      health.counts.recentActivity = parseInt(recentActivityResult.rows[0].count);

    } catch (dbError) {
      console.error('Error fetching database counts:', dbError);
      health.database.status = 'error';
      health.status = 'degraded';
    }

    res.json(health);
  } catch (err) {
    console.error('Error getting system health:', err);
    res.status(500).json({
      status: 'unhealthy',
      timestamp: new Date().toISOString()
    });
  }
});


const errorHandler = require('./middleware/errorHandler');
app.use(errorHandler);

const server = app.listen(PORT, () => {
  console.log(`Backend server is running on http://localhost:${PORT}`);
});

// Graceful shutdown handler
const gracefulShutdown = async (signal) => {
  console.log(`\n${signal} received. Starting graceful shutdown...`);

  // Stop accepting new connections
  server.close(async () => {
    console.log('HTTP server closed.');

    try {
      // Close database pool
      await pool.end();
      console.log('Database pool closed.');
      process.exit(0);
    } catch (err) {
      console.error('Error during graceful shutdown:', err);
      process.exit(1);
    }
  });

  // Force shutdown after 10 seconds
  setTimeout(() => {
    console.error('Forced shutdown after timeout');
    process.exit(1);
  }, 10000);
};

// Handle shutdown signals
process.on('SIGTERM', () => gracefulShutdown('SIGTERM'));
process.on('SIGINT', () => gracefulShutdown('SIGINT'));

// Handle uncaught exceptions
process.on('uncaughtException', (err) => {
  console.error('Uncaught Exception:', err);
  gracefulShutdown('UNCAUGHT_EXCEPTION');
});

// Handle unhandled promise rejections
process.on('unhandledRejection', (reason, promise) => {
  console.error('Unhandled Rejection at:', promise, 'reason:', reason);
  gracefulShutdown('UNHANDLED_REJECTION');
});