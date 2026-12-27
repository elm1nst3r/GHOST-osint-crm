// Exact sums of amounts. Postgres sends NUMERIC as text ("0.1"), and adding
// those as floating point gives 0.30000000000000004 for 0.1 + 0.2.
const SCALE = 30; // the most decimals an amount can have (schemas.js)

function toUnits(amount) {
  const [, sign, whole, fraction = '', exponent = '0'] = /^(-?)(\d*)\.?(\d*)(?:e([+-]?\d+))?$/i.exec(String(amount).trim()) || [];
  if (whole === undefined || !(whole + fraction)) return 0n;
  const shift = SCALE - fraction.length + Number(exponent);
  const digits = BigInt(whole + fraction);
  const units = shift >= 0 ? digits * 10n ** BigInt(shift) : digits / 10n ** BigInt(-shift);
  return sign ? -units : units;
}

function fromUnits(units) {
  const digits = String(units < 0n ? -units : units).padStart(SCALE + 1, '0');
  return Number(`${units < 0n ? '-' : ''}${digits.slice(0, -SCALE)}.${digits.slice(-SCALE)}`);
}

module.exports = { toUnits, fromUnits };
