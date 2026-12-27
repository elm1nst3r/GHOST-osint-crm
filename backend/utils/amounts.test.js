const { toUnits, fromUnits } = require('./amounts');
const { TransactionCreateSchema, AssetCreateSchema } = require('../middleware/schemas');

const sum = (...list) => fromUnits(list.reduce((s, a) => s + toUnits(a), 0n));

test('sums are exact', () => {
  expect(sum('0.1', '0.2')).toBe(0.3);
  expect(sum('40', '-39.6')).toBe(0.4);
  expect(sum('1e-7', 0.0000002)).toBe(0.0000003);
  expect(sum('4000.00', '0.000000000000000001', '-4000')).toBe(1e-18);
  expect(sum('5.', '.5')).toBe(5.5);
});

describe('amounts in a request', () => {
  const parse = (value) => TransactionCreateSchema.safeParse({ project_id: 1, transaction_type: 'transfer', value });

  test('keep every decimal', () => {
    for (const v of ['0.111', '0.00000001', '1.123456789012345678', '1000000000000000', '1e-7', 0.004, 0, 25]) {
      expect(parse(v)).toMatchObject({ success: true, data: { value: v } });
    }
    expect(AssetCreateSchema.safeParse({ project_id: 1, name: 'Coin', estimated_value: '0.0005' }).data.estimated_value).toBe('0.0005');
  });

  test('empty means none', () => {
    expect(parse('').data.value).toBeNull();
    expect(parse(null).data.value).toBeNull();
    expect(parse(undefined).data.value).toBeUndefined();
  });

  test('what isn\'t a plain amount is refused, not cut short', () => {
    for (const v of ['1,5', '1,000', '12 BTC', '-1', -1, 'NaN', 'Infinity', '.', `0.${'1'.repeat(31)}`, '1e40', 1e31]) {
      expect(parse(v).success).toBe(false);
    }
  });
});
