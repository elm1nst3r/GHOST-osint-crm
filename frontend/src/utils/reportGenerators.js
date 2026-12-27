import { Document, Packer, Paragraph, HeadingLevel, AlignmentType, Table, TableRow, TableCell, TextRun, WidthType } from 'docx';
import { saveAs } from 'file-saver';
import i18n from '../i18n';
import { formatPersonName } from './personName';
import { recordSections } from './recordNormalize';
import { platformName } from './platforms';
import { accountName, ownerName } from './onlineAccounts';
import { leakFound, leakOrigin } from './leakedCredentials';
import { formatDate as formatLocalDate, formatDateTime as formatLocalDateTime, formatNumber, formatDay as formatLocalDay } from './format';

// 12.5 → "12.5" / "12,5" in the report's language.
const fixed = (value, digits) => formatNumber(value, { minimumFractionDigits: digits, maximumFractionDigits: digits });

// Report *output* was the last thing still hardcoded in English after the i18n
// pass (issue #63 — hunterghoul1 offered to translate it). These are plain
// functions rather than components, so they read i18n directly instead of
// taking a `t` prop; personName.js does the same. Markdown syntax stays in the
// code, never inside a catalog string, so translators only ever see prose.
const t = (key, opts) => i18n.t(`report.${key}`, opts);
const NA = () => t('notAvailable');

// Shared helpers

export const getFullName = (person) => formatPersonName(person, t('unknown'));

// A person-profile report is about one subject, but the surrounding roster is
// still needed to resolve connection targets by id — so narrow the *subjects*
// rather than the people array itself (issue #63).
export const subjectsOf = (people, options, selectedPerson) =>
  options.reportType === 'person-profile' && selectedPerson
    ? people.filter(p => p.id === selectedPerson.id)
    : people;

export const formatDate = (date) => {
  if (!date) return NA();
  // Follow the report's language, not a pinned locale — a Russian report with
  // "January 15, 2024" in it would be half-translated (issue #63).
  return formatLocalDate(date, { year: 'numeric', month: 'long', day: 'numeric' });
};

// A date of birth or death: a calendar day, '' if unknown.
const formatDay = (value) => formatLocalDay(value, { year: 'numeric', month: 'long', day: 'numeric' });

