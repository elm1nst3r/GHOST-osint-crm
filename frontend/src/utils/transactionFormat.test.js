import { describe, expect, test } from 'vitest';
import { formatMoney } from './transactionFormat';

describe('formatMoney', () => {
  test('two decimals, or as many as the amount has', () => {
    expect(formatMoney('1250.00', 'EUR')).toBe('1,250.00 EUR');
    expect(formatMoney(5)).toBe('5.00');
    expect(formatMoney('0.111', 'BTC')).toBe('0.111 BTC');
    expect(formatMoney('0.00000001', 'BTC')).toBe('0.00000001 BTC');
    expect(formatMoney('1.123456789012345678', 'ETH')).toBe('1.123456789012345678 ETH');
  });

  test('no amount', () => {
    for (const v of [null, undefined, '', 'abc']) expect(formatMoney(v, 'EUR')).toBe('—');
  });
});
