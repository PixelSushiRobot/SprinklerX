import test from 'node:test';
import assert from 'node:assert/strict';
import { buildPlan, planKey } from '../js/plan.js';
import { shortAddr } from '../js/tezosx.js';
import { executeEvm, evmBalanceCheck, getBalanceWei, waitForReceipt, isTxHash, EVM_MIN_RESERVE_MUTEZ } from '../js/evmsend.js';
import { buildEvmSplitTx, decodeCall, unpackSplitParameter } from '../js/evmtx.js';
import { NETS } from '../js/config.js';

const NET = { ...NETS.previewnet };
const EVM = '0xd8dA6BF26964aF9D7eEd9e03E53415D37aA96045';
const TZ = 'tz1burnburnburnburnburnburnburjAYjjX';
const FROM = '0xcDf628FFB461d6b3daa1E6fE9AA898f7C7a32cBA';
const HASH = '0x' + 'ab'.repeat(32);
const WEI = 10n ** 12n;
const XTZ = 10n ** 18n;

const garden = () => [
  { id: 'a', kind: 'tz', addr: TZ, name: 'alice', _loading: false, _err: null },
  { id: 'b', kind: 'evm', addr: EVM, name: shortAddr(EVM), checksummed: true, _loading: false, _err: null },
];
const POT = '1';
const shown = () => planKey(buildPlan(garden(), [50, 50], POT).plan);
const hex = n => '0x' + BigInt(n).toString(16);
const EVM_TX = await buildEvmSplitTx(buildPlan(garden(), [50, 50], POT).plan, NET);

/* a fake Tezos X EVM node. Each field is the reply for that method (a function gets the params). */
function node(over = {}) {
  const asked = [];
  const replies = {
    eth_getBalance: { result: hex(5n * XTZ) },
    eth_estimateGas: { result: hex(2_500_000n) },
    eth_gasPrice: { result: hex(1_000_000_000n) },
    eth_getTransactionReceipt: { result: { status: '0x1', gasUsed: '0x2a', from: FROM, to: NET.evmGateway, transactionHash: HASH } },
    eth_getTransactionByHash: { result: { hash: HASH, from: FROM, to: NET.evmGateway, value: EVM_TX.value, input: EVM_TX.data } },
    ...over,
  };
  const fetchFn = async (url, opts) => {
    const { method, params } = JSON.parse(opts.body);
    asked.push([url, method, params]);
    let v = replies[method];
    if (typeof v === 'function') v = v(params);
    if (v instanceof Error) throw v;
    return { ok: true, status: 200, json: async () => ({ jsonrpc: '2.0', id: 1, ...v }) };
  };
  return { fetchFn, asked };
}
/* a fake EVM wallet: records every eth_sendTransaction. `accounts`: what eth_accounts answers (the site's grant on
   this network); `granted`: what eth_requestAccounts and wallet_requestPermissions grant. `reject`: methods declined (4001). */
function wallet({ chain = '0x1f440', send = async () => HASH, accounts = [FROM], granted = [FROM], reject = []} = {}) {
  const sent = [], asked = [];
  return {
    sent, asked,
    async request({ method, params }) {
      asked.push(method);
      if (reject.includes(method)) throw Object.assign(new Error('User rejected'), { code: 4001 });
      if (method === 'eth_chainId') return chain;
      if (method === 'eth_accounts') return accounts;
      if (method === 'eth_requestAccounts') { accounts = granted; return granted; }
      if (method === 'wallet_requestPermissions') { accounts = granted; return [{ parentCapability: 'eth_accounts' }]; }
      if (method === 'eth_sendTransaction') { sent.push(params[0]); return send(params[0]); }
      throw new Error('unexpected ' + method);
    },
  };
}
const run = ({ n = node(), w = wallet(), ...args } = {}) =>
  executeEvm({ creators: garden(), percents: [50, 50], potText: POT, shownKey: shown(), net: NET, from: FROM, provider: w, deps: { fetchFn: n.fetchFn, sleep: async () => {} }, ...args })
    .then(r => ({ r, n, w }));

