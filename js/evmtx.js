/* The SprinklerTz call as an EVM transaction, for an EVM wallet paying a garden on Tezos X.

   Shape proven on Previewnet by docs/spike-scripts/evm-spike.mjs (cases A to D):
     to:    the NAC gateway precompile (net.evmGateway)
     value: the pot in wei (mutez x 10^12)
     data:  callMichelson(string contract, string entrypoint, bytes parameter)
            parameter = PACK of the %split argument with its type, minus the leading 0x05 tag

   Parameter type:  list (pair (or (address %tz) (string %evm)) mutez)
   Packed with the type, a tz address becomes its 22-byte binary form and a 0x stays a string.

   No DOM, no network, no wallet. Built from the frozen plan (js/plan.js) and checked back
   against it by assertEvmTxMatchesPlan right before signing, as js/micheline.js does for the
   Tezos wallet route. Tested against @taquito/michel-codec and ethers in test/evmtx.test.mjs. */

import { keccak256 } from './keccak.js';
import { base58Decode } from './base58check.js';

export const MAX_EVM_ROUTE_RECIPIENTS = 80;   // 85 brand-new tz recipients broke gas estimation (README)
export const WEI_PER_MUTEZ = 10n ** 12n;
export const CALL_SIGNATURE = 'callMichelson(string,string,bytes)';
export const ENTRYPOINT = 'split';

const hex = bytes => Array.from(bytes, b => b.toString(16).padStart(2, '0')).join('');
const fromHex = h => {
  const s = h.startsWith('0x') ? h.slice(2) : h;
  if (s.length % 2 || /[^0-9a-f]/i.test(s)) throw new Error('not hex');
  return Uint8Array.from(s.match(/../g) || [], b => parseInt(b, 16));
};
const concat = parts => { const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0)); let o = 0; for (const p of parts) { out.set(p, o); o += p.length; } return out; };
const u32 = n => Uint8Array.of(n >>> 24 & 255, n >>> 16 & 255, n >>> 8 & 255, n & 255);
const utf8 = s => new TextEncoder().encode(s);

export const SELECTOR = hex(keccak256(utf8(CALL_SIGNATURE)).slice(0, 4));

/* ---- Tezos addresses to their 22-byte binary form ---- */
const PREFIX = {   // base58 version bytes -> binary tag
  tz1: { v: [6, 161, 159], tag: [0, 0] },
  tz2: { v: [6, 161, 161], tag: [0, 1] },
  tz3: { v: [6, 161, 164], tag: [0, 2] },
  KT1: { v: [2, 90, 121], tag: [1] },
};

/* Throws on a bad prefix, length or checksum: a wrong byte here would pay someone else. */
export async function tezosAddressBytes(addr) {
  const p = PREFIX[String(addr).slice(0, 3)];
  const d = p && /^[1-9A-HJ-NP-Za-km-z]{36}$/.test(addr) ? base58Decode(addr) : null;
  if (!d || d.length !== 27 || p.v.some((b, i) => d[i] !== b)) throw new Error('not a tz1/tz2/tz3/KT1 address: ' + addr);
  const sum = new Uint8Array(await crypto.subtle.digest('SHA-256', await crypto.subtle.digest('SHA-256', d.slice(0, 23))));
  for (let i = 0; i < 4; i++) if (sum[i] !== d[23 + i]) throw new Error('bad checksum: ' + addr);
  const hash = d.slice(3, 23);
  return p.tag.length === 1 ? concat([Uint8Array.of(1), hash, Uint8Array.of(0)]) : concat([Uint8Array.from(p.tag), hash]);
}

/* ---- binary Micheline, only the pieces this parameter uses ---- */
function zarith(n) {   // a non-negative int
  if (n < 0n) throw new Error('negative amount');
  const out = [];
  let b = Number(n & 0x3fn); n >>= 6n;
  out.push(n > 0n ? b | 0x80 : b);
  while (n > 0n) { b = Number(n & 0x7fn); n >>= 7n; out.push(n > 0n ? b | 0x80 : b); }
  return Uint8Array.from(out);
}
const mInt = n => concat([Uint8Array.of(0x00), zarith(n)]);
const mString = s => { const b = utf8(s); return concat([Uint8Array.of(0x01), u32(b.length), b]); };
const mBytes = b => concat([Uint8Array.of(0x0a), u32(b.length), b]);
const mSeq = items => { const body = concat(items); return concat([Uint8Array.of(0x02), u32(body.length), body]); };
const PAIR = Uint8Array.of(0x07, 0x07), LEFT = Uint8Array.of(0x05, 0x05), RIGHT = Uint8Array.of(0x05, 0x08);

/* the %split argument, packed with its type, without the 0x05 tag. Hex, no 0x. */
export async function packSplitParameter(plan) {
  const items = [];
  for (const r of plan.recipients) {
    if (r.kind !== 'tz' && r.kind !== 'evm') throw new Error('unknown recipient kind');
    const target = r.kind === 'evm' ? concat([RIGHT, mString(r.addr)]) : concat([LEFT, mBytes(await tezosAddressBytes(r.addr))]);
    items.push(concat([PAIR, target, mInt(BigInt(r.mutez))]));
  }
  return hex(mSeq(items));
}

