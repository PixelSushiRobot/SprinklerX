import test from 'node:test';
import assert from 'node:assert/strict';
import { buildPlan, checkBalance, feeReserveMutez, formatMutez } from '../js/plan.js';
import { routeFor, confirmRows, warnings, addressWarning, destinationNote, balanceView, fundLink, shortNote, shortAddr } from '../js/tezosx.js';
import { toChecksumAddress } from '../js/evm-address.js';
import { NETS, tezosxNet, setTezosxKey, TEZOSX_DEFAULT_KEY } from '../js/config.js';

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
  assert.deepEqual(w, ["[!] Check 0xd8dA…6045: no name was found, and a typo can't be detected."]);
  assert.deepEqual(warnings(planOf(), garden()), ['[!] Check 0xd8dA…6045: no name was found.']);
  assert.ok(warnings(planOf(garden(), [99, 1]), garden()).some(x => /Smallest share/.test(x)));
  const one = [garden()[0]];
  assert.deepEqual(warnings(planOf(one, [100]), one), []);
});

const B58 = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';
const tzAt = i => { const addr = 'tz1' + 'a'.repeat(31) + B58[i % 58] + B58[Math.floor(i / 58)]; return { id: addr, kind: 'tz', addr, name: shortAddr(addr), _loading: false, _err: null }; };
const evmAt = (i, checksummed = false, name) => {
  const addr = toChecksumAddress('0x' + (i + 1).toString(16).padStart(40, 'a'));
  return { id: addr.toLowerCase(), kind: 'evm', addr, name: name || shortAddr(addr), checksummed, _loading: false, _err: null };
};
const many = (n, f) => Array.from({ length: n }, (_, i) => f(i));
const evenPlan = cs => planOf(cs, cs.map(() => 100 / cs.length), '100');
const warnOf = cs => warnings(evenPlan(cs), cs);

test('warnings: unnamed and unchecksummed creators share one line', () => {
  assert.deepEqual(warnOf([...many(40, tzAt), ...many(40, i => evmAt(i))]),
    ["[!] No name was found for 80 creators. Check their addresses. 40 of them are EVM addresses where a typo can't be detected."]);
  assert.deepEqual(warnOf([tzAt(0), evmAt(0)]),
    ["[!] No name was found for 2 creators. Check their addresses. 1 of them is an EVM address where a typo can't be detected."]);
  assert.deepEqual(warnOf([tzAt(0), evmAt(0, true)]), ['[!] No name was found for 2 creators. Check their addresses.']);
  assert.deepEqual(warnOf(many(3, i => evmAt(i))),
    ["[!] No name was found for 3 creators, and typos in their EVM addresses can't be detected. Check each address."]);
  assert.deepEqual(warnOf([tzAt(0), evmAt(0, false, 'bob.eth')]),
    [`[!] Check ${shortAddr(tzAt(0).addr)}: no name was found. 1 named EVM address also can't be checked for typos.`]);
  assert.deepEqual(warnOf([tzAt(0), tzAt(1), evmAt(0), evmAt(1, false, 'bob.eth'), evmAt(2, false, 'cy.eth')]),
    ["[!] No name was found for 3 creators. Check their addresses. 1 of them is an EVM address where a typo can't be detected. 2 named EVM addresses also can't be checked for typos."]);
  assert.deepEqual(warnOf([evmAt(0, false, 'bob.eth'), evmAt(1, false, 'cy.eth')]),
    ["[!] 2 EVM addresses can't be checked for typos. Check them before sending."]);
  assert.deepEqual(warnOf([evmAt(0, false, 'bob.eth')]), ["[!] 1 EVM address can't be checked for typos. Check it before sending."]);
  assert.equal(addressWarning([tzAt(0), tzAt(1)]), '[!] No name was found for 2 creators. Check their addresses.');
  assert.equal(addressWarning([]), '');
});

test('destinationNote names the Tezos X network for tz recipients, and is silent when every recipient is 0x', () => {
  const mixed = destinationNote(planOf());
  assert.equal(mixed, 'The Tezos creator will receive this XTZ in their account on Tezos X Mainnet.');
  const two = evenPlan([tzAt(0), tzAt(1), evmAt(0)]);
  assert.equal(destinationNote(two), 'Tezos creators will receive this XTZ in their accounts on Tezos X Mainnet.');
  const evmOnly = [{ id: 'b', kind: 'evm', addr: EVM, name: 'vitalik.eth', _loading: false, _err: null }];
  assert.equal(destinationNote(planOf(evmOnly, [100])), '');
  try {
    setTezosxKey('etherlink-shadownet');
    assert.equal(destinationNote(two), 'Tezos creators will receive this XTZ in their accounts on Tezos X Shadownet, not Tezos Mainnet.');
    assert.equal(destinationNote(planOf()), 'The Tezos creator will receive this XTZ in their account on Tezos X Shadownet, not Tezos Mainnet.');
  } finally {
    setTezosxKey(TEZOSX_DEFAULT_KEY);
  }
  assert.equal(tezosxNet().label, 'Tezos X Mainnet');
});

