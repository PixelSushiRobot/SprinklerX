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

/* Polls until the operation is applied or failed. On timeout it says so: the caller must NOT treat
   that as a failure (the operation may still land) and must not offer a second send. */
export async function waitForOperation(api, hash, { fetchFn = fetch, sleep = realSleep, timeoutMs = 90000, everyMs = 3000, now = Date.now } = {}) {
  const t0 = now();
  for (;;) {
    try {
      const r = await fetchFn(`${api}/operations/${encodeURIComponent(hash)}`);
      if (r.ok) {
        const s = summarizeOperation(await r.json());
        if (s.state !== 'pending') return s;
      }
    } catch (e) { /* the indexer can lag or blip; keep polling */ }
    if (now() - t0 >= timeoutMs) return { state: 'timeout' };
    await sleep(everyMs);
  }
}
