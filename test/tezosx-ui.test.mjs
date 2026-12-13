import test from 'node:test';
import assert from 'node:assert/strict';
import { buildPlan, checkBalance, feeReserveMutez } from '../js/plan.js';
import { routeFor, confirmRows, warnings, destinationNote, balanceView, shortAddr } from '../js/tezosx.js';
import { NETS } from '../js/config.js';

const NET = { ...NETS.previewnet };
const EVM = '0xd8dA6BF26964aF9D7eEd9e03E53415D37aA96045';
const TZ = 'tz1burnburnburnburnburnburnburjAYjjX';
const garden = () => [
  { id: 'a', kind: 'tz', addr: TZ, name: 'alice', _loading: false, _err: null },
  { id: 'b', kind: 'evm', addr: EVM, name: shortAddr(EVM), checksummed: true, _loading: false, _err: null },
];
const planOf = (cs = garden(), pc = [50, 50], pot = '1') => buildPlan(cs, pc, pot).plan;

test('routeFor: all tz is L1, any 0x is Tezos X, and a KT1 with 0x is refused', () => {
  const tz = { kind: 'tz', addr: TZ, name: 'a' }, evm = { kind: 'evm', addr: EVM, name: 'b' };
  assert.equal(routeFor([tz], NET).route, 'l1');
  assert.equal(routeFor([tz, evm], NET).route, 'tezosx');
  assert.equal(routeFor([evm], { ...NET, enabled: false }).route, null);
  assert.equal(routeFor([evm], { ...NET, contract: null }).route, null);
  assert.equal(routeFor([evm, { kind: 'tz', addr: 'KT18oDJJKXMKhfE1bSuAPGp92pYcwVDiqsPw', name: 'dao' }], NET).route, null);
});

test('confirmRows carries plain data, never markup', () => {
  const rows = confirmRows(planOf());
  assert.deepEqual(rows.map(r => r.amount), ['0.5', '0.5']);
  assert.deepEqual(rows.map(r => r.kind), ['tz', 'evm']);
});

test('warnings: unnamed recipients, an unchecksummed 0x, tiny shares, and none when all is well', () => {
  const cs = garden(); cs[1].checksummed = false;
  const w = warnings(planOf(cs), cs);
  assert.ok(w.some(x => /no name/.test(x)));
  assert.ok(w.some(x => /single letter case/.test(x)));
  assert.ok(warnings(planOf(garden(), [99, 1]), garden()).some(x => /smallest share/.test(x)));
  const one = [garden()[0]];
  assert.deepEqual(warnings(planOf(one, [100]), one), []);
});

test('destinationNote says the tz recipients are paid on Tezos X, not on L1', () => {
  const note = destinationNote(planOf());
  assert.match(note, /Tezos X/);
  assert.match(note, /not on Tezos L1/);
});

test('balanceView: ok, short with a faucet link, unknown with a retry', () => {
  const plan = planOf();
  const ok = balanceView(checkBalance(10_000_000n, plan), NET);
  assert.deepEqual(ok, { text: '10 XTZ' });                      // just the balance, no explanation
  const short = balanceView(checkBalance(1_000n, plan), NET);
  assert.equal(short.href, NET.faucet);
  assert.match(short.text, /^0\.001 XTZ · needs about /);
  assert.equal(short.linkText, 'faucet');
  const unknown = balanceView(checkBalance(null, plan), NET);
  assert.equal(unknown.retry, true);
  assert.equal(unknown.text, 'unavailable');
  assert.equal(unknown.href, undefined);
});

test('balanceView is one short line: no sentence, and never a number it did not read', () => {
  const plan = planOf();
  for (const b of [0n, 1n, 1_000n, 10_000_000n, 2n ** 62n]) {
    const v = balanceView(checkBalance(b, plan), NET);
    assert.ok(v.text.length < 40, v.text);
    assert.doesNotMatch(v.text, /\.\s|This needs|including fees|Not enough/);
  }
  assert.doesNotMatch(balanceView(checkBalance(null, plan), NET).text, /\d/);   // unreadable shows no digits at all
  assert.match(balanceView(checkBalance(0n, plan), NET).text, /^0 XTZ/);          // a real zero is shown as zero
});

test('checkBalance: the pot plus the fee reserve is the line, exactly', () => {
  const plan = planOf();
  const need = plan.potMutez + feeReserveMutez(1, 1);
  assert.equal(checkBalance(need, plan).ok, true);
  assert.equal(checkBalance(need - 1n, plan).ok, false);
  assert.equal(checkBalance(need - 1n, plan).short, 1n);
});

test('no wallet brand names in any user-facing string from this module', () => {
  const plan = planOf();
  const strings = [destinationNote(plan), ...warnings(plan, garden()), balanceView(checkBalance(1n, plan), NET).text, balanceView(checkBalance(null, plan), NET).text, NET.label];
  for (const s of strings) assert.doesNotMatch(s, /metamask|temple|kukai|umami|ledger/i, s);
});

test('routeFor passes who pays: an EVM wallet sends even an all-tz garden through Tezos X', () => {
  const tz = { kind: 'tz', addr: 'tz1burnburnburnburnburnburnburjAYjjX', name: 'a' };
  assert.equal(routeFor([tz], NET, 'evm').route, 'tezosx');
  assert.equal(routeFor([tz], NET, 'tezos').route, 'l1');
});
