// Wallet addresses for the test data. Each has the right format and checksum,
// so a wallet or an explorer accepts it, but it is computed from a text
// instead of a public key: nobody has a key to it. Never send anything there.
import crypto from 'node:crypto';

const sha256 = (data) => crypto.createHash('sha256').update(data).digest();
const hash = (name) => sha256(`GHOST test data: ${name}`);
const payload = (name) => hash(name).subarray(0, 20);

const B58 = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';
function base58check(version, bytes) {
  const body = Buffer.concat([Buffer.from([version]), bytes]);
  const all = Buffer.concat([body, sha256(sha256(body)).subarray(0, 4)]);
  let out = '';
  for (let n = BigInt(`0x${all.toString('hex')}`); n > 0n; n /= 58n) out = B58[Number(n % 58n)] + out;
  for (const b of all) { if (b) break; out = `1${out}`; }
  return out;
}

// Bech32 (BIP 173), witness version 0.
const B32 = 'qpzry9x8gf2tvdw0s3jn54khce6mua7l';
function segwit(prefix, bytes) {
  const bits = [...bytes].map((b) => b.toString(2).padStart(8, '0')).join('');
  const data = [0, ...bits.match(/.{5}/g).map((b) => parseInt(b, 2))];
  const codes = [...prefix].map((c) => c.charCodeAt(0));
  let check = 1;
  for (const v of [...codes.map((c) => c >> 5), 0, ...codes.map((c) => c & 31), ...data, 0, 0, 0, 0, 0, 0]) {
    const top = check >>> 25;
    check = ((check & 0x1ffffff) << 5) ^ v;
    [0x3b6a57b2, 0x26508e6d, 0x1ea119fa, 0x3d4233dd, 0x2a1462b3].forEach((g, i) => { if ((top >> i) & 1) check ^= g; });
  }
  check ^= 1;
  return `${prefix}1${[...data, ...[25, 20, 15, 10, 5, 0].map((s) => (check >>> s) & 31)].map((v) => B32[v]).join('')}`;
}

const NETWORKS = {
  bitcoin: [(p) => segwit('bc', p), 'https://mempool.space/address/'],
  ethereum: [(p) => `0x${p.toString('hex')}`, 'https://etherscan.io/address/'],
  tron: [(p) => base58check(0x41, p), 'https://tronscan.org/#/address/'],
  litecoin: [(p) => base58check(0x30, p), 'https://blockchair.com/litecoin/address/'],
  dogecoin: [(p) => base58check(0x1e, p), 'https://blockchair.com/dogecoin/address/'],
};

// The network, address and explorer link of a made-up wallet.
export function walletFor(network, name, address = NETWORKS[network][0](payload(name))) {
  return { address, network, external_reference_url: NETWORKS[network][1] + address };
}
export const legacyBitcoin = (name) => base58check(0x00, payload(name));

// A transaction id of the right shape. It isn't on any blockchain.
export const txHash = (network, name) => `${network === 'ethereum' ? '0x' : ''}${hash(`tx ${name}`).toString('hex')}`;
