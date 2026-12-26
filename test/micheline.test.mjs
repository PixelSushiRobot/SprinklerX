import test from 'node:test';
import assert from 'node:assert/strict';
import { packDataBytes } from '@taquito/michel-codec';
import { splitParameter, splitOperation, readSplitParameter, assertOperationMatchesPlan, ENTRYPOINT } from '../js/micheline.js';
import { buildPlan } from '../js/plan.js';
import { base58CheckEncode } from '../js/base58check.js';

const KT = 'KT1PBUVW5Q1gSYHrGSoniYaAGy1BLoULZcyK';
// the parameter type, as contracts/sprinkler_tz.tz declares it: list (pair (or (address %tz) (string %evm)) mutez)
// (written as JSON: packDataBytes does not accept the result of Parser.parseMichelineExpression)
const TYPE = {
  prim: 'list',
  args: [{
    prim: 'pair',
    args: [{ prim: 'or', args: [{ prim: 'address', annots: ['%tz'] }, { prim: 'string', annots: ['%evm'] }] }, { prim: 'mutez' }],
  }],
};

const EVM = '0xd8dA6BF26964aF9D7eEd9e03E53415D37aA96045';
const evmAddr = i => '0x' + (i + 1).toString(16).padStart(40, '0');
const tzAt = async i => {
  const pkh = new Uint8Array(20);
  new DataView(pkh.buffer).setUint32(0, i + 1, false);
  pkh[4] = (i * 11) & 0xff;
  return base58CheckEncode(new Uint8Array([6, 161, 159, ...pkh]));
};
const TZ1 = 'tz1burnburnburnburnburnburnburjAYjjX';
const TZ2 = 'tz1VSUr8wwNhLAzempoch5d6hLRiTh8Cjcjb';
const garden = () => [
  { id: 'a', kind: 'tz', addr: TZ1, name: 'a', _loading: false, _err: null },
  { id: 'b', kind: 'evm', addr: EVM, name: 'b', _loading: false, _err: null },
  { id: 'c', kind: 'tz', addr: TZ2, name: 'c', _loading: false, _err: null },
];
const plan = () => buildPlan(garden(), [50, 30, 20], '1').plan;
const clone = o => JSON.parse(JSON.stringify(o));

test('splitParameter has the shape the deployed contract was tested with', () => {
  const v = splitParameter(plan());
  assert.deepEqual(v[0], { prim: 'Pair', args: [{ prim: 'Left', args: [{ string: TZ1 }] }, { int: '500000' }] });
  assert.deepEqual(v[1], { prim: 'Pair', args: [{ prim: 'Right', args: [{ string: EVM }] }, { int: '300000' }] });
  assert.deepEqual(v[2], { prim: 'Pair', args: [{ prim: 'Left', args: [{ string: TZ2 }] }, { int: '200000' }] });
});

/* Taquito's packDataBytes is NOT a strict type checker: it also packs a string where mutez
   belongs, a negative amount, an int in the string slot and a one-argument Pair. So this only
   catches gross shape errors. The real check is the node's, run against the deployed contract
   by `npm run shape` in contracts/ (which builds the operation with js/plan.js and
   js/micheline.js) and by contracts/test.mjs. */
test('the parameter packs against the declared type (gross shape errors only; see note above)', () => {
  const bytes = packDataBytes(splitParameter(plan()), TYPE).bytes;
  assert.match(bytes, /^05[0-9a-f]+$/);
  // a missing Left/Right wrapper and a Left that holds a non-address do not pack
  assert.throws(() => packDataBytes([{ prim: 'Pair', args: [{ string: TZ1 }, { int: '1' }] }], TYPE));
  assert.throws(() => packDataBytes([{ prim: 'Pair', args: [{ prim: 'Left', args: [{ int: '1' }] }, { int: '1' }] }], TYPE));
});

test('the amounts are emitted as {int}, never {string}, and never negative', () => {
  for (const el of splitParameter(plan())) {
    assert.deepEqual(Object.keys(el.args[1]), ['int']);
    assert.match(el.args[1].int, /^[1-9][0-9]*$/);
  }
});

test('amounts stay exact above 2^53, where a JS number would round', () => {
  const big = { potMutez: 2n ** 62n + 1n, recipients: [{ kind: 'tz', addr: TZ1, mutez: 2n ** 62n + 1n }] };
  const v = splitParameter(big);
  assert.equal(v[0].args[1].int, (2n ** 62n + 1n).toString());
  assert.equal(readSplitParameter(v)[0].mutez, 2n ** 62n + 1n);
  assert.equal(splitOperation(big, KT).amount, (2n ** 62n + 1n).toString());
});