export const formatDateTime = (date) => {
  if (!date) return NA();
  return formatLocalDateTime(date, { year: 'numeric', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
};

// ── Report type → section presets ─────────────────────────────────────────
//
// A report type is a PRESET, not a lock. It used to override the section
// checkboxes at generation time, so for every type except Comprehensive the
// checkboxes were live-looking controls that changed nothing — and the preview,
// which resolved the same overrides, ignored them too. That's issue #77.
//
// Now the type seeds the checkboxes when it's chosen and the user can adjust
// from there, so what's ticked is exactly what gets generated.

export const REPORT_SECTIONS = [
  'includeSummary',
  'includePeople',
  'includeBusinesses',
  'includeConnections',
  'includeLocations',
  'includeOsintData',
  'includeAccounts',
  'includeLeaks',
  'includeRecords',
  'includeTodos',
  'includeCharts',
];

export const REPORT_TYPE_PRESETS = {
  // Everything the generators can produce.
  comprehensive: {
    includeSummary: true,
    includePeople: true,
    includeBusinesses: true,
    includeConnections: true,
    includeLocations: true,
    includeOsintData: true,
    includeAccounts: true,
    includeLeaks: false,
    leakSecrets: false,
    includeRecords: true,
    includeTodos: true,
    includeCharts: true,
  },
  // High-level only — no detailed profiles or connections.
  summary: {
    includeSummary: true,
    includePeople: false,
    includeBusinesses: false,
    includeConnections: false,
    includeLocations: false,
    includeOsintData: false,
    includeAccounts: false,
    includeLeaks: false,
    leakSecrets: false,
    includeRecords: false,
    includeTodos: true,
    includeCharts: true,
  },
  // Deep dive on one person — skip broad overviews and tasks.
  'person-profile': {
    includeSummary: false,
    includePeople: true,
    includeBusinesses: true,
    includeConnections: true,
    includeLocations: true,
    includeOsintData: true,
    includeAccounts: true,
    includeLeaks: false,
    leakSecrets: false,
    includeRecords: true,
    includeTodos: false,
    includeCharts: false,
  },
};

// Does the current selection still match its type's preset? Drives the
// "Custom" indicator, so it's clear the type is a starting point.
export const matchesPreset = (options) => {
  const preset = REPORT_TYPE_PRESETS[options.reportType];
  if (!preset) return true;
  return REPORT_SECTIONS.every((key) => !!options[key] === !!preset[key]);
};

// Kept as a passthrough: the options a caller holds are now the options that
// get generated, with nothing rewritten behind their back.
export const resolveOptions = (options) => options;

// Saved records (issue #96): normalized in recordNormalize.js, rendered as a
// table per tool + search, or record by record when a group has too many
// fields for a page. Each record says when it was found and how often.
const recordTitle = (group) => [group.tool || t('recordsAddedByHand'),
  group.queries.length ? t('recordsSearchedFor', { queries: group.queries.join(', ') }) : null,
  t('recordCount', { count: group.rows.length })].filter(Boolean).join(' · ');
const recordFound = (record) => [record.retrieved_at ? formatDate(record.retrieved_at) : '',
  record.occurrences > 1 ? t('foundTimes', { count: record.occurrences }) : ''].filter(Boolean).join(' · ');
// Online accounts of the people in the report; the others (a business's, or
// nobody's yet) when the report isn't about one person.
export const accountsIn = (accounts, people, subjects) => {
  const ids = new Set(subjects.map((p) => p.id));
  return (Array.isArray(accounts) ? accounts : []).filter((a) => (a.person_id ? ids.has(a.person_id) : subjects === people));
};
const accountCells = (a) => [platformName(a.platform), accountName(a), a.url || '', ownerName(a) || t('accountOwnerUnknown'),
  [a.status !== 'unknown' && i18n.t(`onlineAccounts.statuses.${a.status}`), a.verification && i18n.t(`linkDetails.verifications.${a.verification}`),
    a.confidence != null && i18n.t('linkDetails.sure', { value: a.confidence })].filter(Boolean).join(', '),
  a.notes || ''];
const ACCOUNT_COLUMNS = ['colPlatform', 'colUsername', 'colLink', 'colOwner', 'colStatus', 'colNotes'];

// Leaked credentials: only when chosen, and masked unless the passwords were
// asked for (ReportGenerator fetches those; each one is logged).
const leakCells = (c, secrets) => [c.login || '', c.service || '',
  c.kind === 'none' ? i18n.t('leaks.kinds.none') : secrets && c.secret != null ? c.secret
    : `•••••••• (${i18n.t(`leaks.kinds.${c.kind}`)}${c.hash_type ? `, ${c.hash_type}` : ''})`,
  leakOrigin(c), leakFound(c), ownerName(c) || t('accountOwnerUnknown'),
  [c.same_secret_logins > 1 && i18n.t(c.kind === 'hash' ? 'leaks.sameHash' : 'leaks.samePassword', { count: c.same_secret_logins }),
    c.verification && i18n.t(`linkDetails.verifications.${c.verification}`), c.notes].filter(Boolean).join('. ')];
// Inline code in a table: backticks get a longer fence, pipes an escape.
const codeCell = (v) => {
  const fence = '`'.repeat(Math.max(0, ...(String(v).match(/`+/g) || []).map((m) => m.length)) + 1);
  const text = String(v).replace(/\r?\n/g, ' ').replace(/\|/g, '\\|');
  return /^`|`$|^ | $/.test(text) ? `${fence} ${text} ${fence}` : `${fence}${text}${fence}`;
};
const LEAK_COLUMNS = ['colLogin', 'colService', 'colPassword', 'colLeak', 'colFoundIn', 'colOwner', 'colNotes'];

const sectionsFor = (subjects, records) => recordSections(subjects, Array.isArray(records) ? records : []);

// ── Markdown generator ──────────────────────────────────────────────────────

export const generateMarkdown = (data, options) => {
  options = resolveOptions(options);
  const { people, businesses, locations, todos, selectedCase, selectedPerson, records } = data;
  const subjects = subjectsOf(people, options, selectedPerson);
  const totalConnections = subjects.reduce((sum, p) => sum + (p.connections?.length || 0), 0);
  const reportTitle = selectedCase ? selectedCase.case_name
    : selectedPerson ? getFullName(selectedPerson) : t('generalReport');

  let md = '';

  md += `# ${t('investigationReport')}\n\n`;
  md += `## ${reportTitle}\n\n`;
  md += `**${t('generatedLabel')}:** ${formatDateTime(new Date())}  \n`;
  md += `**${t('reportIdLabel')}:** RPT-${Date.now()}  \n`;
  md += `**${t('classificationLabel')}:** ${t('confidential')}\n\n---\n\n`;

  // Summary statistics
  const activeTasks = todos.filter(t => t.status !== 'done').length;
  md += `## ${t('summaryStatistics')}\n\n`;
  md += `| ${t('colMetric')} | ${t('colCount')} |\n|--------|-------|\n`;
  md += `| ${t('statPeople')} | ${subjects.length} |\n`;
  md += `| ${t('statBusinesses')} | ${businesses.length} |\n`;
  md += `| ${t('statLocations')} | ${locations.length} |\n`;
  md += `| ${t('statConnections')} | ${totalConnections} |\n`;
  md += `| ${t('statActiveTasks')} | ${activeTasks} |\n\n`;

  // Executive summary
  if (options.includeSummary) {
    md += `## ${t('executiveSummary')}\n\n`;
    if (selectedCase) {
      md += `${t('caseCoverage', { case: selectedCase.case_name })}  \n`;
      md += `**${t('statusLabel')}:** ${selectedCase.status || t('statusActive')}  \n\n`;
      md += `${t('caseInvolves', { people: people.length, connections: totalConnections })}\n\n`;
    } else {
      md += `${t('comprehensiveIncludes', { people: subjects.length, connections: totalConnections })}\n\n`;
    }
    md += `### ${t('keyInsights')}\n\n`;
    if (people.length > 0) {
      const categories = [...new Set(subjects.map(p => p.category).filter(Boolean))];
      md += `- ${t('insightCategories', { count: categories.length })}\n`;
    }
    if (totalConnections > 0) {
      md += `- ${t('insightAvgConnections', { value: fixed(totalConnections / people.length, 1) })}\n`;
    }
    if (businesses.length > 0) {
      md += `- ${t('insightBusinesses', { count: businesses.length })}\n`;
    }
    md += `\n`;
  }

  // People profiles
  if (options.includePeople && subjects.length > 0) {
    md += `## ${t('peopleProfiles')}\n\n### ${t('overview')}\n\n`;
    md += `| ${t('colName')} | ${t('colCategory')} | ${t('colStatus')} | ${t('colConnections')} | ${t('colCase')} |\n`;
    md += `|------|----------|--------|-------------|------|\n`;
    subjects.forEach(p => {
      md += `| ${getFullName(p)} | ${p.category || NA()} | ${p.status || NA()} | ${p.connections?.length || 0} | ${p.case_name || NA()} |\n`;
    });
    md += `\n### ${t('detailedProfiles')}\n\n`;
    subjects.forEach((p, i) => {
      md += `#### ${i + 1}. ${getFullName(p)}\n\n`;
      md += `**${t('basicInformation')}:**\n`;
      md += `- **${t('colCategory')}:** ${p.category || NA()}\n`;
      md += `- **${t('colStatus')}:** ${p.status || NA()}\n`;
      md += `- **${t('colCase')}:** ${p.case_name || NA()}\n`;
      if (p.date_of_birth) md += `- **${t('dateOfBirthLabel')}:** ${formatDay(p.date_of_birth)}\n`;
      if (p.deceased) md += `- **${t('deceasedLabel')}:** ${formatDay(p.date_of_death) || t('deceasedDateUnknown')}\n`;
      if (p.aliases?.length > 0) md += `- **${t('knownAliasesLabel')}:** ${p.aliases.join(', ')}\n`;
      md += `- **${t('colConnections')}:** ${p.connections?.length || 0}\n\n`;
      if (p.notes) md += `**${t('notesLabel')}:**\n> ${p.notes}\n\n`;
    });
  }

  // OSINT data. The checkbox for this existed from the start but no generator
  // ever read it, so OSINT findings — the thing the tool is for — were absent
  // from every report ever produced (issues #63, #77).
  if (options.includeOsintData) {
    const withOsint = subjects.filter(p => Array.isArray(p.osint_data) && p.osint_data.length > 0);
    if (withOsint.length > 0) {
      md += `## ${t('osintIntelligence')}\n\n`;
      withOsint.forEach(p => {
        md += `### ${getFullName(p)}\n\n`;
        md += `| ${t('colType')} | ${t('colValue')} | ${t('colNotes')} |\n|------|-------|-------|\n`;
        p.osint_data.forEach(item => {
          md += `| ${item.type || t('unknown')} | ${item.value || ''} | ${item.note || item.notes || ''} |\n`;
        });
        md += `\n`;
      });
    }
  }

  const accounts = options.includeAccounts ? accountsIn(data.accounts, people, subjects) : [];
  if (accounts.length > 0) {
    const cell = (v) => String(v ?? '').replace(/\|/g, '\\|').replace(/\r?\n/g, '<br>');
    md += `## ${t('onlineAccounts')}\n\n| ${ACCOUNT_COLUMNS.map((c) => t(c)).join(' | ')} |\n|${ACCOUNT_COLUMNS.map(() => '---').join('|')}|\n`;
    md += `${accounts.map((a) => `| ${accountCells(a).map(cell).join(' | ')} |`).join('\n')}\n\n`;
  }

  const leaks = options.includeLeaks ? accountsIn(data.leaks, people, subjects) : [];
  if (leaks.length > 0) {
    // A password may hold any character: shown as code, without line breaks.
    const cell = (v) => String(v ?? '').replace(/\|/g, '\\|').replace(/\r?\n/g, '<br>');
    md += `## ${t('leakedCredentials')}\n\n| ${LEAK_COLUMNS.map((c) => t(c)).join(' | ')} |\n|${LEAK_COLUMNS.map(() => '---').join('|')}|\n`;
    md += `${leaks.map((c) => `| ${leakCells(c, options.leakSecrets).map((v, i) => (i === 2 && options.leakSecrets && c.secret != null ? codeCell(v) : cell(v))).join(' | ')} |`).join('\n')}\n\n`;
  }

  if (options.includeRecords) {
    const sections = sectionsFor(subjects, records);
    if (sections.length > 0) {
      const cell = (v) => String(v ?? '').replace(/\|/g, '\\|').replace(/\r?\n/g, '<br>');
      md += `## ${t('savedRecords')}\n\n`;
      sections.forEach(({ person, groups }) => {
        md += `### ${getFullName(person)}\n\n`;
        groups.forEach((g) => {
          md += `#### ${recordTitle(g)}\n\n`;
          if (g.layout === 'table') {
            const head = [...g.columns, t('colFound')];
            md += `| ${head.map(cell).join(' | ')} |\n|${head.map(() => '---').join('|')}|\n`;
            g.rows.forEach(({ values, record }) => {
              md += `| ${[...g.columns.map((c) => values[c] || ''), recordFound(record)].map(cell).join(' | ')} |\n`;
            });
            md += `\n`;
          } else {
            g.rows.forEach(({ values, record }, i) => {
              const found = recordFound(record);
              md += `**${t('recordN', { n: i + 1 })}**${found ? ` · ${found}` : ''}\n\n`;
              g.columns.filter((c) => values[c]).forEach((c) => { md += `- **${c}:** ${values[c]}\n`; });
              md += `\n`;
            });
          }
        });
      });
    }
  }

  // Business profiles
  if (options.includeBusinesses !== false && businesses.length > 0) {
    md += `## ${t('businessProfiles')}\n\n`;
    md += `| ${t('colName')} | ${t('colIndustry')} | ${t('colAddress')} | ${t('colWebsite')} |\n|------|----------|---------|----------|\n`;
    businesses.forEach(b => {
      md += `| ${b.name || t('unknown')} | ${b.industry || NA()} | ${b.address || NA()} | ${b.website || NA()} |\n`;
    });
    md += `\n### ${t('detailedBusinessInformation')}\n\n`;
    businesses.forEach((b, i) => {
      md += `#### ${i + 1}. ${b.name || t('unknownBusiness')}\n\n`;
      if (b.industry) md += `**${t('colIndustry')}:** ${b.industry}  \n`;
      if (b.address) md += `**${t('colAddress')}:** ${b.address}  \n`;
      if (b.website) md += `**${t('colWebsite')}:** [${b.website}](${b.website})  \n`;
      if (b.description) md += `\n**${t('descriptionLabel')}:**\n${b.description}\n\n`;
      else md += `\n`;
    });
  }

  // Connections analysis
  if (options.includeConnections && totalConnections > 0) {
    md += `## ${t('connectionsAnalysis')}\n\n`;
    md += `**${t('totalDocumentedConnections')}:** ${totalConnections}\n\n`;
    md += `### ${t('connectionDetails')}\n\n`;
    md += `| ${t('colFrom')} | ${t('colTo')} | ${t('colRelationship')} | ${t('colNotes')} |\n|------|----|--------------|----- |\n`;
    subjects.forEach(p => {
      p.connections?.forEach(conn => {
        const target = people.find(t => t.id === conn.person_id);
        if (target) {
          md += `| ${getFullName(p)} | ${getFullName(target)} | ${conn.type || t('unknown')} | ${conn.note || ''} |\n`;
        }
      });
    });
    md += `\n`;
  }

  // Location analysis
  if (options.includeLocations && locations.length > 0) {
    md += `## ${t('locationAnalysis')}\n\n`;
    md += `**${t('totalLocationsTracked')}:** ${locations.length}\n\n`;
    const byType = {};
    locations.forEach(loc => {
      const key = loc.type || t('unknown');
      (byType[key] = byType[key] || []).push(loc);
    });
    Object.entries(byType).forEach(([type, locs]) => {
      md += `### ${t('locationGroup', { type, count: locs.length })}\n\n`;
      md += `| ${t('colLocation')} | ${t('colCoordinates')} | ${t('colDetails')} |\n|----------|-------------|----------|\n`;
      locs.slice(0, 10).forEach(loc => {
        const name = loc.address || loc.name || t('unknownLocation');
        const coords = loc.coordinates ? `${loc.coordinates.lat}, ${loc.coordinates.lng}` : NA();
        md += `| ${name} | ${coords} | ${loc.description || ''} |\n`;
      });
      if (locs.length > 10) md += `\n*${t('andMoreLocations', { count: locs.length - 10 })}*\n`;
      md += `\n`;
    });
  }

  // Tasks
  if (options.includeTodos && todos.length > 0) {
    const open = todos.filter(t => t.status === 'open').length;
    const inProg = todos.filter(t => t.status === 'in_progress').length;
    const done = todos.filter(t => t.status === 'done').length;
    md += `## ${t('investigationTasks')}\n\n`;
    md += `**${t('taskSummary')}:** ${t('taskOpen')}: ${open} | ${t('taskInProgress')}: ${inProg} | ${t('taskCompleted')}: ${done}\n\n`;
    [['open', 'taskOpen'], ['in_progress', 'taskInProgress'], ['done', 'taskCompleted']].forEach(([status, labelKey]) => {
      const tasks = todos.filter(x => x.status === status);
      if (!tasks.length) return;
      md += `### ${t(labelKey)} (${tasks.length})\n\n`;
      tasks.forEach((todo, i) => {
        md += `${i + 1}. **${todo.text}**  \n   *${t('taskCreated')}: ${formatDate(todo.created_at)}*\n\n`;
      });
    });
  }

  // Statistical analysis
  if (options.includeCharts) {
    md += `## ${t('statisticalAnalysis')}\n\n`;
    const byCategory = {};
    people.forEach(p => {
      const c = p.category || t('unknown');
      byCategory[c] = (byCategory[c] || 0) + 1;
    });
    md += `### ${t('peopleByCategory')}\n\n| ${t('colCategory')} | ${t('colCount')} | ${t('colPercentage')} |\n|----------|-------|------------|\n`;
    Object.entries(byCategory).forEach(([cat, count]) => {
      md += `| ${cat} | ${count} | ${fixed((count / people.length) * 100, 1)}% |\n`;
    });
    md += `\n`;

    if (todos.length > 0) {
      const open = todos.filter(t => t.status === 'open').length;
      const inProg = todos.filter(t => t.status === 'in_progress').length;
      const done = todos.filter(t => t.status === 'done').length;
      const rate = fixed((done / todos.length) * 100, 1);
      md += `### ${t('taskProgress')}\n\n**${t('overallCompletionRate')}:** ${rate}%\n\n`;
      md += `\`\`\`\n${t('taskDistribution')}:\n`;
      md += `├─ ${t('taskOpen')}: ${open} (${fixed((open / todos.length) * 100, 1)}%)\n`;
      md += `├─ ${t('taskInProgress')}: ${inProg} (${fixed((inProg / todos.length) * 100, 1)}%)\n`;
      md += `└─ ${t('taskCompleted')}: ${done} (${fixed((done / todos.length) * 100, 1)}%)\n\`\`\`\n\n`;
    }

    if (totalConnections > 0) {
      md += `### ${t('networkAnalysis')}\n\n`;
      md += `**${t('avgConnectionsPerPerson')}:** ${fixed(totalConnections / people.length, 2)}\n\n`;
      md += `**${t('mostConnectedIndividuals')}:**\n\n`;
      people
        .map(p => ({ name: getFullName(p), connections: p.connections?.length || 0 }))
        .sort((a, b) => b.connections - a.connections)
        .slice(0, 5)
        .forEach((p, i) => { md += `${i + 1}. **${p.name}** - ${t('connectionsCount', { count: p.connections })}\n`; });
      md += `\n`;
    }
  }

  md += `---\n\n## ${t('reportInformation')}\n\n`;
  md += `**${t('generatedByLabel')}:** ${t('generatedByValue')}  \n`;
  md += `**${t('generationDateLabel')}:** ${formatDateTime(new Date())}  \n`;
  md += `**${t('reportIdLabel')}:** RPT-${Date.now()}  \n`;
  md += `**${t('classificationLabel')}:** ${t('confidential')}\n\n`;
  md += `> ${t('confidentialityNotice')}\n\n---\n*${t('endOfReport')}*`;

  return md;
};

export const downloadMarkdown = (data, options) => {
  const md = generateMarkdown(data, options);
  const blob = new Blob([md], { type: 'text/markdown' });
  saveAs(blob, `investigation-report-${Date.now()}.md`);
};

// ── Word generator ──────────────────────────────────────────────────────────

// In an RTL report language every paragraph is marked bidirectional (Word's
// <w:bidi/>): right-aligned, right-to-left base direction, Latin names inside it
// still read left-to-right. Run-level rightToLeft is deliberately not set; Word
// applies it to Latin text too and can reverse the word order of English names.
export const isRtlReport = () => i18n.dir(i18n.resolvedLanguage || 'en') === 'rtl';

export const p = (text, heading, alignment) => new Paragraph({
  text,
  ...(heading && { heading }),
  ...(alignment && { alignment }),
  ...(isRtlReport() && { bidirectional: true })
});
const blank = () => p('');

// Record tables: small type so a normalized table fits a portrait page.
const cellText = (text, bold = false) => new Paragraph({
  children: [new TextRun({ text: String(text ?? ''), bold, size: 16 })],
  ...(isRtlReport() && { bidirectional: true }),
});
const wordTable = (header, rows) => new Table({
  width: { size: 100, type: WidthType.PERCENTAGE },
  ...(isRtlReport() && { visuallyRightToLeft: true }),
  rows: [
    new TableRow({ tableHeader: true, children: header.map((h) => new TableCell({ children: [cellText(h, true)] })) }),
    ...rows.map((r) => new TableRow({ children: r.map((c) => new TableCell({ children: [cellText(c)] })) })),
  ],
});

export const downloadWord = async (data, options) => {
  options = resolveOptions(options);
  const { people, businesses, locations, todos, selectedCase, selectedPerson, records } = data;
  const subjects = subjectsOf(people, options, selectedPerson);
  const totalConnections = subjects.reduce((sum, p) => sum + (p.connections?.length || 0), 0);
  const reportTitle = selectedCase ? selectedCase.case_name
    : selectedPerson ? getFullName(selectedPerson) : t('generalReport');

  const children = [];

  children.push(p(t('investigationReport'), HeadingLevel.TITLE, AlignmentType.CENTER));
  children.push(p(reportTitle, HeadingLevel.HEADING_1, AlignmentType.CENTER));
  children.push(p(`${t('generatedLabel')}: ${formatDateTime(new Date())}`, null, AlignmentType.CENTER));
  children.push(blank());

  children.push(p(t('summaryStatistics'), HeadingLevel.HEADING_2, AlignmentType.CENTER));
  children.push(p(`${t('totalPeople')}: ${people.length}`));
  children.push(p(`${t('totalBusinesses')}: ${businesses.length}`));
  children.push(p(`${t('totalLocations')}: ${locations.length}`));
  children.push(p(`${t('totalConnectionsLabel')}: ${totalConnections}`));
  children.push(p(`${t('statActiveTasks')}: ${todos.filter(x => x.status !== 'done').length}`));
  children.push(blank());

  if (options.includeSummary) {
    children.push(p(t('executiveSummaryHeading'), HeadingLevel.HEADING_1));
    if (selectedCase) {
      children.push(p(t('caseCoverage', { case: selectedCase.case_name })));
      children.push(p(`${t('statusLabel')}: ${selectedCase.status || t('statusActive')}`));
      children.push(p(t('caseInvolves', { people: people.length, connections: totalConnections })));
    } else {
      children.push(p(t('comprehensiveIncludes', { people: subjects.length, connections: totalConnections })));
    }
    children.push(blank());
  }

  if (options.includePeople && subjects.length > 0) {
    children.push(p(t('peopleProfilesHeading'), HeadingLevel.HEADING_1));
    subjects.forEach((person, i) => {
      children.push(p(`${i + 1}. ${getFullName(person)}`, HeadingLevel.HEADING_2));
      children.push(p(`${t('colCategory')}: ${person.category || NA()}`));
      children.push(p(`${t('colStatus')}: ${person.status || NA()}`));
      children.push(p(`${t('colCase')}: ${person.case_name || NA()}`));
      if (person.date_of_birth) children.push(p(`${t('dateOfBirthLabel')}: ${formatDay(person.date_of_birth)}`));
      if (person.deceased) children.push(p(`${t('deceasedLabel')}: ${formatDay(person.date_of_death) || t('deceasedDateUnknown')}`));
      if (person.aliases?.length > 0) children.push(p(`${t('knownAliasesLabel')}: ${person.aliases.join(', ')}`));
      children.push(p(`${t('colConnections')}: ${person.connections?.length || 0}`));
      if (person.notes) children.push(p(`${t('notesLabel')}: ${person.notes}`));
      children.push(blank());
    });
  }

  // The .docx export had no connections section at all, so `includeConnections`
  // was silently ignored here — and person-profile turns it on by default.
  if (options.includeConnections && totalConnections > 0) {
    children.push(p(t('connectionsAnalysisHeading'), HeadingLevel.HEADING_1));
    children.push(p(`${t('totalDocumentedConnections')}: ${totalConnections}`));
    children.push(blank());
    subjects.forEach(person => {
      person.connections?.forEach(conn => {
        const target = people.find(t => t.id === conn.person_id);
        if (!target) return;
        const note = conn.note ? ` — ${conn.note}` : '';
        children.push(p(`${getFullName(person)} → ${getFullName(target)} (${conn.type || t('unknown')})${note}`));
      });
    });
    children.push(blank());
  }

  if (options.includeOsintData) {
    const withOsint = subjects.filter(x => Array.isArray(x.osint_data) && x.osint_data.length > 0);
    if (withOsint.length > 0) {
      children.push(p(t('osintIntelligence'), HeadingLevel.HEADING_1));
      withOsint.forEach(person => {
        children.push(p(getFullName(person), HeadingLevel.HEADING_2));
        person.osint_data.forEach(item => {
          const note = item.note || item.notes;
          children.push(p(`${item.type || t('unknown')}: ${item.value || ''}${note ? ` — ${note}` : ''}`));
        });
        children.push(blank());
      });
    }
  }

  const accounts = options.includeAccounts ? accountsIn(data.accounts, people, subjects) : [];
  if (accounts.length > 0) {
    children.push(p(t('onlineAccounts'), HeadingLevel.HEADING_1));
    accounts.forEach((a) => {
      const [platform, name, ...rest] = accountCells(a);
      children.push(p(`${platform}: ${name}`, HeadingLevel.HEADING_3));
      rest.forEach((value, i) => { if (value) children.push(p(`${t(ACCOUNT_COLUMNS[i + 2])}: ${value}`)); });
    });
    children.push(blank());
  }

  const leaks = options.includeLeaks ? accountsIn(data.leaks, people, subjects) : [];
  if (leaks.length > 0) {
    children.push(p(t('leakedCredentials'), HeadingLevel.HEADING_1));
    leaks.forEach((c) => {
      const [login, ...rest] = leakCells(c, options.leakSecrets);
      children.push(p(login || c.service || `#${c.id}`, HeadingLevel.HEADING_3));
      rest.forEach((value, i) => { if (value) children.push(p(`${t(LEAK_COLUMNS[i + 1])}: ${value}`)); });
    });
    children.push(blank());
  }

  if (options.includeRecords) {
    const sections = sectionsFor(subjects, records);
    if (sections.length > 0) {
      children.push(p(t('savedRecords'), HeadingLevel.HEADING_1));
      sections.forEach(({ person, groups }) => {
        children.push(p(getFullName(person), HeadingLevel.HEADING_2));
        groups.forEach((g) => {
          children.push(p(recordTitle(g), HeadingLevel.HEADING_3));
          if (g.layout === 'table') {
            children.push(wordTable([...g.columns, t('colFound')],
              g.rows.map(({ values, record }) => [...g.columns.map((c) => values[c] || ''), recordFound(record)])));
          } else {
            g.rows.forEach(({ values, record }, i) => {
              const found = recordFound(record);
              children.push(p(`${t('recordN', { n: i + 1 })}${found ? ` · ${found}` : ''}`, HeadingLevel.HEADING_4));
              children.push(wordTable([t('colField'), t('colValue')], g.columns.filter((c) => values[c]).map((c) => [c, values[c]])));
            });
          }
          children.push(blank());
        });
      });
    }
  }

  if (options.includeBusinesses !== false && businesses.length > 0) {
    children.push(p(t('businessProfilesHeading'), HeadingLevel.HEADING_1));
    businesses.forEach((b, i) => {
      children.push(p(`${i + 1}. ${b.name || t('unknownBusiness')}`, HeadingLevel.HEADING_2));
      if (b.industry) children.push(p(`${t('colIndustry')}: ${b.industry}`));
      if (b.address) children.push(p(`${t('colAddress')}: ${b.address}`));
      if (b.website) children.push(p(`${t('colWebsite')}: ${b.website}`));
      if (b.description) children.push(p(b.description));
      children.push(blank());
    });
  }

  if (options.includeLocations && locations.length > 0) {
    children.push(p(t('locationAnalysisHeading'), HeadingLevel.HEADING_1));
    children.push(p(`${t('totalLocationsTracked')}: ${locations.length}`));
    const byType = {};
    locations.forEach(loc => {
      const key = loc.type || t('unknown');
      (byType[key] = byType[key] || []).push(loc);
    });
    Object.entries(byType).forEach(([type, locs]) => {
      children.push(p(`${type} (${locs.length})`, HeadingLevel.HEADING_2));
      locs.slice(0, 10).forEach(loc => {
        const name = loc.address || loc.name || t('unknown');
        const coords = loc.coordinates ? `${loc.coordinates.lat}, ${loc.coordinates.lng}` : NA();
        children.push(p(`${name} — ${coords}`));
      });
      if (locs.length > 10) children.push(p(t('andMore', { count: locs.length - 10 })));
      children.push(blank());
    });
  }

  if (options.includeTodos && todos.length > 0) {
    const open = todos.filter(t => t.status === 'open').length;
    const inProg = todos.filter(t => t.status === 'in_progress').length;
    const done = todos.filter(t => t.status === 'done').length;
    children.push(p(t('investigationTasksHeading'), HeadingLevel.HEADING_1));
    children.push(p(`${t('taskOpen')}: ${open} | ${t('taskInProgress')}: ${inProg} | ${t('taskCompleted')}: ${done}`));
    todos.forEach((todo, i) => {
      children.push(p(`${i + 1}. ${todo.text}`));
      children.push(p(`   ${t('colStatus')}: ${(todo.status || t('unknown')).replace('_', ' ')} | ${t('taskCreated')}: ${formatDate(todo.created_at)}`));
    });
    children.push(blank());
  }

  if (options.includeCharts) {
    children.push(p(t('statisticalAnalysisHeading'), HeadingLevel.HEADING_1));
    const byCategory = {};
    people.forEach(x => { const c = x.category || t('unknown'); byCategory[c] = (byCategory[c] || 0) + 1; });
    children.push(p(`${t('peopleByCategory')}:`, HeadingLevel.HEADING_2));
    Object.entries(byCategory).forEach(([cat, count]) => {
      children.push(p(`   ${cat}: ${count} (${fixed((count / people.length) * 100, 1)}%)`));
    });
    children.push(blank());

    if (todos.length > 0) {
      const done = todos.filter(t => t.status === 'done').length;
      children.push(p(`${t('taskProgress')}:`, HeadingLevel.HEADING_2));
      children.push(p(`${t('overallCompletionRate')}: ${fixed((done / todos.length) * 100, 1)}%`));
      children.push(blank());
    }

    if (totalConnections > 0) {
      children.push(p(`${t('networkAnalysis')}:`, HeadingLevel.HEADING_2));
      children.push(p(`${t('avgConnectionsPerPerson')}: ${fixed(totalConnections / people.length, 2)}`));
      people
        .map(p => ({ name: getFullName(p), connections: p.connections?.length || 0 }))
        .sort((a, b) => b.connections - a.connections)
        .slice(0, 5)
        .forEach((person, i) => {
          children.push(p(`   ${i + 1}. ${person.name}: ${t('connectionsCount', { count: person.connections })}`));
        });
      children.push(blank());
    }
  }

  children.push(p(t('reportInformationHeading'), HeadingLevel.HEADING_1));
  children.push(p(`${t('generatedByLabel')}: ${t('generatedByValue')}`));
  children.push(p(`${t('generationDateLabel')}: ${formatDateTime(new Date())}`));
  children.push(p(`${t('reportIdLabel')}: RPT-${Date.now()}`));
  children.push(p(`${t('classificationLabel')}: ${t('confidential')}`));
  children.push(p(t('confidentialityNotice')));
  children.push(p(t('endOfReport'), null, AlignmentType.CENTER));

  const doc = new Document({ sections: [{ children }] });
  const blob = await Packer.toBlob(doc);
  saveAs(blob, `investigation-report-${Date.now()}.docx`);
};

// ── Entity Ledger report (issue #43) ────────────────────────────────────────

const money = (v, currency) => {
  if (v === null || v === undefined) return '—';
  const n = Number(v);
  if (isNaN(n)) return '—';
  const f = formatNumber(n, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return currency ? `${f} ${currency}` : f;
};
const pretty = (t) => (t || '').replace(/_/g, ' ').replace(/\b\w/g, c => c.toUpperCase());

export const generateLedgerMarkdown = (ledger) => {
  const { entity, entries, summary } = ledger;
  let md = '';
  md += `# ${t('ledgerTitle')}\n\n`;
  md += `## ${entity.label || t('ledgerEntity')} (${entity.type})\n\n`;
  md += `**${t('generatedLabel')}:** ${formatDateTime(new Date())}  \n`;
  md += `**${t('classificationLabel')}:** ${t('confidential')}\n\n---\n\n`;

  md += `## ${t('ledgerSummary')}\n\n`;
  md += `| ${t('colMetric')} | ${t('colValue')} |\n|--------|-------|\n`;
  md += `| ${t('valueIn')} | ${summary.value_in != null ? money(summary.value_in) : t('mixedCurrencies')} |\n`;
  md += `| ${t('valueOut')} | ${summary.value_out != null ? money(summary.value_out) : t('mixedCurrencies')} |\n`;
  md += `| ${t('net')} | ${summary.net != null ? money(summary.net) : t('seePerCurrency')} |\n`;
  md += `| ${t('distinctCounterparties')} | ${summary.distinct_counterparties} |\n\n`;

  if (summary.by_currency && summary.by_currency.length) {
    md += `### ${t('perCurrency')}\n\n| ${t('colCurrency')} | ${t('colIn')} | ${t('colOut')} | ${t('colNet')} |\n|----------|----|----|-----|\n`;
    summary.by_currency.forEach(c => {
      md += `| ${c.currency || t('unspecified')} | ${money(c.value_in)} | ${money(c.value_out)} | ${money(c.net)} |\n`;
    });
    md += `\n`;
  }

  if (summary.count_by_type && Object.keys(summary.count_by_type).length) {
    md += `### ${t('countByType')}\n\n`;
    Object.entries(summary.count_by_type).forEach(([type, c]) => { md += `- **${pretty(type)}:** ${c}\n`; });
    md += `\n`;
  }

  if (summary.assets_currently_held && summary.assets_currently_held.length) {
    md += `### ${t('currentlyHeldAssets')}\n\n`;
    summary.assets_currently_held.forEach(a => { md += `- ${a.name}${a.since ? ` (${t('heldSince', { date: formatDate(a.since) })})` : ''}\n`; });
    md += `\n`;
  }

  md += `## ${t('ledgerEntries')}\n\n`;
  md += `| ${t('colDate')} | ${t('colType')} | ${t('colRole')} | ${t('colCounterparty')} | ${t('colSubject')} | ${t('colDirection')} | ${t('colValue')} |\n`;
  md += `|------|------|------|--------------|---------|-----------|-------|\n`;
  entries.forEach(e => {
    md += `| ${formatDate(e.occurred_on)} | ${pretty(e.transaction_type)} | ${pretty(e.role)} | ${e.counterparty?.label || '—'} | ${e.subject?.label || '—'} | ${e.value_direction} | ${e.value != null ? money(e.value, e.currency) : '—'} |\n`;
  });
  md += `\n---\n*${t('endOfLedgerReport')}*`;
  return md;
};

export const downloadLedgerMarkdown = (ledger) => {
  const md = generateLedgerMarkdown(ledger);
  const blob = new Blob([md], { type: 'text/markdown' });
  saveAs(blob, `entity-ledger-${ledger.entity?.type || 'entity'}-${ledger.entity?.id || ''}-${Date.now()}.md`);
};

export const downloadLedgerWord = async (ledger) => {
  const { entity, entries, summary } = ledger;
  const children = [];
  children.push(p(t('ledgerTitle'), HeadingLevel.TITLE, AlignmentType.CENTER));
  children.push(p(`${entity.label || t('ledgerEntity')} (${entity.type})`, HeadingLevel.HEADING_1, AlignmentType.CENTER));
  children.push(p(`${t('generatedLabel')}: ${formatDateTime(new Date())}`, null, AlignmentType.CENTER));
  children.push(blank());

  children.push(p(t('ledgerSummaryHeading'), HeadingLevel.HEADING_1));
  children.push(p(`${t('valueIn')}: ${summary.value_in != null ? money(summary.value_in) : t('mixedCurrencies')}`));
  children.push(p(`${t('valueOut')}: ${summary.value_out != null ? money(summary.value_out) : t('mixedCurrencies')}`));
  children.push(p(`${t('net')}: ${summary.net != null ? money(summary.net) : t('seePerCurrency')}`));
  children.push(p(`${t('distinctCounterparties')}: ${summary.distinct_counterparties}`));
  children.push(blank());

  if (summary.assets_currently_held && summary.assets_currently_held.length) {
    children.push(p(t('currentlyHeldAssets'), HeadingLevel.HEADING_2));
    summary.assets_currently_held.forEach(a => children.push(p(`${a.name}${a.since ? ` (${t('heldSince', { date: formatDate(a.since) })})` : ''}`)));
    children.push(blank());
  }

  children.push(p(t('ledgerEntriesHeading'), HeadingLevel.HEADING_1));
  entries.forEach(e => {
    children.push(p(`${formatDate(e.occurred_on)} — ${pretty(e.transaction_type)} (${pretty(e.role)})`, HeadingLevel.HEADING_2));
    children.push(p(`${t('counterpartyLabel')}: ${e.counterparty?.label || '—'} | ${t('subjectLabel')}: ${e.subject?.label || '—'}`));
    children.push(p(`${t('directionLabel')}: ${e.value_direction} | ${t('colValue')}: ${e.value != null ? money(e.value, e.currency) : '—'}`));
    children.push(blank());
  });

  children.push(p(`${t('classificationLabel')}: ${t('confidential')}`, null, AlignmentType.CENTER));
  const doc = new Document({ sections: [{ children }] });
  const blob = await Packer.toBlob(doc);
  saveAs(blob, `entity-ledger-${entity?.type || 'entity'}-${entity?.id || ''}-${Date.now()}.docx`);
};
