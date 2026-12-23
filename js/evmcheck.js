/* Can each 0x recipient receive its share? Asked of the Tezos X EVM node before the wallet is asked
   to sign, because when one cannot, the whole garden is refused and no wallet explains why (Kukai
   shows PARAMETERS_INVALID, Temple a generic error; docs/HANDOFF.md, step 1).

   One eth_estimateGas per recipient: to = the recipient, value = its share in wei (mutez x 10^12),
   no `from` (measured on Previewnet, 2 Dec 2026):
     - an ordinary account succeeds (about 0x98496 gas)
     - a contract with receive(), e.g. WXTZ 0x1044A5bE914BFDcbEc905223E7dE4063b663A1F3, succeeds
     - a contract without one, e.g. 0x2306c83638bECFf7F567d5b330602D0dDb5780af, fails with
       "execution reverted" and data 0x

   Rules:
     - Only "execution reverted" means `refuses`. Any other answer, an HTTP error, a timeout or bad
       JSON means `unknown`: a flaky node must never block a valid garden.
     - Advisory only. State can change between this check and the send, so the send path keeps
       explainSendError as the fallback.
     - `ok` and `refuses` are cached for the session (per address and amount); `unknown` is not, so
       a later check can recover. */

const WEI_PER_MUTEZ = 10n ** 12n;
const cache = new Map();
let nextId = 1;

export const toWeiHex = mutez => '0x' + (BigInt(mutez) * WEI_PER_MUTEZ).toString(16);

export const estimateRequest = (addr, mutez, id = 1) => ({
  jsonrpc: '2.0', id, method: 'eth_estimateGas',
  params: [{ to: String(addr).toLowerCase(), value: toWeiHex(mutez) }],
});

/* json: the node's parsed JSON-RPC reply. Returns 'ok' | 'refuses' | 'unknown'.
   Previewnet refuses with { code: -32005, message: 'execution reverted' } (recorded 14 Dec 2026). The match is on the
   message, not the code: -32005 means "limit exceeded" (a rate limit) on many nodes, and treating a rate limit as a
   refusal would block a good garden. A reworded refusal falls to 'unknown': the dialog warns but does not block. */
export function classifyEstimate(json) {
  if (!json || typeof json !== 'object' || Array.isArray(json)) return 'unknown';
  if ('result' in json && 'error' in json) return 'unknown';   // a reply with both contradicts itself: never block on it
  if (typeof json.result === 'string' && /^0x[0-9a-f]+$/i.test(json.result)) return 'ok';
  const e = json.error;
  if (e && typeof e === 'object' && typeof e.message === 'string' && /^execution reverted\b/i.test(e.message.trim())) return 'refuses';
  return 'unknown';
}

/* One recipient. Never throws, never waits longer than `timeoutMs`. Returns 'ok' | 'refuses' | 'unknown'. */
export async function checkEvmRecipient(addr, mutez, { rpc, fetchFn = fetch, timeoutMs = 6000 } = {}) {
  if (!rpc) return 'unknown';
  const key = String(rpc) + ':' + String(addr).toLowerCase() + ':' + String(mutez);   // per network: the same 0x can differ
  if (cache.has(key)) return cache.get(key);
  const ctl = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timer = ctl ? setTimeout(() => ctl.abort(), timeoutMs) : null;
  let status = 'unknown';
  try {
    const r = await fetchFn(rpc, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(estimateRequest(addr, mutez, nextId++)),
      ...(ctl ? { signal: ctl.signal } : {}),
    });
    if (r && r.ok) status = classifyEstimate(await r.json());
  } catch (e) { status = 'unknown'; }
  finally { if (timer) clearTimeout(timer); }
  if (status !== 'unknown') cache.set(key, status);
  return status;
}

/* recipients: plan.recipients (only kind 'evm' are checked). A few at a time, since public RPCs
   answer bursts with 503. Returns { results: Map(lowercase addr -> status), refusing, unknown },
   where refusing and unknown list the addresses as given, in garden order. */
export async function checkEvmRecipients(recipients, { concurrency = 3, ...opts } = {}) {
  const evm = (recipients || []).filter(r => r && r.kind === 'evm');
  const statuses = new Array(evm.length);
  let i = 0;
  const worker = async () => {
    while (i < evm.length) {
      const k = i++;
      statuses[k] = await checkEvmRecipient(evm[k].addr, evm[k].mutez, opts);
    }
  };
  await Promise.all(Array.from({ length: Math.max(1, Math.min(concurrency, evm.length)) }, worker));
  const results = new Map();
  evm.forEach((r, k) => results.set(String(r.addr).toLowerCase(), statuses[k]));
  return {
    results,
    refusing: evm.filter((_, k) => statuses[k] === 'refuses').map(r => r.addr),
    unknown: evm.filter((_, k) => statuses[k] === 'unknown').map(r => r.addr),
  };
}

export const _clearCache = () => cache.clear();   // for tests
