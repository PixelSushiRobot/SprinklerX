/* Reading the Tezos X chain from the page: an account's balance (Michelson RPC) and whether an
   operation was applied (the TzKT API). Both hosts send Access-Control-Allow-Origin: *, checked
   in docs/TEZOSX_SPIKES.md. `fetch` and `sleep` are parameters so the logic can be tested
   without a network. */

const realSleep = ms => new Promise(r => setTimeout(r, ms));

/* A Tezos operation hash is "o" plus 50 base58 characters (51 in all). The wallet returns the hash and
   the page puts it into an explorer link, so anything else is refused rather than linked. This does
   not verify the hash is a real operation (the explorer does), only that it cannot be a path trick
   such as "../x" or "?q" that would send the link somewhere else on the explorer. */
const OP_HASH = /^o[1-9A-HJ-NP-Za-km-z]{50}$/;
export const isOperationHash = h => typeof h === 'string' && OP_HASH.test(h);

/* BigInt mutez, or null if the node could not be read (never a guess). An account that does not
   exist yet reads as 0, which is true: it has nothing. */
export async function getBalanceMutez(rpc, address, { fetchFn = fetch, tries = 3, sleep = realSleep } = {}) {
  for (let k = 0; k < tries; k++) {
    try {
      const r = await fetchFn(`${rpc}/chains/main/blocks/head/context/contracts/${encodeURIComponent(address)}/balance`);
      if (r.ok) {
        const v = await r.json();
        if (/^\d+$/.test(String(v))) return BigInt(v);
      }
    } catch (e) { /* retry */ }
    if (k < tries - 1) await sleep(500 * (k + 1));
  }
  return null;
}

import { readSplitParameter, ENTRYPOINT } from './micheline.js';

/* TzKT returns every operation of a group, internal ones included. The group is applied only if
   every one of them is. Anything else terminal is a failure; nothing yet is "pending". */
export function summarizeOperation(items) {
  if (!Array.isArray(items) || !items.length) return { state: 'pending' };
  const bad = items.find(o => o && o.status && o.status !== 'applied');
  if (bad) {
    const why = (bad.errors || []).map(e => e.type || e.id || '').filter(Boolean).join(', ');
    return { state: 'failed', status: bad.status, reason: why };
  }
  if (items.every(o => o && o.status === 'applied')) return { state: 'applied' };
  return { state: 'pending' };
}

const tzSender = o => (o && o.sender && (o.sender.address || o.sender)) || '';
const tzTarget = o => (o && o.target && (o.target.address || o.target)) || '';

function pairsFromTzktParameter(value) {
  if (!Array.isArray(value)) throw new TypeError('not a split list');
  return value.map(p => {
    if (p && p.or && p.mutez !== undefined && (typeof p.or.tz === 'string') !== (typeof p.or.evm === 'string')) {
      return { kind: typeof p.or.evm === 'string' ? 'evm' : 'tz', addr: p.or.tz ?? p.or.evm, mutez: BigInt(p.mutez) };
    }
    throw new TypeError('unrecognised parameter shape');
  });
}

function splitPairsFromParameter(value) {
  if (!Array.isArray(value) || !value.length) throw new TypeError('empty parameter');
  if (value[0] && value[0].prim) return readSplitParameter(value);
  return pairsFromTzktParameter(value);
}

/* Security review SX-04: the applied group must be this %split to SprinklerTz from the payer, with this plan. */
export function verifyTezosSplit(items, { payer, contract, plan }) {
  if (!Array.isArray(items) || !items.length || !payer || !contract || !plan) return false;
  if (!items.every(o => o && o.status === 'applied')) return false;
  const call = items.find(o => o.type === 'transaction' && tzTarget(o) === contract
    && o.parameter && o.parameter.entrypoint === ENTRYPOINT);
  if (!call) return false;
  if (tzSender(call) !== payer) return false;
  try {
    if (BigInt(call.amount) !== plan.potMutez) return false;
    const got = splitPairsFromParameter(call.parameter.value);
    if (got.length !== plan.recipients.length) return false;
    let sum = 0n;
    for (let i = 0; i < got.length; i++) {
      const g = got[i], w = plan.recipients[i];
      if (g.kind !== w.kind || g.addr !== w.addr || g.mutez !== w.mutez) return false;
      sum += g.mutez;
    }
    return sum === plan.potMutez;
  } catch (e) { return false; }
}

/* Read-only views for ?op= share links: recipient addresses from an applied operation group. */
export function recipientsFromSplitOperation(items, contract) {
  if (!Array.isArray(items) || !contract || !items.every(o => o && o.status === 'applied')) return null;
  const call = items.find(o => o.type === 'transaction' && tzTarget(o) === contract
    && o.parameter && o.parameter.entrypoint === ENTRYPOINT);
  if (!call) return null;
  try {
    return splitPairsFromParameter(call.parameter.value).map(({ kind, addr }) => ({ kind, addr }));
  } catch (e) { return null; }
}

export function recipientsFromL1Operation(items) {
  if (!Array.isArray(items) || !items.every(o => o && o.status === 'applied')) return null;
  const txs = items.filter(o => o.type === 'transaction');
  if (!txs.length) return null;
  return txs.map(t => ({ kind: 'tz', addr: tzTarget(t) }));
}

/* L1 batch: one applied transaction per recipient from the payer (order as returned by the indexer). */
export function verifyL1Batch(items, { payer, recipients }) {
  if (!Array.isArray(items) || !payer || !Array.isArray(recipients)) return false;
  const txs = items.filter(o => o && o.type === 'transaction' && o.status === 'applied');
  if (txs.length !== recipients.length) return false;
  for (let i = 0; i < recipients.length; i++) {
    const t = txs[i], r = recipients[i];
    if (tzSender(t) !== payer || tzTarget(t) !== r.addr) return false;
    try { if (BigInt(t.amount) !== r.mutez) return false; } catch (e) { return false; }
  }
  return true;
}

/* Polls until the operation is applied or failed. On timeout it says so: the caller must NOT treat
   that as a failure (the operation may still land) and must not offer a second send.
   `expect` { payer, contract, plan } or { payer, recipients }: when set, "applied" is returned only
   if the on-chain operations match (SX-04); otherwise the state is "mismatch". */
export async function waitForOperation(api, hash, { fetchFn = fetch, sleep = realSleep, timeoutMs = 90000, everyMs = 3000, now = Date.now, expect = null } = {}) {
  const t0 = now();
  for (;;) {
    try {
      const r = await fetchFn(`${api}/operations/${encodeURIComponent(hash)}`);
      if (r.ok) {
        const items = await r.json();
        const s = summarizeOperation(items);
        if (s.state === 'applied' && expect) {
          const ok = expect.plan
            ? verifyTezosSplit(items, expect)
            : expect.recipients && verifyL1Batch(items, { payer: expect.payer, recipients: expect.recipients });
          if (!ok) return { state: 'mismatch' };
        }
        if (s.state !== 'pending') return s;
      }
    } catch (e) { /* the indexer can lag or blip; keep polling */ }
    if (now() - t0 >= timeoutMs) return { state: 'timeout' };
    await sleep(everyMs);
  }
}
