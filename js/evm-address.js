/* 0x address validation — EIP-55 checksum, and the rules the chain does NOT enforce.

   Probed on Tezos X Previewnet (docs/TEZOSX_SPIKES.md, "What the gateway accepts"): the
   gateway rejects wrong lengths and non-hex characters, but it accepts a wrong EIP-55
   checksum, an address with no 0x prefix, and the zero address. SprinklerTz adds no check
   of its own. So everything here is the only line of defense against a mistyped address
   that is still 40 hex characters long and would be paid for real.

   Rules:
   - must be "0x" + 40 hex digits (a capital "0X" is not accepted)
   - all lowercase or all uppercase hex carries no checksum, so it is accepted as typed but
     flagged `checksummed: false` — the user is told it could not be verified
   - mixed case must match the EIP-55 checksum exactly, or it is rejected: a wrong case is
     the signal of a typo
   - the zero address is rejected: it is what an unset address looks like, and funds sent
     there are gone */
import { keccak256Hex } from './keccak.js';

const HEX40 = /^0x[0-9a-fA-F]{40}$/;
export const ZERO_ADDRESS = '0x' + '0'.repeat(40);

/* EIP-55: hash the lowercase hex (without 0x) as ASCII; digit i is upper-cased when hash
   nibble i >= 8 */
export function toChecksumAddress(addr) {
  if (!HEX40.test(addr)) throw new Error('not a 0x address');
  const lower = addr.slice(2).toLowerCase();
  const hash = keccak256Hex(lower);
  let out = '0x';
  for (let i = 0; i < 40; i++) out += parseInt(hash[i], 16) >= 8 ? lower[i].toUpperCase() : lower[i];
  return out;
}

/* returns { ok: true, address, checksummed } or { ok: false, reason }.
   `address` is always the EIP-55 form, which is what the rest of the app stores and shows. */
export function checkEvmAddress(input) {
  if (typeof input !== 'string') return { ok: false, reason: 'not an address' };
  const s = input.trim();
  if (!s.startsWith('0x') && !s.startsWith('0X') && /^[0-9a-fA-F]{40}$/.test(s)) return { ok: false, reason: 'missing 0x prefix' };
  if (!HEX40.test(s)) return { ok: false, reason: 'not a 0x address (needs 0x and 40 hex digits)' };
  const body = s.slice(2);
  if (/^0+$/.test(body)) return { ok: false, reason: 'the zero address cannot receive funds' };
  const mixed = body !== body.toLowerCase() && body !== body.toUpperCase();
  const address = toChecksumAddress(s);
  if (mixed && address !== s) return { ok: false, reason: 'checksum does not match — check the address for a typo' };
  return { ok: true, address, checksummed: mixed };
}

export const isEvmAddress = s => checkEvmAddress(s).ok;