test('balanceView shows just the balance, short or not; unknown offers a retry (owner, 23 Dec 2026)', () => {
  const plan = planOf();
  assert.deepEqual(balanceView(checkBalance(10_000_000n, plan)), { text: '10 XTZ' });
  assert.deepEqual(balanceView(checkBalance(1_000n, plan)), { text: '0.001 XTZ', short: true });   // no "needs", no link
  const unknown = balanceView(checkBalance(null, plan));
  assert.equal(unknown.retry, true);
  assert.equal(unknown.text, 'unavailable');
});

const noteText = v => v.before + (v.link ? v.link.linkText : '') + v.after;

test('fundLink: a tz account is sent to the bridge, a 0x account to the faucet, else whichever exists (23 Dec 2026)', () => {
  const ES = NETS['etherlink-shadownet'];
  assert.deepEqual(fundLink(ES, 'tezos'), { href: ES.bridge, linkText: 'bridge' });
  assert.deepEqual(fundLink(ES, 'evm'), { href: ES.faucet, linkText: 'faucet' });
  // Previewnet has only a faucet: both kinds get it, as before
  assert.equal(fundLink(NET, 'tezos').href, NET.faucet);
  assert.equal(fundLink(NET, 'evm').href, NET.faucet);
  assert.equal(fundLink({ bridge: 'b' }, 'evm').href, 'b');   // an EVM wallet falls back to the bridge
  assert.equal(fundLink({ label: 'X' }, 'tezos'), null);      // neither: no link at all
});

test('shortNote says what the send needs, then where to get more; the tab hint only for a tz account sent to a bridge', () => {
  const ES = NETS['etherlink-shadownet'], need = 90_030_000n;
  const tz = shortNote(ES, 'tezos', need);
  assert.equal(tz.link.href, ES.bridge);
  assert.equal(noteText(tz), "This send needs about 90.03 XTZ in this tz account. Add test XTZ with the bridge (Michelson tab). Your wallet's EVM balance doesn't count here.");
  const evm = shortNote(ES, 'evm', need);
  assert.equal(evm.link.href, ES.faucet);
  assert.equal(noteText(evm), 'This send needs about 90.03 XTZ. Get test XTZ from the faucet.');
  assert.equal(noteText(shortNote(NET, 'tezos', need)), 'This send needs about 90.03 XTZ. Get test XTZ from the faucet.');
  assert.equal(noteText(shortNote({ label: 'X', bridge: 'b', testnet: true }, 'evm', need)), 'This send needs about 90.03 XTZ. Get test XTZ from the bridge.');   // no tz wording for an EVM wallet
  const none = shortNote({ label: 'X' }, 'tezos', need);
  assert.equal(none.link, null);
  assert.equal(noteText(none), 'This send needs about 90.03 XTZ.');
  // on mainnet the tez is real: the bridge is offered, and nothing says "test" (24 Dec 2026)
  const main = noteText(shortNote(NETS.etherlink, 'tezos', need));
  assert.equal(main, "This send needs about 90.03 XTZ in this tz account. Add XTZ with the bridge (Michelson tab). Your wallet's EVM balance doesn't count here.");
  assert.equal(noteText(shortNote(NETS.etherlink, 'evm', need)), 'This send needs about 90.03 XTZ. Get XTZ from the bridge.');
  assert.doesNotMatch(main, /test/i);
  // the amount is the check's own `need` (pot plus fee reserve), not the pot
  const plan = planOf(), c = checkBalance(1_000n, plan);
  assert.match(noteText(shortNote(NET, 'tezos', c.need)), new RegExp('about ' + formatMutez(c.need).replace('.', '\\.') + ' XTZ'));
});

test('balanceView is one short line: no sentence, and never a number it did not read', () => {
  const plan = planOf();
  for (const b of [0n, 1n, 1_000n, 10_000_000n, 2n ** 62n]) {
    const v = balanceView(checkBalance(b, plan), NET);
    assert.ok(v.text.length < 40, v.text);
    assert.doesNotMatch(v.text, /\.\s|needs|including fees|Not enough/);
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
  const strings = [destinationNote(plan), ...warnings(plan, garden()), balanceView(checkBalance(1n, plan), NET).text, balanceView(checkBalance(null, plan), NET).text, noteText(shortNote(NETS['etherlink-shadownet'], 'tezos', 1n)), noteText(shortNote(NET, 'evm', 1n)), NET.label];
  for (const s of strings) assert.doesNotMatch(s, /metamask|temple|kukai|umami|ledger/i, s);
});

test('routeFor passes who pays: an EVM wallet sends even an all-tz garden through Tezos X', () => {
  const tz = { kind: 'tz', addr: 'tz1burnburnburnburnburnburnburjAYjjX', name: 'a' };
  assert.equal(routeFor([tz], NET, 'evm').route, 'tezosx');
  assert.equal(routeFor([tz], NET, 'tezos').route, 'l1');
});
