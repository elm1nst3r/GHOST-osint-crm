// Which deceased / date_of_death to store (discussion #140). The two can't
// contradict each other: a date of death means deceased, and "not deceased"
// clears the date. Fields the client didn't send (undefined) keep what is
// stored: several screens save a person without them.
function deathFields({ deceased, dateOfDeath }, stored = {}) {
  if (deceased === false) return { deceased: false, date_of_death: null };
  const date = dateOfDeath === undefined ? (stored.date_of_death ?? null) : (dateOfDeath || null);
  return { deceased: deceased === true || !!date || !!stored.deceased, date_of_death: date };
}

module.exports = { deathFields };
