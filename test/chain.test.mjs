import test from 'node:test';
import assert from 'node:assert/strict';
import { buildPlan } from '../js/plan.js';
import { NETS } from '../js/config.js';
import { splitOperation } from '../js/micheline.js';
import { getBalanceMutez, summarizeOperation, waitForOperation, isOperationHash, verifyTezosSplit, verifyL1Batch } from '../js/chain.js';

const ME = 'tz1hkhDoYWckAWhNyvjkvVojZ2w4fwvdeeyi';
const KT = NETS.previewnet.contract;
const ready = c => ({ ...c, _loading: false, _err: null, id: c.addr, name: c.addr });
const samplePlan = () => buildPlan([
  ready({ kind: 'tz', addr: 'tz1burnburnburnburnburnburnburjAYjjX' }),
  ready({ kind: 'evm', addr: '0xd8dA6BF26964aF9D7eEd9e03E53415D37aA96045' }),
], [50, 50], '1').plan;
const splitItems = (plan, payer = ME) => [{
  type: 'transaction', status: 'applied',
  sender: { address: payer },
  target: { address: KT },
  amount: plan.potMutez.toString(),
  parameter: { entrypoint: 'split', value: splitOperation(plan, KT).parameters.value },
}];

test('isOperationHash: a real operation hash passes, and nothing that could redirect a link does', () => {
  // real hashes from Previewnet (docs/TEZOSX_SPIKES.md)
  for (const h of ['ooZbr31yfEfXrejpDUMbsy9qQGXqX82G7Hrhu2FQSGYx1x9Y7Yy', 'opNDjWu1oGZ8XHcgi8gSB5hjA1YLrdkumrPk1UmCCE4aq4iFjCc', 'onon9QdSonwftpAU2UyRCqRwWrtyvhaat2a3JU1aA2WJNHn46NA']) {
    assert.equal(isOperationHash(h), true, h);
  }
  const good = 'ooZbr31yfEfXrejpDUMbsy9qQGXqX82G7Hrhu2FQSGYx1x9Y7Yy';
  for (const bad of [
    '', 'o', good.slice(0, -1), good + 'a', 'x' + good.slice(1), good.replace('Z', '/'), good.replace('Z', '?'), good.replace('Z', '#'),
    good.replace('Z', '.'), '../' + good, good + '/../../x', good + '?a=b', good + '#x', ' ' + good, good + '\n', 'javascript:alert(1)',
    'oo' + '0'.repeat(49), 'oo' + 'O'.repeat(49), 'oo' + 'I'.repeat(49), 'oo' + 'l'.repeat(49),   // 0, O, I, l are not base58
    null, undefined, 5, {}, [good], true,
  ]) assert.equal(isOperationHash(bad), false, JSON.stringify(bad));
});

const ok = body => ({ ok: true, status: 200, json: async () => body });
const bad = status => ({ ok: false, status, json: async () => ({}) });
const noSleep = async () => {};

test('getBalanceMutez: reads a balance as BigInt mutez', async () => {
  assert.equal(await getBalanceMutez('rpc', 'tz1x', { fetchFn: async () => ok('433746'), sleep: noSleep }), 433746n);
  assert.equal(await getBalanceMutez('rpc', 'tz1x', { fetchFn: async () => ok('0'), sleep: noSleep }), 0n);
  assert.equal(await getBalanceMutez('rpc', 'tz1x', { fetchFn: async () => ok('9007199254740993'), sleep: noSleep }), 9007199254740993n);   // above 2^53, exact
});

test('getBalanceMutez: asks the right URL and encodes the address', async () => {
  let url; await getBalanceMutez('https://rpc', 'tz1/odd', { fetchFn: async u => { url = u; return ok('1'); }, sleep: noSleep });
  assert.equal(url, 'https://rpc/chains/main/blocks/head/context/contracts/tz1%2Fodd/balance');
});

test('getBalanceMutez: retries a blip, and gives null (never a guess) when it cannot read', async () => {
  let n = 0;
  assert.equal(await getBalanceMutez('rpc', 'a', { fetchFn: async () => (++n < 3 ? bad(503) : ok('7')), sleep: noSleep }), 7n);
  assert.equal(n, 3);
  assert.equal(await getBalanceMutez('rpc', 'a', { fetchFn: async () => bad(503), sleep: noSleep }), null);
  assert.equal(await getBalanceMutez('rpc', 'a', { fetchFn: async () => { throw new Error('offline'); }, sleep: noSleep }), null);
  assert.equal(await getBalanceMutez('rpc', 'a', { fetchFn: async () => ok({ error: 'x' }), sleep: noSleep }), null);
  assert.equal(await getBalanceMutez('rpc', 'a', { fetchFn: async () => ok('-5'), sleep: noSleep }), null);
  assert.equal(await getBalanceMutez('rpc', 'a', { fetchFn: async () => ok('1.5'), sleep: noSleep }), null);
});

