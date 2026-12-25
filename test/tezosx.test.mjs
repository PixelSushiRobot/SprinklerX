import test from 'node:test';
import assert from 'node:assert/strict';
import { buildPlan, planKey, formatMutez } from '../js/plan.js';
import { execute, shortAddr } from '../js/tezosx.js';
import { NETS } from '../js/config.js';

const NET = { ...NETS.previewnet };
const EVM = '0xd8dA6BF26964aF9D7eEd9e03E53415D37aA96045';
const TZ = 'tz1burnburnburnburnburnburnburjAYjjX';
const me = 'tz1hkhDoYWckAWhNyvjkvVojZ2w4fwvdeeyi';

const garden = () => [
  { id: 'a', kind: 'tz', addr: TZ, name: 'alice', _loading: false, _err: null },
  { id: 'b', kind: 'evm', addr: EVM, name: shortAddr(EVM), checksummed: true, _loading: false, _err: null },
];
const OPHASH = 'ooZbr31yfEfXrejpDUMbsy9qQGXqX82G7Hrhu2FQSGYx1x9Y7Yy';   // a real-shaped operation hash
const POT = '1';
const shown = () => planKey(buildPlan(garden(), [50, 50], POT).plan);

/* fakes: record what the wallet was asked to sign */
const mkDeps = (over = {}) => {
  const calls = { sent: [], waited: [] };
  return {
    calls,
    deps: {
      getBalance: async () => 5_000_000n,
      sendOperation: async op => { calls.sent.push(op); return OPHASH; },
      waitForOperation: async (api, hash) => { calls.waited.push([api, hash]); return { state: 'applied' }; },
      ...over,
    },
  };
};
const run = (over = {}, args = {}) => {
  const { calls, deps } = mkDeps(over);
  return execute({ creators: garden(), percents: [50, 50], potText: POT, shownKey: shown(), net: NET, address: me, deps, ...args })
    .then(r => ({ r, calls }));
};

test('formatMutez is exact', () => {
  assert.equal(formatMutez(1_500_000n), '1.5');
  assert.equal(formatMutez(90_000_000n), '90');
  assert.equal(formatMutez(1n), '0.000001');
  assert.equal(formatMutez(0n), '0');
  assert.equal(formatMutez(123_456_789n), '123.456789');
  assert.equal(formatMutez(-1_500_000n), '-1.5');
});

test('happy path: signs exactly the plan that was shown, once, and waits on the right API', async () => {
  const { r, calls } = await run();
  assert.equal(r.status, 'applied');
  assert.equal(r.hash, OPHASH);
  assert.equal(calls.sent.length, 1);
  const op = calls.sent[0];
  assert.equal(op.destination, NET.contract);
  assert.equal(op.amount, '1000000');
  assert.equal(op.parameters.entrypoint, 'split');
  assert.deepEqual(op.parameters.value.map(v => v.args[0].prim), ['Left', 'Right']);
  assert.deepEqual(calls.waited, [[NET.api, OPHASH]]);
});

test('the garden, the pot or the split changing after the dialog opened sends nothing', async () => {
  const moved = garden(); moved[0].addr = 'tz1VSUr8wwNhLAzempoch5d6hLRiTh8Cjcjb';
  for (const args of [{ creators: moved }, { potText: '2' }, { percents: [70, 30] }]) {
    const { r, calls } = await run({}, args);
    assert.equal(r.status, 'changed', JSON.stringify(Object.keys(args)));
    assert.equal(calls.sent.length, 0);
  }
});

test('a recipient that stopped being ready, or a bad pot: refused, nothing sent', async () => {
  const c = garden(); c[1]._err = 'duplicate';
  const a = await run({}, { creators: c });
  assert.equal(a.r.status, 'refused');
  const b = await run({}, { potText: 'abc' });
  assert.equal(b.r.status, 'refused');
  assert.equal(a.calls.sent.length + b.calls.sent.length, 0);
});