test('a good send: one transaction, to the gateway, with the pot, the plan and 20% gas headroom', async () => {
  const { r, n, w } = await run();
  assert.equal(r.status, 'applied');
  assert.equal(r.hash, HASH);
  assert.equal(w.sent.length, 1);
  const tx = w.sent[0];
  assert.equal(tx.from, FROM);
  assert.equal(tx.to, NET.evmGateway);
  assert.equal(BigInt(tx.value), 1_000_000n * WEI);
  assert.equal(BigInt(tx.gas), 3_000_000n);
  const got = unpackSplitParameter(decodeCall(tx.data).paramHex);
  assert.deepEqual(got.map(x => [x.kind, x.mutez]), [['tz', 500_000n], ['evm', 500_000n]]);
  assert.ok(n.asked.every(([url]) => url === NET.evmRpc), 'chain reads go to the node');
  const est = n.asked.find(([, m]) => m === 'eth_estimateGas')[2][0];
  assert.equal(est.from, FROM); assert.equal(est.to, NET.evmGateway); assert.equal(est.data, tx.data);
});

test('a changed garden is refused before anything is asked', async () => {
  const n = node();
  const { r, w } = await run({ n, shownKey: 'something else' });
  assert.equal(r.status, 'changed');
  assert.equal(w.sent.length, 0); assert.equal(n.asked.length, 0);
});

test('a network without the route is refused', async () => {
  for (const net of [NETS.mainnet, { ...NET, contract: '' }, { ...NET, evmGateway: undefined }, { ...NET, enabled: false }]) {
    const { r, w } = await run({ net });
    assert.equal(r.status, 'refused'); assert.equal(w.sent.length, 0);
  }
});

test('80 recipients is allowed on this route, and 81 is refused', async () => {
  const gardenOf = n => Array.from({ length: n }, (_, i) => ({ id: 'x' + i, kind: 'evm', addr: '0x' + (i + 1).toString(16).padStart(40, '0'), name: '', _loading: false, _err: null }));
  const eighty = gardenOf(80);
  const pct = eighty.map(() => 100 / 80);
  const plan = buildPlan(eighty, pct, '1').plan;
  const built = await buildEvmSplitTx(plan, NET);
  const n = node({
    eth_getTransactionByHash: { result: { hash: HASH, from: FROM, to: NET.evmGateway, value: built.value, input: built.data } },
  });
  const { r, w } = await run({ n, creators: eighty, percents: pct, potText: '1', shownKey: planKey(plan) });
  assert.equal(r.status, 'applied');
  assert.equal(w.sent.length, 1);
  assert.equal(unpackSplitParameter(decodeCall(w.sent[0].data).paramHex).length, 80);

  const many = gardenOf(81);
  const over = await run({ creators: many, percents: many.map(() => 100 / 81), potText: '1', shownKey: 'unused' });
  assert.equal(over.r.status, 'refused'); assert.match(over.r.reason, /at most 80/);
  assert.equal(over.w.sent.length, 0);
});

test('81 recipients never reach the EVM builder', async () => {
  // The garden cap refuses 81 first, so this hands executeEvm a plan that already has 81.
  const recipients = Array.from({ length: 81 }, (_, i) => ({
    id: 'x' + i, kind: 'evm', addr: '0x' + (i + 1).toString(16).padStart(40, '0'), name: '', mutez: 1n,
  }));
  const plan = { potMutez: 81n, recipients };
  let built = 0;
  const { r, w } = await run({
    makePlan: () => ({ plan }),
    shownKey: planKey(plan),
    buildTx: async () => { built++; throw new Error('builder should not run'); },
  });
  assert.equal(r.status, 'refused');
  assert.match(r.reason, /up to 80/);
  assert.equal(built, 0);
  assert.equal(w.sent.length, 0);
});

