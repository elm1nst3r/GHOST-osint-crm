// Dates that must not move with the server's time zone.

// Times without a zone ("2026-06-15T23:00", from a datetime-local field) are
// what the clock showed at the place itself, so they are stored as if UTC and
// shown back unchanged. new Date() alone would read them in the server's zone.
const LOCAL_TIME = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d+)?)?$/;
const wallClock = (value) => {
  if (!value) return null;
  return new Date(LOCAL_TIME.test(value) ? `${value}Z` : value);
};

// SQL for "up to and including `value`": a plain day counts until its end,
// a timestamp until that moment.
const untilSql = (column, value, param) => (/^\d{4}-\d{2}-\d{2}$/.test(value)
  ? `${column} < ($${param}::date + 1)`
  : `${column} <= $${param}`);

module.exports = { wallClock, untilSql };
