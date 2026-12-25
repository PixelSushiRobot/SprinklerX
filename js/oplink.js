/* ?op=<hash> share links (24 Dec 2026): reload a sprinkled garden from an on-chain send.
   Addresses and order come from the operation; split is equal and the pot is left blank. */

import { NETS, TEZOSX_KEYS, payNet, TZKT } from './config.js';
import { isOperationHash, recipientsFromSplitOperation, recipientsFromL1Operation } from './chain.js';
import { isTxHash, rpcCall } from './evmsend.js';
import { decodeCall, unpackSplitParameter } from './evmtx.js';
import { base58CheckEncode } from './base58check.js';

const fromHex = h => {
  const s = String(h).replace(/^0x/, '');
  return Uint8Array.from(s.match(/../g) || [], b => parseInt(b, 16));
};

export const isShareOpHash = h => isOperationHash(h) || isTxHash(h);

async function tzFromMichelsonBytes(b) {
  if (b.length !== 22) throw new Error('bad michelson address');
  if (b[0] === 1 && b[21] === 0) return base58CheckEncode(new Uint8Array([6, 161, 159, ...b.slice(1, 21)]));
  if (b[0] === 0 && b[1] === 1) return base58CheckEncode(new Uint8Array([6, 161, 161, ...b.slice(2, 22)]));
  if (b[0] === 0 && b[1] === 2) return base58CheckEncode(new Uint8Array([6, 161, 164, ...b.slice(2, 22)]));
  throw new Error('unsupported michelson address tag');
}

async function tzktOps(api, hash, fetchFn) {
  try {
    const r = await fetchFn(`${api}/operations/${encodeURIComponent(hash)}`);
    if (!r.ok) return null;
    const items = await r.json();
    return Array.isArray(items) && items.length ? items : null;
  } catch (e) { return null; }
}

async function recipientsFromEvmHash(hash, net, fetchFn) {
  if (!net || !net.evmRpc || !net.contract || !net.evmGateway) return null;
  const j = await rpcCall(net.evmRpc, 'eth_getTransactionByHash', [hash], { fetchFn });
  const tx = j && j.error === undefined ? j.result : null;
  if (!tx || String(tx.to).toLowerCase() !== String(net.evmGateway).toLowerCase()) return null;
  try {
    const call = decodeCall(tx.input);
    if (call.contract !== net.contract || call.entrypoint !== 'split') return null;
    const out = [];
    for (const p of unpackSplitParameter(call.paramHex)) {
      if (p.kind === 'evm') out.push({ kind: 'evm', addr: p.addr });
      else out.push({ kind: 'tz', addr: await tzFromMichelsonBytes(fromHex(p.addrHex)) });
    }
    return out.length ? out : null;
  } catch (e) { return null; }
}

export async function recipientsFromOpHash(hash, { fetchFn = fetch } = {}) {
  if (!isShareOpHash(hash)) return null;
  if (isTxHash(hash)) {
    for (const key of TEZOSX_KEYS) {
      const got = await recipientsFromEvmHash(hash, NETS[key], fetchFn);
      if (got) return got;
    }
    return null;
  }
  for (const key of TEZOSX_KEYS) {
    const n = NETS[key];
    if (!n.contract || !n.api) continue;
    const items = await tzktOps(n.api, hash, fetchFn);
    const got = items && recipientsFromSplitOperation(items, n.contract);
    if (got) return got;
  }
  const api = payNet().api || TZKT + '/v1';
  const items = await tzktOps(api, hash, fetchFn);
  if (!items) return null;
  return recipientsFromL1Operation(items);
}