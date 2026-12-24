const { execFileSync } = require('child_process');
const path = require('path');
const { untilSql } = require('./dates');

// The time zone is fixed when Node starts, so each zone gets its own process.
const inZone = (TZ, code) => JSON.parse(execFileSync(process.execPath, ['-e', `console.log(JSON.stringify(${code}))`], {
  cwd: path.join(__dirname, '..'), env: { ...process.env, TZ },
}));

describe.each(['UTC', 'Europe/Berlin', 'America/Los_Angeles'])('server in %s', (zone) => {
  test('a DATE column is sent as the plain day', () => {
    expect(inZone(zone, "(require('./config/database'), require('pg').types.getTypeParser(1082)('2026-06-15'))")).toBe('2026-06-15');
  });
  test('a time without a zone is kept as typed; one with a zone is respected', () => {
    expect(inZone(zone, "['2026-06-15T23:00', '2026-06-15T23:00:00+02:00', '2026-06-15', '', null].map(require('./utils/dates').wallClock)"))
      .toEqual(['2026-06-15T23:00:00.000Z', '2026-06-15T21:00:00.000Z', '2026-06-15T00:00:00.000Z', null, null]);
  });
});

test('an end date includes the whole day, an end time stops there', () => {
  expect(untilSql('created_at', '2026-11-21', 2)).toBe('created_at < ($2::date + 1)');
  expect(untilSql('created_at', '2026-11-21T10:00:00Z', 2)).toBe('created_at <= $2');
});