/* the packed argument read back: [{ kind, addrHex? (tz, 22-byte binary), addr? (0x), mutez }] */
export function unpackSplitParameter(h) {
  const b = fromHex(h); let o = 0;
  const need = n => { if (o + n > b.length) throw new Error('truncated'); };
  const byte = () => { need(1); return b[o++]; };
  const expect = (...xs) => xs.forEach(x => { if (byte() !== x) throw new Error('unexpected byte at ' + (o - 1)); });
  const len = () => { need(4); const n = (b[o] << 24 >>> 0) + (b[o + 1] << 16) + (b[o + 2] << 8) + b[o + 3]; o += 4; return n; };
  const zar = () => {
    let x = byte(); if (x & 0x40) throw new Error('negative amount');
    let n = BigInt(x & 0x3f), shift = 6n;
    while (x & 0x80) { x = byte(); n |= BigInt(x & 0x7f) << shift; shift += 7n; }
    return n;
  };
  expect(0x02); const end = len() + o; if (end !== b.length) throw new Error('length mismatch');
  const out = [];
  while (o < end) {
    expect(0x07, 0x07, 0x05);
    const side = byte(); let item;
    if (side === 0x05) { expect(0x0a); const n = len(); if (n !== 22) throw new Error('bad address length'); need(n); item = { kind: 'tz', addrHex: hex(b.slice(o, o + n)) }; o += n; }
    else if (side === 0x08) { expect(0x01); const n = len(); need(n); item = { kind: 'evm', addr: new TextDecoder('utf-8', { fatal: true }).decode(b.slice(o, o + n)) }; o += n; }
    else throw new Error('not Left or Right');
    expect(0x00); item.mutez = zar();
    out.push(item);
  }
  return out;
}

/* ---- Solidity ABI for callMichelson(string,string,bytes) ---- */
const word = n => { const w = new Uint8Array(32); let x = BigInt(n); for (let i = 31; i >= 0 && x > 0n; i--) { w[i] = Number(x & 0xffn); x >>= 8n; } return w; };
const padded = bytes => concat([bytes, new Uint8Array((32 - bytes.length % 32) % 32)]);
const dyn = bytes => concat([word(bytes.length), padded(bytes)]);

export function encodeCall(contract, entrypoint, paramHex) {
  const parts = [dyn(utf8(contract)), dyn(utf8(entrypoint)), dyn(fromHex(paramHex))];
  const offsets = [96, 96 + parts[0].length, 96 + parts[0].length + parts[1].length];
  return '0x' + SELECTOR + hex(concat([...offsets.map(word), ...parts]));
}

export function decodeCall(data) {
  const b = fromHex(data);
  if (hex(b.slice(0, 4)) !== SELECTOR) throw new Error('not callMichelson');
  const a = b.slice(4);
  const num = at => { if (at + 32 > a.length) throw new Error('truncated'); let n = 0n; for (let i = 0; i < 32; i++) n = n << 8n | BigInt(a[at + i]); if (n > BigInt(a.length)) throw new Error('out of range'); return Number(n); };
  const read = k => { const off = num(32 * k), n = num(off); if (off + 32 + n > a.length) throw new Error('truncated'); return a.slice(off + 32, off + 32 + n); };
  const dec = new TextDecoder('utf-8', { fatal: true });
  return { contract: dec.decode(read(0)), entrypoint: dec.decode(read(1)), paramHex: hex(read(2)) };
}

/* ---- the transaction ---- */
export const toWeiHex = mutez => '0x' + (BigInt(mutez) * WEI_PER_MUTEZ).toString(16);

/* { to, value, data } for eth_sendTransaction. The wallet adds from, gas and fees. */
export async function buildEvmSplitTx(plan, net) {
  if (!net || !net.evmGateway || !net.contract) throw new Error('network has no EVM route');
  if (!plan.recipients.length || plan.recipients.length > MAX_EVM_ROUTE_RECIPIENTS) throw new Error('1 to ' + MAX_EVM_ROUTE_RECIPIENTS + ' recipients on this route');
  return { to: net.evmGateway, value: toWeiHex(plan.potMutez), data: encodeCall(net.contract, ENTRYPOINT, await packSplitParameter(plan)) };
}

/* Throws unless `tx` pays exactly what `plan` says, to exactly its recipients, in order, through
   the expected gateway and contract, with the pot attached. Called right before signing. */
export async function assertEvmTxMatchesPlan(tx, plan, net) {
  const fail = m => { throw new Error('transaction does not match the plan: ' + m); };
  if (!tx || String(tx.to).toLowerCase() !== String(net.evmGateway).toLowerCase()) fail('wrong gateway');
  if (BigInt(tx.value) !== plan.potMutez * WEI_PER_MUTEZ) fail('value is not the pot');
  let call; try { call = decodeCall(tx.data); } catch (e) { fail('unreadable call (' + e.message + ')'); }
  if (call.contract !== net.contract) fail('wrong contract');
  if (call.entrypoint !== ENTRYPOINT) fail('wrong entrypoint');
  let got; try { got = unpackSplitParameter(call.paramHex); } catch (e) { fail('unreadable parameter (' + e.message + ')'); }
  if (got.length !== plan.recipients.length) fail('recipient count differs');
  let sum = 0n;
  for (let i = 0; i < got.length; i++) {
    const g = got[i], w = plan.recipients[i];
    const same = g.kind === w.kind && g.mutez === w.mutez &&
      (g.kind === 'evm' ? g.addr === w.addr : g.addrHex === hex(await tezosAddressBytes(w.addr)));
    if (!same) fail(`recipient ${i + 1} differs`);
    sum += g.mutez;
  }
  if (sum !== plan.potMutez) fail('shares do not add up to the pot');
}