test('splitOperation: one transaction to the contract carrying the whole pot', () => {
  const op = splitOperation(plan(), KT);
  assert.equal(op.kind, 'transaction');
  assert.equal(op.destination, KT);
  assert.equal(op.amount, '1000000');
  assert.equal(op.parameters.entrypoint, ENTRYPOINT);
  assert.equal(ENTRYPOINT, 'split');
  assert.equal(typeof op.amount, 'string');
});

test('readSplitParameter reads back exactly what splitParameter wrote', () => {
  const p = plan();
  assert.deepEqual(readSplitParameter(splitParameter(p)), p.recipients.map(r => ({ kind: r.kind, addr: r.addr, mutez: r.mutez })));
});

test('assertOperationMatchesPlan: passes for the operation built from the plan', () => {
  const p = plan();
  assert.doesNotThrow(() => assertOperationMatchesPlan(splitOperation(p, KT), p, KT));
});

test('assertOperationMatchesPlan: refuses every kind of tampering', () => {
  const p = plan();
  const good = () => clone(splitOperation(p, KT));
  const cases = {
    'shifted one mutez between recipients': op => { op.parameters.value[0].args[1].int = '500001'; op.parameters.value[2].args[1].int = '199999'; },
    'one share changed (sum off)': op => { op.parameters.value[0].args[1].int = '500001'; },
    'recipient address swapped': op => { op.parameters.value[0].args[0].args[0].string = TZ2; },
    'tz recipient flipped to evm': op => { op.parameters.value[0].args[0] = { prim: 'Right', args: [{ string: TZ1 }] }; },
    'recipient added': op => { op.parameters.value.push(clone(op.parameters.value[0])); },
    'recipient removed': op => { op.parameters.value.pop(); },
    'order changed': op => { op.parameters.value.reverse(); },
    'wrong destination': op => { op.destination = 'KT1BEqzn5Wx8uJrZNvuS9DVHmLvG9td3fDLi'; },
    'attached amount is not the pot': op => { op.amount = '999999'; },
    'wrong entrypoint': op => { op.parameters.entrypoint = 'default'; },
    'no parameters': op => { delete op.parameters; },
    'not a transaction': op => { op.kind = 'delegation'; },
  };
  for (const [name, tamper] of Object.entries(cases)) {
    const op = good(); tamper(op);
    assert.throws(() => assertOperationMatchesPlan(op, p, KT), /does not match the plan/, name);
  }
});

test('assertOperationMatchesPlan: refuses a plan whose own shares do not add up to its pot', () => {
  // buildPlan never produces this, so it can only come from a bug or from tampering with the
  // plan object. The operation matches the plan line by line, and is still wrong: the contract
  // would refuse it (SUM_MISMATCH), and this is the check that stops it reaching the wallet.
  const p = plan();
  const broken = { potMutez: p.potMutez, recipients: p.recipients.map((r, i) => (i === 0 ? { ...r, mutez: r.mutez + 1n } : r)) };
  const op = splitOperation(broken, KT);
  assert.equal(op.amount, p.potMutez.toString());
  assert.throws(() => assertOperationMatchesPlan(op, broken, KT), /do not add up to the pot/);
});

test('a 100-recipient plan packs against the contract type and fits the operation size limit', async () => {
  const tzs = await Promise.all(Array.from({ length: 50 }, (_, k) => tzAt(k)));
  const cs = Array.from({ length: 100 }, (_, i) => ({
    id: 'i' + i, kind: i % 2 ? 'evm' : 'tz', addr: i % 2 ? evmAddr(i) : tzs[i / 2], name: 'n', _loading: false, _err: null,
  }));
  // The contract still accepts 100. The app's plan cap is lower, so this packs the list directly.
  const p = { potMutez: 100_000_000n, recipients: cs.map((c, i) => ({ id: c.id, kind: c.kind, addr: c.addr, name: c.name, mutez: 1_000_000n })) };
  assert.equal(p.recipients.length, 100);
  const bytes = packDataBytes(splitParameter(p), TYPE).bytes;
  assert.ok(bytes.length / 2 < 32768, 'under the 32 KB operation limit: ' + bytes.length / 2);
});