test('a builder that changes the plan throws, and nothing is signed', async () => {
  const w = wallet();
  const faulty = async (plan, net) => { const tx = await buildEvmSplitTx(plan, net); return { ...tx, value: hex(BigInt(tx.value) + 1n) }; };
  await assert.rejects(() => run({ w, buildTx: faulty }), /does not match the plan/);
  assert.equal(w.sent.length, 0);
});

test('a wallet on another chain is stopped before anything else', async () => {
  const n = node();
  const { r, w } = await run({ n, w: wallet({ chain: '0x1' }) });
  assert.equal(r.status, 'network'); assert.equal(w.sent.length, 0);
  assert.equal(n.asked.length, 0);
});

test('not enough for pot + 0.03 XTZ: funds, before the gas estimate', async () => {
  const n = node({ eth_getBalance: { result: hex(1_029_999n * WEI) } });
  const { r, w } = await run({ n });
  assert.equal(r.status, 'funds'); assert.equal(r.check.short, 1n);
  assert.ok(!n.asked.some(([, m]) => m === 'eth_estimateGas'));
  assert.equal(w.sent.length, 0);
});

test('enough for the floor but not the estimated fee: funds', async () => {
  // fee = 3,000,000 gas x 20 gwei = 0.06 XTZ, above the 0.03 floor
  const n = node({ eth_getBalance: { result: hex(1_050_000n * WEI) }, eth_gasPrice: { result: hex(20_000_000_000n) } });
  const { r, w } = await run({ n });
  assert.equal(r.status, 'funds'); assert.equal(r.check.reserve, 60_000n);
  assert.equal(w.sent.length, 0);
});

test('a balance that cannot be read is funds/unknown, never a guess', async () => {
  const { r, w } = await run({ n: node({ eth_getBalance: new Error('offline') }) });
  assert.equal(r.status, 'funds'); assert.equal(r.check.unknown, true);
  assert.equal(w.sent.length, 0);
});

