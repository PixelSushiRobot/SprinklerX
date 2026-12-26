/* The EVM wallet send: an EVM wallet pays a garden through the Tezos X gateway, in one transaction.
   Step 2 of the EVM wallet route (docs/HANDOFF.md). No DOM: the dialog calls executeEvm() and draws
   what comes back, as it does with execute() in js/tezosx.js. Same rules as that route:
     - re-plan the garden and refuse if it is not what the dialog showed
     - build the transaction, read it back against the plan (assertEvmTxMatchesPlan); a mismatch throws
     - check funds before asking the wallet anything
     - send once; a timeout is reported as unknown, never as failed, and no second send is offered

   Measured on Previewnet (docs/TEZOSX_SPIKES.md, "Operational findings"):
     - eth_estimateGas simulates with the full fee budget, so the account needs about pot + 0.03 XTZ;
       below that it fails with "missing revert data". So the balance is checked first, against
       pot + 0.03 XTZ, and then again against pot + the estimated fee.
     - sends whose pot was far above the balance hung with no error and no receipt. The balance check
       stops those before the wallet opens.
     - a recipient that refuses tez makes the estimate fail with "execution reverted".

   Chain reads go to the node (net.evmRpc) rather than the wallet, so they do not depend on which
   wallet is connected and can be stubbed in tests. Only eth_chainId and eth_sendTransaction go
   to the wallet. */
import { buildPlan, planKey } from './plan.js';
import { buildEvmSplitTx, assertEvmTxMatchesPlan, WEI_PER_MUTEZ, MAX_EVM_ROUTE_RECIPIENTS } from './evmtx.js';
import { classifyEstimate } from './evmcheck.js';
import { onChain, authorizeAccount } from './evmwallet.js';

export const EVM_MIN_RESERVE_MUTEZ = 30_000n;   // 0.03 XTZ: what estimateGas needs on top of the pot
const realSleep = ms => new Promise(r => setTimeout(r, ms));
const HEX = /^0x[0-9a-f]+$/i;
const TX_HASH = /^0x[0-9a-f]{64}$/i;
export const isTxHash = h => typeof h === 'string' && TX_HASH.test(h);

let rid = 1;
/* the parsed JSON-RPC reply, or null if the node could not be reached or answered badly */
export async function rpcCall(rpc, method, params, { fetchFn = fetch, timeoutMs = 8000 } = {}) {
  const ctl = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timer = ctl ? setTimeout(() => ctl.abort(), timeoutMs) : null;
  try {
    const r = await fetchFn(rpc, {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ jsonrpc: '2.0', id: rid++, method, params }),
      ...(ctl ? { signal: ctl.signal } : {}),
    });
    if (!r || !r.ok) return null;
    const j = await r.json();
    return j && typeof j === 'object' && !Array.isArray(j) ? j : null;
  } catch (e) { return null; }
  finally { if (timer) clearTimeout(timer); }
}

const hexResult = j => (j && j.error === undefined && typeof j.result === 'string' && HEX.test(j.result) ? BigInt(j.result) : null);

/* BigInt wei, or null if it could not be read (never a guess) */
export async function getBalanceWei(rpc, address, { tries = 3, sleep = realSleep, ...o } = {}) {
  for (let k = 0; k < tries; k++) {
    const v = hexResult(await rpcCall(rpc, 'eth_getBalance', [address, 'latest'], o));
    if (v !== null) return v;
    if (k < tries - 1) await sleep(500 * (k + 1));
  }
  return null;
}

export const getGasPrice = async (rpc, o = {}) => hexResult(await rpcCall(rpc, 'eth_gasPrice', [], o));

/* { status: 'ok', gas } | { status: 'refuses' } | { status: 'unknown' } */
export async function estimateGas(rpc, tx, o = {}) {
  const j = await rpcCall(rpc, 'eth_estimateGas', [tx], o);
  const s = classifyEstimate(j);
  if (s === 'ok') return { status: 'ok', gas: BigInt(j.result) };
  return { status: s };
}

const ceilDiv = (a, b) => (a + b - 1n) / b;

/* The same shape as checkBalance() in js/plan.js, so the dialog's Balance row can draw it:
   { ok, balance, need, reserve, short } in mutez, or { ok: false, unknown: true, need, reserve }.
   feeWei: the estimated fee, or null before there is an estimate (then the 0.03 XTZ floor is used). */
export function evmBalanceCheck(balanceWei, plan, feeWei = null) {
  const fee = feeWei === null ? 0n : ceilDiv(BigInt(feeWei), WEI_PER_MUTEZ);
  const reserve = fee > EVM_MIN_RESERVE_MUTEZ ? fee : EVM_MIN_RESERVE_MUTEZ;
  const need = plan.potMutez + reserve;
  if (balanceWei === null || balanceWei === undefined) return { ok: false, unknown: true, need, reserve };
  const balance = BigInt(balanceWei) / WEI_PER_MUTEZ;   // floored: a fraction of a mutez never counts
  return { ok: balance >= need, balance, need, reserve, short: balance >= need ? 0n : need - balance };
}

