import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash, randomBytes } from 'node:crypto';
import { packDataBytes } from '@taquito/michel-codec';
import { Interface, getAddress } from 'ethers';
import {
  SELECTOR, MAX_EVM_ROUTE_RECIPIENTS, tezosAddressBytes, packSplitParameter, unpackSplitParameter,
  encodeCall, decodeCall, buildEvmSplitTx, assertEvmTxMatchesPlan, toWeiHex,
} from '../js/evmtx.js';
import { NETS } from '../js/config.js';

const NET = NETS.previewnet;
const TYPE = { prim: 'list', args: [{ prim: 'pair', args: [{ prim: 'or', args: [{ prim: 'address', annots: ['%tz'] }, { prim: 'string', annots: ['%evm'] }] }, { prim: 'mutez' }] }] };
const iface = new Interface(['function callMichelson(string,string,bytes) payable']);

/* fresh, valid addresses of every kind, so nothing depends on a hand-copied example */
const B58 = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';
const sha = b => createHash('sha256').update(b).digest();
function b58check(version, payload) {
  const raw = Buffer.concat([Buffer.from(version), payload]);
  const full = Buffer.concat([raw, sha(sha(raw)).subarray(0, 4)]);
  let n = BigInt('0x' + full.toString('hex')), s = '';
  while (n > 0n) { s = B58[Number(n % 58n)] + s; n /= 58n; }
  for (const b of full) { if (b !== 0) break; s = '1' + s; }
  return s;
}
const VER = { tz1: [6, 161, 159], tz2: [6, 161, 161], tz3: [6, 161, 164], KT1: [2, 90, 121] };
const fresh = k => b58check(VER[k], randomBytes(20));
const freshEvm = () => getAddress('0x' + randomBytes(20).toString('hex'));

/* what Taquito packs for the same recipients (the spike's build(), minus ethers) */
const reference = recipients => packDataBytes(recipients.map(r => ({
  prim: 'Pair', args: [r.kind === 'evm' ? { prim: 'Right', args: [{ string: r.addr }] } : { prim: 'Left', args: [{ string: r.addr }] }, { int: String(r.mutez) }],
})), TYPE).bytes.slice(2);
const planOf = recipients => ({ potMutez: recipients.reduce((s, r) => s + r.mutez, 0n), recipients });

test('fresh addresses of each kind start with their prefix', () => {
  for (const k of Object.keys(VER)) assert.ok(fresh(k).startsWith(k), k);
});

test('the selector is keccak256 of callMichelson(string,string,bytes)', () => {
  assert.equal('0x' + SELECTOR, iface.getFunction('callMichelson').selector);
});

test('packing matches Taquito for every address kind and a range of amounts', async () => {
  const amounts = [1n, 63n, 64n, 127n, 128n, 8191n, 8192n, 1_000_000n, 123_456_789_012n, 2n ** 62n];
  for (const m of amounts) {
    const rs = [
      { kind: 'tz', addr: fresh('tz1'), mutez: m }, { kind: 'tz', addr: fresh('tz2'), mutez: m },
      { kind: 'tz', addr: fresh('tz3'), mutez: m }, { kind: 'tz', addr: fresh('KT1'), mutez: m },
      { kind: 'evm', addr: freshEvm(), mutez: m },
    ];
    assert.equal(await packSplitParameter(planOf(rs)), reference(rs), 'amount ' + m);
  }
});

test('packing matches Taquito for random mixed gardens, up to the route cap', async () => {
  for (const n of [1, 2, 7, 33, MAX_EVM_ROUTE_RECIPIENTS]) {
    const rs = Array.from({ length: n }, () => {
      const pick = Math.random();
      return pick < 0.5 ? { kind: 'evm', addr: freshEvm(), mutez: BigInt(1 + Math.floor(Math.random() * 1e9)) }
        : { kind: 'tz', addr: fresh(['tz1', 'tz2', 'tz3', 'KT1'][Math.floor(Math.random() * 4)]), mutez: BigInt(1 + Math.floor(Math.random() * 1e9)) };
    });
    assert.equal(await packSplitParameter(planOf(rs)), reference(rs), n + ' recipients');
  }
});

test('the call data matches ethers, and decodes back', async () => {
  const rs = [{ kind: 'tz', addr: fresh('tz1'), mutez: 1000n }, { kind: 'evm', addr: freshEvm(), mutez: 2000n }];
  const p = await packSplitParameter(planOf(rs));
  const ours = encodeCall(NET.contract, 'split', p);
  assert.equal(ours, iface.encodeFunctionData('callMichelson', [NET.contract, 'split', '0x' + p]));
  assert.deepEqual(decodeCall(ours), { contract: NET.contract, entrypoint: 'split', paramHex: p });
  const [c, e, d] = iface.decodeFunctionData('callMichelson', ours);
  assert.deepEqual([c, e, d], [NET.contract, 'split', '0x' + p]);
});

