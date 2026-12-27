import { describe, expect, test } from 'vitest';
import testData from '../../../test-data/middle-earth.json';
import en from '../locales/en/translation.json';
import { CRYPTO_WALLET_NETWORKS } from './constants';
import { networksForAddress } from './walletNetwork';

const of = (address) => networksForAddress(address).join(',');

describe('the network an address is on', () => {
  test('one network per shape', () => {
    expect(of('1A1zP1eP5QGefi2DMPTfTL5SLmv7DivfNa')).toBe('bitcoin');
    expect(of('bc1qw508d6qejxtdg4y5r3zarvary0c5xw7kv8f3t4')).toBe('bitcoin');
    expect(of(`L${'a'.repeat(33)}`)).toBe('litecoin');
    expect(of(`ltc1q${'w'.repeat(38)}`)).toBe('litecoin');
    expect(of(`bitcoincash:q${'p'.repeat(41)}`)).toBe('bitcoin_cash');
    expect(of(`D${'a'.repeat(33)}`)).toBe('dogecoin');
    expect(of(`T${'a'.repeat(33)}`)).toBe('tron');
    expect(of('rHb9CJAWyB4rj91VRWn96DkukG4bwdtyTh')).toBe('xrp');
    expect(of(`4${'A'.repeat(94)}`)).toBe('monero');
    expect(of(`8${'A'.repeat(94)}`)).toBe('monero');
    expect(of(`t1${'a'.repeat(33)}`)).toBe('zcash');
    expect(of(`EQ${'a-_9'.repeat(11)}aa`)).toBe('ton');
    expect(of(`nano_3${'t'.repeat(59)}`)).toBe('nano');
    expect(of(`xrb_1${'t'.repeat(59)}`)).toBe('nano');
    expect(of('A'.repeat(44))).toBe('solana');
  });

  test('0x addresses are the same on every Ethereum-compatible chain', () => {
    expect(of(`0x${'aB'.repeat(20)}`)).toBe('ethereum,bnb,polygon');
  });

  test('anything else says nothing, spaces around it don\'t matter', () => {
    for (const a of ['', null, 'hello', '0x123', `nano_2${'t'.repeat(59)}`, `nano_3${'l'.repeat(59)}`, `D${'0'.repeat(33)}`]) expect(of(a)).toBe('');
    expect(of(' 1A1zP1eP5QGefi2DMPTfTL5SLmv7DivfNa ')).toBe('bitcoin');
  });

  test('every shipped network has a label, and Other comes last', () => {
    for (const { value, label } of CRYPTO_WALLET_NETWORKS) expect(en.dataModel.optionLabels.crypto_wallet_network[value]).toBe(label);
    expect(CRYPTO_WALLET_NETWORKS.at(-1).value).toBe('other');
  });
});

test('the wallets in the test data are on the network they say', () => {
  const { data } = testData;
  expect(data.cryptoWallets.length).toBeGreaterThan(0);
  for (const w of data.cryptoWallets) expect(networksForAddress(w.address)).toContain(w.network);
});