/* Polls the node for the receipt. 'applied' (status 0x1), 'failed' (0x0) or 'timeout'. On timeout
   the transaction may still land: the caller must not call it failed or offer a second send.
   `expect` { from, to }: a receipt whose from or to is present and differs is 'mismatch' (the hash the wallet
   returned belongs to another transaction), checked before its status is believed. */
const sameHexAddr = (a, b) => String(a).toLowerCase() === String(b).toLowerCase();
export async function waitForReceipt(rpc, hash, { sleep = realSleep, timeoutMs = 120000, everyMs = 3000, now = Date.now, expect = null, tx = null, ...o } = {}) {
  const t0 = now();
  for (;;) {
    const j = await rpcCall(rpc, 'eth_getTransactionReceipt', [hash], o);
    const rc = j && j.error === undefined ? j.result : null;
    if (rc && typeof rc === 'object') {
      if (rc.status === '0x0') return { state: 'failed', gasUsed: rc.gasUsed };
      if (rc.status === '0x1') {
        if (expect) {
          if (!rc.from || !rc.to || !sameHexAddr(rc.from, expect.from) || !sameHexAddr(rc.to, expect.to)) return { state: 'mismatch' };
          if (rc.transactionHash && !sameHexAddr(rc.transactionHash, hash)) return { state: 'mismatch' };
        }
        if (expect && tx) {
          const raw = await rpcCall(rpc, 'eth_getTransactionByHash', [hash], o);
          const got = raw && raw.error === undefined ? raw.result : null;
          if (!got || !sameHexAddr(got.hash || hash, hash)) return { state: 'mismatch' };
          if (!sameHexAddr(got.from, expect.from) || !sameHexAddr(got.to, expect.to)) return { state: 'mismatch' };
          try {
            if (BigInt(got.value) !== BigInt(tx.value)) return { state: 'mismatch' };
          } catch (e) { return { state: 'mismatch' }; }
          if (String(got.input || '').toLowerCase() !== String(tx.data || '').toLowerCase()) return { state: 'mismatch' };
        }
        return { state: 'applied', gasUsed: rc.gasUsed };
      }
    }
    if (now() - t0 >= timeoutMs) return { state: 'timeout' };
    await sleep(everyMs);
  }
}

const codes = e => [e && e.code, e && e.data && e.data.originalError && e.data.originalError.code];
const isCancel = e => codes(e).includes(4001) || (e && e.code === 'REJECTED');
/* EIP-1193 errors a wallet raises before it broadcasts: unsupported method (4200), disconnected (4900, 4901), invalid
   params (-32602), or not enough funds for the transaction. Everything else after asking is "unknown". */
export const refusedBeforeSendingEvm = e => codes(e).some(c => [4200, 4900, 4901, -32602].includes(c))
  || /insufficient funds/i.test(String((e && e.message) || ''));

const NOT_SET_UP = 'The Tezos X splitter contract is not set up for this network.';
const NO_FEE = "Couldn't work out the network fee just now, so nothing was sent. Try again in a moment.";
const REFUSES = "One of the EVM creators can't receive tez, so the whole send would fail and no one would be paid. Nothing was sent.";

/* Returns one of:
     { status: 'refused', reason }       nothing sent; show the reason
     { status: 'changed', plan }         the garden changed since the dialog opened; nothing sent
     { status: 'network', plan }         the wallet is not on the Tezos X chain; nothing sent
     { status: 'funds', check, plan }    not enough, or the balance could not be read; nothing sent
     { status: 'account', plan }         the wallet won't let this site use `from` on this network; nothing sent
     { status: 'cancelled' }             declined in the wallet
     { status: 'error', error, plan }    the wallet refused before broadcasting (refusedBeforeSendingEvm); nothing sent
     { status: 'unknown', error?, plan } the wallet was asked and gave no clear answer: it may have sent
     { status: 'unknown-hash', plan }    the wallet returned something that is not a tx hash: it may have sent
     { status: 'applied'|'failed'|'timeout', hash, plan, outcome }
   Throws only when the built transaction does not match the plan (a bug: never signed).
   `buildTx` is a parameter only so a test can hand in a faulty builder.
   `makePlan` is the same kind of seam: the garden cap is 80, so a real buildPlan()
   never returns 81 recipients, and the route check below would otherwise be unreachable. */