test('unpacking gives back the kinds, amounts and addresses in order', async () => {
  const rs = [{ kind: 'evm', addr: freshEvm(), mutez: 5n }, { kind: 'tz', addr: fresh('KT1'), mutez: 2n ** 40n }];
  const got = unpackSplitParameter(await packSplitParameter(planOf(rs)));
  assert.equal(got.length, 2);
  assert.deepEqual(got[0], { kind: 'evm', addr: rs[0].addr, mutez: 5n });
  assert.equal(got[1].kind, 'tz'); assert.equal(got[1].mutez, 2n ** 40n);
  assert.equal(got[1].addrHex, Buffer.from(await tezosAddressBytes(rs[1].addr)).toString('hex'));
});

test('a bad tz address is refused, never packed', async () => {
  const good = fresh('tz1');
  const typo = good.slice(0, -1) + (good.endsWith('a') ? 'b' : 'a');
  for (const bad of [typo, 'tz4' + good.slice(3), good.slice(0, -1), '0x' + 'a'.repeat(40), '']) {
    await assert.rejects(() => tezosAddressBytes(bad), undefined, bad);
  }
  await assert.rejects(() => packSplitParameter(planOf([{ kind: 'tz', addr: typo, mutez: 1n }])));
});

test('the transaction goes to the gateway with the pot in wei', async () => {
  const rs = [{ kind: 'tz', addr: fresh('tz1'), mutez: 3000n }, { kind: 'evm', addr: freshEvm(), mutez: 7000n }];
  const plan = planOf(rs);
  const tx = await buildEvmSplitTx(plan, NET);
  assert.deepEqual(Object.keys(tx).sort(), ['data', 'to', 'value']);
  assert.equal(tx.to, NET.evmGateway);
  assert.equal(BigInt(tx.value), 10_000n * 10n ** 12n);
  assert.equal(tx.value, toWeiHex(10_000n));
  await assertEvmTxMatchesPlan(tx, plan, NET);
});

test('80 recipients build on this route, and 81 or none is refused', async () => {
  const eighty = planOf(Array.from({ length: 80 }, () => ({ kind: 'evm', addr: freshEvm(), mutez: 1n })));
  const tx = await buildEvmSplitTx(eighty, NET);
  await assertEvmTxMatchesPlan(tx, eighty, NET);
  assert.equal(MAX_EVM_ROUTE_RECIPIENTS, 80);
  const many = planOf(Array.from({ length: 81 }, () => ({ kind: 'evm', addr: freshEvm(), mutez: 1n })));
  await assert.rejects(() => buildEvmSplitTx(many, NET), /1 to 80/);
  await assert.rejects(() => buildEvmSplitTx(planOf([]), NET), /1 to 80/);
  await assert.rejects(() => buildEvmSplitTx(planOf([{ kind: 'evm', addr: freshEvm(), mutez: 1n }]), NETS.mainnet), /no EVM route/);
});

test('any change between the plan and the transaction is caught before signing', async () => {
  const a = fresh('tz1'), b = freshEvm(), c = fresh('tz2');
  const plan = planOf([{ kind: 'tz', addr: a, mutez: 4000n }, { kind: 'evm', addr: b, mutez: 6000n }]);
  const tx = await buildEvmSplitTx(plan, NET);
  const p = decodeCall(tx.data).paramHex;
  const reb = (over) => ({ ...tx, ...over });
  const withParam = async rs => encodeCall(NET.contract, 'split', await packSplitParameter(planOf(rs)));
  const cases = {
    'wrong gateway': reb({ to: '0xff00000000000000000000000000000000000008' }),
    'value is not the pot': reb({ value: toWeiHex(9999n) }),
    'wrong contract': reb({ data: encodeCall(fresh('KT1'), 'split', p) }),
    'wrong entrypoint': reb({ data: encodeCall(NET.contract, 'default', p) }),
    'recipient count differs': reb({ data: await withParam([{ kind: 'tz', addr: a, mutez: 10000n }]) }),
    'recipient 1 differs': reb({ data: await withParam([{ kind: 'tz', addr: c, mutez: 4000n }, { kind: 'evm', addr: b, mutez: 6000n }]) }),
    'recipient 2 differs': reb({ data: await withParam([{ kind: 'tz', addr: a, mutez: 4000n }, { kind: 'evm', addr: b, mutez: 6001n }]) }),
    'unreadable call': reb({ data: tx.data.slice(0, 50) }),
    'not callMichelson': reb({ data: '0xdeadbeef' + tx.data.slice(10) }),
  };
  for (const [why, bad] of Object.entries(cases)) {
    await assert.rejects(() => assertEvmTxMatchesPlan(bad, plan, NET), new RegExp(why === 'not callMichelson' ? 'unreadable call' : why), why);
  }
  // a 0x with different letter case is a different string to the gateway, so it differs too
  const lower = await withParam([{ kind: 'tz', addr: a, mutez: 4000n }, { kind: 'evm', addr: b.toLowerCase(), mutez: 6000n }]);
  await assert.rejects(() => assertEvmTxMatchesPlan(reb({ data: lower }), plan, NET), /recipient 2 differs/);
});

test('a plan whose shares do not add up is caught', async () => {
  const rs = [{ kind: 'evm', addr: freshEvm(), mutez: 1n }];
  const tx = await buildEvmSplitTx(planOf(rs), NET);
  await assert.rejects(() => assertEvmTxMatchesPlan({ ...tx, value: toWeiHex(2n) }, { potMutez: 2n, recipients: rs }, NET), /shares do not add up/);
});