test('summarizeOperation: applied only if every operation in the group is', () => {
  assert.deepEqual(summarizeOperation([{ status: 'applied' }, { status: 'applied' }]), { state: 'applied' });
  assert.equal(summarizeOperation([{ status: 'applied' }, { status: 'failed', errors: [{ type: 'oops' }] }]).state, 'failed');
  assert.equal(summarizeOperation([{ status: 'applied' }, { status: 'failed', errors: [{ type: 'oops' }] }]).reason, 'oops');
  for (const s of ['backtracked', 'skipped', 'failed']) assert.equal(summarizeOperation([{ status: s }]).state, 'failed', s);
});

test('summarizeOperation: nothing yet, or garbage, is pending, never applied', () => {
  for (const x of [[], null, undefined, {}, 'x', [null], [{}], [{ status: 'applied' }, null], [{ status: 'applied' }, {}]]) {
    assert.equal(summarizeOperation(x).state === 'applied', false, JSON.stringify(x));
  }
  assert.equal(summarizeOperation([]).state, 'pending');
});

test('waitForOperation: polls until applied', async () => {
  let n = 0;
  const r = await waitForOperation('api', 'oo1', { fetchFn: async () => (++n < 3 ? bad(404) : ok([{ status: 'applied' }])), sleep: noSleep, everyMs: 1 });
  assert.equal(r.state, 'applied');
  assert.equal(n, 3);
});

test('waitForOperation: a failed operation ends the wait with the reason', async () => {
  const r = await waitForOperation('api', 'oo1', { fetchFn: async () => ok([{ status: 'failed', errors: [{ type: 'SUM_MISMATCH' }] }]), sleep: noSleep });
  assert.equal(r.state, 'failed');
  assert.equal(r.reason, 'SUM_MISMATCH');
});

test('waitForOperation: survives an indexer error and then succeeds', async () => {
  let n = 0;
  const r = await waitForOperation('api', 'oo1', { fetchFn: async () => { if (++n === 1) throw new Error('boom'); return ok([{ status: 'applied' }]); }, sleep: noSleep });
  assert.equal(r.state, 'applied');
});

test('waitForOperation: times out as "timeout", not as a failure', async () => {
  let t = 0;
  const r = await waitForOperation('api', 'oo1', { fetchFn: async () => bad(404), sleep: async () => { t += 3000; }, now: () => t, timeoutMs: 9000, everyMs: 3000 });
  assert.equal(r.state, 'timeout');
});

test('waitForOperation: asks the right URL', async () => {
  let url; await waitForOperation('https://api/v1', 'oo/1', { fetchFn: async u => { url = u; return ok([{ status: 'applied' }]); }, sleep: noSleep });
  assert.equal(url, 'https://api/v1/operations/oo%2F1');
});

test('SX-04: verifyTezosSplit and verifyL1Batch tie applied status to this payment', () => {
  const plan = samplePlan();
  const good = splitItems(plan);
  assert.equal(verifyTezosSplit(good, { payer: ME, contract: KT, plan }), true);
  assert.equal(verifyTezosSplit([{ status: 'applied', type: 'transaction', amount: 1 }], { payer: ME, contract: KT, plan }), false);
  const wrongPayer = splitItems(plan, 'tz1VSUr8wwNhLAzempoch5d6hLRiTh8Cjcjb');
  assert.equal(verifyTezosSplit(wrongPayer, { payer: ME, contract: KT, plan }), false);
  const recips = plan.recipients.map(r => ({ addr: r.addr, mutez: r.mutez }));
  const l1 = recips.map(r => ({ type: 'transaction', status: 'applied', sender: { address: ME }, target: { address: r.addr }, amount: r.mutez.toString() }));
  assert.equal(verifyL1Batch(l1, { payer: ME, recipients: recips }), true);
  assert.equal(verifyL1Batch(l1.slice(0, 1), { payer: ME, recipients: recips }), false);
});

test('SX-04: waitForOperation returns mismatch when applied ops are not this send', async () => {
  const plan = samplePlan();
  const r = await waitForOperation('api', 'oo1', {
    fetchFn: async () => ok([{ status: 'applied', type: 'transaction' }]),
    sleep: noSleep,
    expect: { payer: ME, contract: KT, plan },
  });
  assert.equal(r.state, 'mismatch');
  const okR = await waitForOperation('api', 'oo1', {
    fetchFn: async () => ok(splitItems(plan)),
    sleep: noSleep,
    expect: { payer: ME, contract: KT, plan },
  });
  assert.equal(okR.state, 'applied');
});