export async function executeEvm({ creators, percents, potText, shownKey, net, from, provider, deps = {}, buildTx = buildEvmSplitTx, makePlan = buildPlan }) {
  if (!net || !net.enabled || !net.evmRpc || !net.evmGateway || !/^KT1[1-9A-HJ-NP-Za-km-z]{33}$/.test(net.contract || '')) {
    return { status: 'refused', reason: NOT_SET_UP };
  }
  const built = makePlan(creators, percents, potText);
  if (built.error) return { status: 'refused', reason: built.error.message };
  const plan = built.plan;
  if (planKey(plan) !== shownKey) return { status: 'changed', plan };
  if (plan.recipients.length > MAX_EVM_ROUTE_RECIPIENTS) {
    return { status: 'refused', reason: `An EVM wallet can pay up to ${MAX_EVM_ROUTE_RECIPIENTS} recipients at once for now. Remove some to continue.` };
  }

  const tx = await buildTx(plan, net);
  await assertEvmTxMatchesPlan(tx, plan, net);   // a mismatch is a bug: throw, never sign

  let on = false;
  try { on = await onChain(provider, net); } catch (e) { on = false; }
  if (!on) return { status: 'network', plan };

  const o = { fetchFn: deps.fetchFn || fetch, ...(deps.sleep ? { sleep: deps.sleep } : {}) };
  const balance = await getBalanceWei(net.evmRpc, from, o);
  let check = evmBalanceCheck(balance, plan);
  if (!check.ok) return { status: 'funds', check, plan };

  const est = await estimateGas(net.evmRpc, { from, to: tx.to, value: tx.value, data: tx.data }, o);
  if (est.status === 'refuses') return { status: 'refused', reason: REFUSES };
  if (est.status !== 'ok') return { status: 'refused', reason: NO_FEE };
  const gasLimit = est.gas * 12n / 10n;   // 20% headroom, as in the spike
  const price = await getGasPrice(net.evmRpc, o);
  if (price === null) return { status: 'refused', reason: NO_FEE };
  check = evmBalanceCheck(balance, plan, gasLimit * price);
  if (!check.ok) return { status: 'funds', check, plan };

  // MetaMask grants accounts per network, so the connect-time grant may not cover Tezos X: check, and ask
  // once if needed, before signing. A 4100 ("not authorized") on the send itself gets one ask and one retry.
  const auth = await authorizeAccount(provider, from);
  if (auth === 'cancelled') return { status: 'cancelled' };
  if (auth !== 'ok') return { status: 'account', plan };
  // The chain is checked again right before each send, and the transaction names it (chainId). Between the first
  // check and here there are several wallet and node round-trips, some with prompts, and the same `to` and `value`
  // sent on another chain would pay the pot, in that chain's coin, to the gateway's address there (security review,
  // 22 Dec 2026). A wallet that honours chainId (EIP-1474; MetaMask checks it) refuses a mismatch on its own.
  const chainId = '0x' + Number(net.evmChainId).toString(16);
  const stillOn = async () => { try { return await onChain(provider, net); } catch (e) { return false; } };
  const send = () => provider.request({ method: 'eth_sendTransaction', params: [{ from, to: tx.to, value: tx.value, data: tx.data, gas: '0x' + gasLimit.toString(16), chainId }] });
  let hash;
  try {
    if (!(await stillOn())) return { status: 'network', plan };
    // the send may be in flight from here on: the caller records it (js/pending.js) before the wallet is asked
    if (typeof deps.beforeSign === 'function') deps.beforeSign();
    try { hash = await send(); }
    catch (e) {
      if (!codes(e).includes(4100)) throw e;
      const again = await authorizeAccount(provider, from, { ask: true });
      if (again === 'cancelled') return { status: 'cancelled' };
      if (again !== 'ok') return { status: 'account', plan };
      if (!(await stillOn())) return { status: 'network', plan };
      hash = await send();
    }
  } catch (e) {
    if (isCancel(e)) return { status: 'cancelled' };
    if (codes(e).includes(4100)) return { status: 'account', plan };
    // only a refusal the wallet makes before broadcasting means nothing was sent (security review SX-01); a lost
    // connection or an internal error after asking may have come after the transaction left
    return refusedBeforeSendingEvm(e) ? { status: 'error', error: e, plan } : { status: 'unknown', error: e, plan };
  }
  // checked AFTER sending, as on the Tezos route: the wallet was asked to sign, so the outcome is unknown
  if (!hash) return { status: 'unknown', error: new Error('the wallet did not return a transaction hash'), plan };
  if (!isTxHash(hash)) return { status: 'unknown-hash', plan };
  if (typeof deps.onSent === 'function') { try { deps.onSent(hash); } catch (e) { /* display only */ } }

  const outcome = await waitForReceipt(net.evmRpc, hash, {
    ...o, expect: { from, to: tx.to }, tx, ...(deps.now ? { now: deps.now } : {}), ...(deps.timeoutMs ? { timeoutMs: deps.timeoutMs } : {}),
  });
  // a receipt for some other transaction (from or to differ): the wallet's hash is not this send, so its outcome
  // is unknown. Shown as "may have been sent, do not send again", never as success.
  if (outcome.state === 'mismatch') return { status: 'unknown-hash', plan };
  return { status: outcome.state, hash, plan, outcome };
}
