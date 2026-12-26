import test from 'node:test';
import assert from 'node:assert/strict';
import { buildPlan, MAX_RECIPIENTS, validateRecipient } from '../js/plan.js';
import { makeCreator, creators, clearCreators, setMethod, computeSplit } from '../js/state.js';

const rnd = n => Math.floor(Math.random() * n);
const B58 = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';
const tzAddr = i => {
  let x = i, tail = '';
  for (let k = 0; k < 6; k++) { tail = B58[x % B58.length] + tail; x = Math.floor(x / B58.length); }
  return 'tz1burnburnburnburnburnburnbur' + tail;
};
const mk = (n, over = {}) => Array.from({ length: n }, (_, i) => ({
  id: 'c' + i, kind: 'tz', addr: tzAddr(i), name: 'n' + i, _loading: false, _err: null, ...over,
}));

test('buildPlan: a frozen plan whose amounts sum to the pot', () => {
  const { plan, error } = buildPlan(mk(3), [50, 30, 20], '90');
  assert.equal(error, undefined);
  assert.equal(plan.potMutez, 90_000_000n);
  assert.deepEqual(plan.recipients.map(r => r.mutez), [45_000_000n, 27_000_000n, 18_000_000n]);
  assert.equal(plan.recipients.reduce((a, r) => a + r.mutez, 0n), plan.potMutez);
  assert.ok(Object.isFrozen(plan) && Object.isFrozen(plan.recipients) && Object.isFrozen(plan.recipients[0]));
  assert.throws(() => { 'use strict'; plan.recipients[0].mutez = 1n; }, TypeError);
  assert.throws(() => { 'use strict'; plan.recipients.push({}); }, TypeError);
});

test('buildPlan: changing the creators afterwards does not change the plan', () => {
  const cs = mk(2);
  const { plan } = buildPlan(cs, [60, 40], '10');
  cs[0].addr = 'tz1attacker'; cs[0].name = 'changed';
  assert.notEqual(plan.recipients[0].addr, cs[0].addr);
  assert.equal(plan.recipients[0].name, 'n0');
});

test('buildPlan: keeps each creator\'s kind, defaulting to tz', () => {
  const cs = mk(2); cs[1].kind = 'evm'; cs[1].addr = GOOD; delete cs[0].kind;
  assert.deepEqual(buildPlan(cs, [50, 50], '1').plan.recipients.map(r => r.kind), ['tz', 'evm']);
});

const GOOD = '0xd8dA6BF26964aF9D7eEd9e03E53415D37aA96045';

test('SX-06: validateRecipient rejects the zero address and accepts canonical 0x', () => {
  assert.equal(validateRecipient('evm', '0x' + '0'.repeat(40)).ok, false);
  assert.equal(validateRecipient('evm', GOOD).addr, GOOD);
});

test('SX-06: buildPlan refuses a synthetic zero 0x and duplicate recipients after canonicalization', () => {
  const cs = mk(2);
  cs[1].kind = 'evm';
  cs[1].addr = '0x' + '0'.repeat(40);
  cs[1]._loading = false;
  assert.equal(buildPlan(cs, [50, 50], '1').error.code, 'bad-recipient');
  cs[1].addr = GOOD;
  cs[0].kind = 'evm';
  cs[0].addr = GOOD.toLowerCase();
  assert.equal(buildPlan(cs, [50, 50], '1').error.code, 'duplicate-recipient');
});

test('buildPlan: refuses with a code instead of building a half-valid plan', () => {
  const code = r => r.error && r.error.code;
  assert.equal(code(buildPlan([], [], '10')), 'no-recipients');
  assert.equal(code(buildPlan(mk(101), Array(101).fill(1), '1000')), 'too-many');
  assert.equal(code(buildPlan(mk(2, { _loading: true }), [50, 50], '10')), 'not-ready');
  assert.equal(code(buildPlan(mk(2, { _err: 'not found' }), [50, 50], '10')), 'not-ready');
  assert.equal(code(buildPlan(mk(2, { addr: null }), [50, 50], '10')), 'not-ready');
  assert.equal(code(buildPlan(mk(2), [50, 50], 'abc')), 'pot');
  assert.equal(code(buildPlan(mk(2), [50, 50], '0')), 'pot');
  assert.throws(() => buildPlan(mk(2), [100], '10'), /must match/);
});

test('buildPlan: a pot too small to give everyone 1 mutez is refused (the contract rejects zero amounts)', () => {
  assert.equal(buildPlan(mk(3), [34, 33, 33], '0.000002').error.code, 'pot-too-small');
  assert.ok(buildPlan(mk(3), [34, 33, 33], '0.000003').plan);
  assert.equal(MAX_RECIPIENTS, 80);
  assert.equal(buildPlan(mk(81), Array(81).fill(100 / 81), '10').error.code, 'too-many');
});

test('integration: real creators and computeSplit() for every method, 1 to 80 recipients', () => {
  for (const method of ['equal', 'boss', 'tree', 'ants']) {
    for (const n of [1, 2, 3, 9, 12, 13, 50, 80]) {
      clearCreators(); setMethod(method);
      for (let i = 0; i < n; i++) {
        const c = makeCreator(tzAddr(i));
        c.id = 'id' + i; c.activity = 3 + rnd(98); c.received = 3 + rnd(98); c._loading = false;
        creators.push(c);
      }
      const { plan, error } = buildPlan(creators, computeSplit(), '90');
      assert.equal(error, undefined, `${method} ${n}`);
      assert.equal(plan.recipients.length, n);
      assert.equal(plan.recipients.reduce((a, r) => a + r.mutez, 0n), 90_000_000n, `${method} ${n}`);
      assert.ok(plan.recipients.every(r => r.mutez > 0n && r.kind === 'tz'));
    }
  }
  clearCreators(); setMethod('equal');
});