test('a refusing recipient (execution reverted) is refused and named as the cause', async () => {
  const { r, w } = await run({ n: node({ eth_estimateGas: { error: { code: 3, message: 'execution reverted', data: '0x' } } }) });
  assert.equal(r.status, 'refused'); assert.match(r.reason, /can't receive tez/);
  assert.equal(w.sent.length, 0);
});

test('any other estimate failure, or no gas price, is refused without sending', async () => {
  for (const over of [
    { eth_estimateGas: { error: { code: -32000, message: 'missing revert data' } } },
    { eth_estimateGas: new Error('503') },
    { eth_gasPrice: { error: { message: 'busy' } } },
  ]) {
    const { r, w } = await run({ n: node(over) });
    assert.equal(r.status, 'refused', JSON.stringify(over)); assert.match(r.reason, /network fee/);
    assert.equal(w.sent.length, 0);
  }
});

test('declining in the wallet is cancelled; an unexplained wallet error after asking is unknown (SX-01)', async () => {
  const decline = await run({ w: wallet({ send: async () => { throw Object.assign(new Error('User rejected'), { code: 4001 }); } }) });
  assert.equal(decline.r.status, 'cancelled');
  const nested = await run({ w: wallet({ send: async () => { throw Object.assign(new Error('x'), { code: -32603, data: { originalError: { code: 4001 } } }); } }) });
  assert.equal(nested.r.status, 'cancelled');
  const other = await run({ w: wallet({ send: async () => { throw new Error('boom'); } }) });
  assert.equal(other.r.status, 'unknown');   // security review SX-01, 24 Dec 2026: it was "error", which said nothing was sent
});

/* MetaMask, 14 Dec 2026: the site's account grant was for the network the wallet was on when it connected,
   so on Tezos X eth_accounts was empty and the send failed with 4100 "not authorized". */
test('no grant on this network: asked for once, then sent; the address compares in any case', async () => {
  const w = wallet({ accounts: [], granted: [FROM.toLowerCase()] });
  const { r } = await run({ w });
  assert.equal(r.status, 'applied');
  assert.equal(w.asked.filter(m => m === 'eth_requestAccounts').length, 1);
  assert.ok(w.asked.indexOf('eth_requestAccounts') < w.asked.indexOf('eth_sendTransaction'));
  assert.equal(w.sent.length, 1);
});

test('already granted: no prompt before the send', async () => {
  const w = wallet();
  await run({ w });
  assert.ok(!w.asked.includes('eth_requestAccounts'));
});

test('the grant is declined, or covers another account: nothing is sent', async () => {
  const declined = wallet({ accounts: [], reject: ['eth_requestAccounts'] });
  assert.equal((await run({ w: declined })).r.status, 'cancelled');
  assert.equal(declined.sent.length, 0);
  const other = wallet({ accounts: [], granted: ['0x0000000000000000000000000000000000000001'] });
  assert.equal((await run({ w: other })).r.status, 'account');
  assert.equal(other.sent.length, 0);
});

test('4100 on the send: one ask and one retry; a second 4100 is account, not a generic error', async () => {
  let n = 0;
  const unauthorized = () => Object.assign(new Error('The requested account and/or method has not been authorized by the user.'), { code: 4100 });
  const once = wallet({ send: async () => { if (n++ === 0) throw unauthorized(); return HASH; } });
  const { r } = await run({ w: once });
  assert.equal(r.status, 'applied');
  assert.equal(once.sent.length, 2);
  assert.equal(once.asked.filter(m => m === 'wallet_requestPermissions').length, 1);
  const always = wallet({ send: async () => { throw unauthorized(); } });
  assert.equal((await run({ w: always })).r.status, 'account');
  assert.equal(always.sent.length, 2);
});

/* MetaMask 13.55 (issue #47773), as the owner hit it on 14 Dec 2026: eth_accounts and eth_requestAccounts both
   list the account, yet every send on the added network is refused with 4100 until the site is connected afresh. */
test('MetaMask 13.55: a fresh connection (wallet_requestPermissions) after the first 4100 lets the retry through', async () => {
  let repaired = false;
  const unauthorized = () => Object.assign(new Error('The requested account and/or method has not been authorized by the user.'), { code: 4100 });
  const sent = [], asked = [];
  const w = {
    async request({ method, params }) {
      asked.push(method);
      if (method === 'eth_chainId') return '0x1f440';
      if (method === 'eth_accounts' || method === 'eth_requestAccounts') return [FROM];
      if (method === 'wallet_requestPermissions') { repaired = true; return [{ parentCapability: 'eth_accounts' }]; }
      if (method === 'eth_sendTransaction') { sent.push(params[0]); if (!repaired) throw unauthorized(); return HASH; }
      throw new Error('unexpected ' + method);
    },
  };
  const { r } = await run({ w });
  assert.equal(r.status, 'applied');
  assert.equal(sent.length, 2);
  assert.ok(asked.indexOf('wallet_requestPermissions') > asked.indexOf('eth_sendTransaction'));
});

test('a wallet that returns no hash or a bad one: unknown or unknown-hash, and no receipt is polled', async () => {
  const none = await run({ w: wallet({ send: async () => null }) });
  assert.equal(none.r.status, 'unknown');
  const n = node();
  const bad = await run({ n, w: wallet({ send: async () => '../x' }) });
  assert.equal(bad.r.status, 'unknown-hash');
  assert.ok(!n.asked.some(([, m]) => m === 'eth_getTransactionReceipt'));
});

test('a reverted receipt is failed; no receipt in time is timeout, with one send only', async () => {
  const failed = await run({ n: node({ eth_getTransactionReceipt: { result: { status: '0x0', gasUsed: '0x1' } } }) });
  assert.equal(failed.r.status, 'failed');
  let t = 0;
  const n = node({ eth_getTransactionReceipt: { result: null } });
  const w = wallet();
  const r = await executeEvm({ creators: garden(), percents: [50, 50], potText: POT, shownKey: shown(), net: NET, from: FROM, provider: w,
    deps: { fetchFn: n.fetchFn, sleep: async () => { t += 3000; }, now: () => t, timeoutMs: 9000 } });
  assert.equal(r.status, 'timeout');
  assert.equal(w.sent.length, 1);
});

test('the balance check: floored wei, 0.03 XTZ floor, estimated fee above it', () => {
  const plan = { potMutez: 1_000_000n, recipients: [] };
  assert.equal(EVM_MIN_RESERVE_MUTEZ, 30_000n);
  assert.deepEqual(evmBalanceCheck(1_030_000n * WEI, plan), { ok: true, balance: 1_030_000n, need: 1_030_000n, reserve: 30_000n, short: 0n });
  assert.equal(evmBalanceCheck(1_030_000n * WEI - 1n, plan).ok, false);   // a fraction of a mutez short
  assert.equal(evmBalanceCheck(5n * XTZ, plan, 40_000n * WEI + 1n).reserve, 40_001n);   // fee rounded up
  assert.equal(evmBalanceCheck(5n * XTZ, plan, 10n * WEI).reserve, 30_000n);
  assert.deepEqual(evmBalanceCheck(null, plan), { ok: false, unknown: true, need: 1_030_000n, reserve: 30_000n });
});

test('balance reads retry, then give up as null', async () => {
  let k = 0;
  const flaky = async () => ({ ok: true, json: async () => (++k < 3 ? { error: { message: 'busy' } } : { result: '0x10' }) });
  assert.equal(await getBalanceWei(NET.evmRpc, FROM, { fetchFn: flaky, sleep: async () => {} }), 16n);
  assert.equal(await getBalanceWei(NET.evmRpc, FROM, { fetchFn: async () => ({ ok: false }), sleep: async () => {} }), null);
  assert.equal(await getBalanceWei(NET.evmRpc, FROM, { fetchFn: async () => ({ ok: true, json: async () => ({ result: 'lots' }) }), sleep: async () => {} }), null);
});

test('receipt polling keeps going through blips', async () => {
  let k = 0;
  const f = async () => { k++; if (k === 1) throw new Error('blip'); return { ok: true, json: async () => ({ result: k < 3 ? null : { status: '0x1' } }) }; };
  assert.equal((await waitForReceipt(NET.evmRpc, HASH, { fetchFn: f, sleep: async () => {} })).state, 'applied');
});

test('only a 0x + 64 hex string is a transaction hash', () => {
  assert.ok(isTxHash(HASH));
  for (const bad of ['0x' + 'a'.repeat(63), HASH + '0', 'ab'.repeat(32), '0x' + 'g'.repeat(64), null, 5]) assert.ok(!isTxHash(bad), String(bad));
});

/* Security review, 22 Dec 2026: the wallet's network can change between the first chain check and the send (balance,
   estimate and the account grant all come in between, some with prompts). The same to/value on another chain would
   pay the pot, in that chain's coin, to the gateway's address there. */
test('a wallet that leaves Tezos X before the send is not asked to sign: network, nothing sent', async () => {
  let k = 0;
  const w = wallet();
  const inner = w.request;
  w.request = async args => (args.method === 'eth_chainId' ? (w.asked.push(args.method), k++ === 0 ? '0x1f440' : '0x1') : inner(args));
  const { r } = await run({ w });
  assert.equal(r.status, 'network');
  assert.equal(w.sent.length, 0);
});

test('the transaction names the Tezos X chain (chainId 0x1f440), so a wallet on another chain refuses it', async () => {
  const { r, w } = await run();
  assert.equal(r.status, 'applied');
  assert.equal(w.sent[0].chainId, '0x1f440');
});

test('SX-04: a receipt without from/to, or on-chain value/calldata that differs, is never success', async () => {
  const noFrom = await run({ n: node({ eth_getTransactionReceipt: { result: { status: '0x1', gasUsed: '0x1', to: NET.evmGateway } } }) });
  assert.equal(noFrom.r.status, 'unknown-hash');
  const badValue = await run({ n: node({
    eth_getTransactionReceipt: { result: { status: '0x1', gasUsed: '0x1', from: FROM, to: NET.evmGateway, transactionHash: HASH } },
    eth_getTransactionByHash: { result: { hash: HASH, from: FROM, to: NET.evmGateway, value: hex(1n), input: EVM_TX.data } },
  }) });
  assert.equal(badValue.r.status, 'unknown-hash');
  const badData = await run({ n: node({
    eth_getTransactionReceipt: { result: { status: '0x1', gasUsed: '0x1', from: FROM, to: NET.evmGateway, transactionHash: HASH } },
    eth_getTransactionByHash: { result: { hash: HASH, from: FROM, to: NET.evmGateway, value: EVM_TX.value, input: '0xdead' } },
  }) });
  assert.equal(badData.r.status, 'unknown-hash');
});

test('a receipt from another transaction (from or to differ) is never shown as success', async () => {
  for (const other of [{ from: '0x' + '1'.repeat(40), to: NET.evmGateway }, { from: FROM, to: '0x' + '2'.repeat(40) }]) {
    const { r, w } = await run({ n: node({ eth_getTransactionReceipt: { result: { status: '0x1', gasUsed: '0x1', ...other } } }) });
    assert.equal(r.status, 'unknown-hash', JSON.stringify(other));
    assert.equal(w.sent.length, 1);
  }
  // the same addresses in another letter case still match
  const same = await run({ n: node({ eth_getTransactionReceipt: { result: { status: '0x1', gasUsed: '0x1', from: FROM.toLowerCase(), to: NET.evmGateway.toUpperCase().replace('0X', '0x') } } }) });
  assert.equal(same.r.status, 'applied');
});

test('SX-01: only an EIP-1193 refusal before broadcasting means nothing was sent; anything else after asking is unknown', async () => {
  const err = (code, message = 'x') => Object.assign(new Error(message), { code });
  for (const e of [err(4200), err(4900), err(4901), err(-32602), err(-32000, 'insufficient funds for gas * price + value')]) {
    const { r } = await run({ w: wallet({ send: async () => { throw e; } }) });
    assert.equal(r.status, 'error', e.code + ' ' + e.message);
  }
  for (const e of [err(-32603, 'Internal JSON-RPC error'), err(-32000, 'header not found'), new Error('Failed to fetch'), err(undefined, 'timeout')]) {
    const { r } = await run({ w: wallet({ send: async () => { throw e; } }) });
    assert.equal(r.status, 'unknown', e.code + ' ' + e.message);
  }
});

test('SX-01: beforeSign runs just before eth_sendTransaction, onSent gets the hash; neither runs when nothing is signed', async () => {
  const order = [];
  const w = wallet({ send: async () => { order.push('sign'); return HASH; } });
  const { r } = await run({ w, deps: { fetchFn: node().fetchFn, sleep: async () => {}, beforeSign: () => order.push('begin'), onSent: h => order.push('sent:' + h) } });
  assert.equal(r.status, 'applied');
  assert.deepEqual(order, ['begin', 'sign', 'sent:' + HASH]);
  // the wallet on another chain, or the garden changed: refused before any prompt, so no record is started
  const began = [];
  const deps = { fetchFn: node().fetchFn, sleep: async () => {}, beforeSign: () => began.push(1) };
  await run({ w: wallet({ chain: '0x1' }), deps });
  await run({ deps, shownKey: 'something else' });
  assert.equal(began.length, 0);
});