test('not enough balance, or an unreadable one: no send', async () => {
  const low = await run({ getBalance: async () => 500_000n });
  assert.equal(low.r.status, 'funds');
  assert.ok(low.r.check.short > 0n);
  const unknown = await run({ getBalance: async () => null });
  assert.equal(unknown.r.status, 'funds');
  assert.equal(unknown.r.check.unknown, true);
  assert.equal(low.calls.sent.length + unknown.calls.sent.length, 0);
});

test('the wallet rejecting is a cancel, not an error', async () => {
  for (const e of [{ errorType: 'ABORTED_ERROR' }, new Error('user rejected the request'), new Error('Denied by user')]) {
    const { r } = await run({ sendOperation: async () => { throw e; } });
    assert.equal(r.status, 'cancelled');
  }
});

test('a refusal the wallet makes before sending is an error; no hash back is unknown; nothing is waited on', async () => {
  const a = await run({ sendOperation: async () => { throw new Error('PARAMETERS_INVALID_ERROR'); } });
  assert.equal(a.r.status, 'error');
  const b = await run({ sendOperation: async () => '' });
  assert.equal(b.r.status, 'unknown');   // security review SX-01, 24 Dec 2026: it was "error", which re-enabled sending
  assert.equal(a.calls.waited.length + b.calls.waited.length, 0);
});

test('SX-01: an error after the wallet was asked is "unknown" unless it says it refused before sending', async () => {
  // may have reached the network: never "nothing was sent"
  for (const e of [new Error('connection lost'), new Error('Failed to fetch'), { errorType: 'BROADCAST_ERROR' }, { errorType: 'UNKNOWN_ERROR' }, null, undefined, 'boom']) {
    const { r } = await run({ sendOperation: async () => { throw e; } });
    assert.equal(r.status, 'unknown', String(e && (e.message || e.errorType) || e));
  }
  // said for certain to be before broadcasting: nothing was sent
  const wrongNet = Object.assign(new Error('the wallet is connected to a different network'), { code: 'WRONG_NETWORK' });
  for (const e of [{ errorType: 'TRANSACTION_INVALID_ERROR' }, { errorType: 'NOT_GRANTED_ERROR' }, { errorType: 'NETWORK_NOT_SUPPORTED' }, wrongNet,
    { errors: [{ id: 'proto.alpha.contract.balance_too_low' }] }, { message: 'BAD_RECIPIENT' }, { errors: [{ id: 'gateway_error' }] }]) {
    const { r } = await run({ sendOperation: async () => { throw e; } });
    assert.equal(r.status, 'error', JSON.stringify(e));
  }
});

test('SX-01: beforeSign runs just before the wallet is asked, and onSent gets the hash; neither runs when nothing is signed', async () => {
  const order = [];
  const ok = await run({ beforeSign: () => order.push('begin'), sendOperation: async () => { order.push('sign'); return OPHASH; }, onSent: h => order.push('sent:' + h) });
  assert.equal(ok.r.status, 'applied');
  assert.deepEqual(order, ['begin', 'sign', 'sent:' + OPHASH]);
  // refused before any prompt (garden changed, not enough balance): no record is started
  const began = [];
  await run({ beforeSign: () => began.push(1) }, { shownKey: 'something else' });
  await run({ beforeSign: () => began.push(1), getBalance: async () => 1n });
  assert.equal(began.length, 0);
  // an odd hash is not handed to onSent (it is never stored or linked)
  const seen = [];
  const odd = await run({ sendOperation: async () => '../x', onSent: h => seen.push(h) });
  assert.equal(odd.r.status, 'unknown-hash'); assert.equal(seen.length, 0);
});

