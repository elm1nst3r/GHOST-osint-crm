// Which networks an address can belong to, going by its shape alone (no
// checksum, no lookup). Several when networks share one format: an 0x…
// address is the same on every Ethereum-compatible chain.
const B58 = '[1-9A-HJ-NP-Za-km-z]';
const BECH32 = '[02-9ac-hj-np-z]';
const shape = (pattern, flags) => new RegExp(`^(?:${pattern})$`, flags);

const SHAPES = [
  [['ethereum', 'bnb', 'polygon'], shape('0x[0-9a-f]{40}', 'i')],
  [['bitcoin'], shape(`[13]${B58}{25,33}`)],
  [['bitcoin'], shape(`bc1${BECH32}{11,71}`, 'i')],
  [['litecoin'], shape(`[LM]${B58}{25,33}`)],
  [['litecoin'], shape(`ltc1${BECH32}{11,71}`, 'i')],
  [['bitcoin_cash'], shape(`bitcoincash:[qp]${BECH32}{41}`, 'i')],
  [['dogecoin'], shape(`D${B58}{33}`)],
  [['tron'], shape(`T${B58}{33}`)],
  [['xrp'], shape(`r${B58}{24,34}`)],
  [['monero'], shape(`[48]${B58}{94}|4${B58}{105}`)],
  [['zcash'], shape(`t[13]${B58}{33}|zs1${BECH32}{75}|u1${BECH32}{100,}`)],
  [['ton'], shape('[EU]Q[A-Za-z0-9_-]{46}')],
  [['nano'], shape('(?:nano|xrb)_[13][13-9a-km-uw-z]{59}', 'i')],
  // 32 bytes in base58: nearly always 43 or 44 characters. Shorter ones
  // exist, but would clash with the formats above.
  [['solana'], shape(`${B58}{43,44}`)],
];

export function networksForAddress(address) {
  const value = String(address || '').trim();
  return SHAPES.find(([, re]) => re.test(value))?.[0] || [];
}