test('a wallet that returns something that is not an operation hash is "unknown-hash": sent, but never linked or polled', async () => {
  for (const weird of ['../../account/tz1evil', 'oo?redirect=x', 'javascript:alert(1)', 'not a hash', 'ooHASH']) {
    let signed = 0;
    const { r, calls } = await run({ sendOperation: async () => { signed++; return weird; } });
    assert.equal(signed, 1, weird);                       // it WAS sent: the wallet signed
    assert.equal(r.status, 'unknown-hash', weird);
    assert.equal(r.hash, undefined, weird);               // the odd value is never handed back to be linked
    assert.equal(calls.waited.length, 0, weird);          // and never polled against the indexer
  }
});

test('SX-04: indexer "applied" for the wrong operation is unknown-hash, not success', async () => {
  const { r } = await run({ waitForOperation: async () => ({ state: 'mismatch' }) });
  assert.equal(r.status, 'unknown-hash');
});

test('SX-02: if the active account changed before signing, nothing is sent', async () => {
  const e = Object.assign(new Error('the active wallet account changed'), { code: 'ACCOUNT_CHANGED' });
  const { r, calls } = await run({ sendOperation: async () => { throw e; } });
  assert.equal(r.status, 'error');
  assert.equal(calls.waited.length, 0);
});

test('a failed operation is "failed" with its hash, and a timeout is "timeout" with its hash', async () => {
  const f = await run({ waitForOperation: async () => ({ state: 'failed', status: 'failed', reason: 'SUM_MISMATCH' }) });
  assert.equal(f.r.status, 'failed');
  assert.equal(f.r.hash, OPHASH);
  const t = await run({ waitForOperation: async () => ({ state: 'timeout' }) });
  assert.equal(t.r.status, 'timeout');
  assert.equal(t.r.hash, OPHASH);
  assert.equal(t.calls.sent.length, 1);
});

test('a builder that produces the wrong operation is stopped before the wallet, every way it can be wrong', async () => {
  const { splitOperation } = await import('../js/micheline.js');
  const faults = {
    'one share moved': op => { op.parameters.value[0].args[1].int = String(BigInt(op.parameters.value[0].args[1].int) + 1n); op.parameters.value[1].args[1].int = String(BigInt(op.parameters.value[1].args[1].int) - 1n); },
    'a recipient swapped': op => { op.parameters.value[0].args[0].args[0].string = 'tz1VSUr8wwNhLAzempoch5d6hLRiTh8Cjcjb'; },
    'wrong amount attached': op => { op.amount = '999999'; },
    'wrong destination': op => { op.destination = 'KT1BEqzn5Wx8uJrZNvuS9DVHmLvG9td3fDLi'; },
    'wrong entrypoint': op => { op.parameters.entrypoint = 'default'; },
    'a recipient dropped': op => { op.parameters.value.pop(); },
  };
  for (const [name, fault] of Object.entries(faults)) {
    const { calls, deps } = mkDeps();
    const buildOperation = (plan, kt) => { const op = structuredClone(splitOperation(plan, kt)); fault(op); return op; };
    await assert.rejects(
      () => execute({ creators: garden(), percents: [50, 50], potText: POT, shownKey: shown(), net: NET, address: me, deps, buildOperation }),
      /does not match the plan/, name);
    assert.equal(calls.sent.length, 0, name);
  }
});

test('a missing, malformed or disabled contract is refused before anything is built or signed', async () => {
  for (const bad of [{ contract: '' }, { contract: null }, { contract: 'KT1short' }, { contract: TZ }, { contract: '0x' + 'ab'.repeat(20) }, { enabled: false }]) {
    const { calls, deps } = mkDeps();
    const r = await execute({ creators: garden(), percents: [50, 50], potText: POT, shownKey: shown(), net: { ...NET, ...bad }, address: me, deps });
    assert.equal(r.status, 'refused', JSON.stringify(bad));
    assert.equal(calls.sent.length, 0);
  }
  const { calls, deps } = mkDeps();
  assert.equal((await execute({ creators: garden(), percents: [50, 50], potText: POT, shownKey: shown(), net: null, address: me, deps })).status, 'refused');
  assert.equal(calls.sent.length, 0);
});
