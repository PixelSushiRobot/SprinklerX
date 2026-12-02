import { tz, provider } from './lib.mjs';
import utils from '@taquito/utils';
import { randomBytes } from 'crypto';
import fs from 'fs';

const kt = fs.readFileSync('mixed.tz.addr', 'utf8').trim();
const sleep = ms => new Promise(r => setTimeout(r, ms));
const retry = async f => { for (let k = 0; k < 6; k++) { try { return await f(); } catch (e) { await sleep(600 * (k + 1)); } } throw new Error('read failed'); };
const tzBal = a => retry(async () => BigInt(await tz.rpc.getBalance(a)));
const evmBal = a => retry(() => provider.getBalance(a));
const freshTz = () => utils.b58Encode(new Uint8Array(randomBytes(20)), utils.PrefixV2.Ed25519PublicKeyHash);
const freshEvm = () => '0x' + randomBytes(20).toString('hex');
const L = a => ({ prim: 'Left', args: [{ string: a }] });
const R = a => ({ prim: 'Right', args: [{ string: a }] });
const toParam = list => list.map(x => ({ prim: 'Pair', args: [x.evm ? R(x.evm) : L(x.tz), { int: String(x.amt) }] }));

async function readAll(list) {
  const out = [];
  for (const x of list) out.push(x.evm ? await evmBal(x.evm) : await tzBal(x.tz));
  return out;
}
async function run(name, list, pot, expectOk) {
  const before = await readAll(list), kb = await tzBal(kt);
  let ok = false, err = '';
  try {
    const op = await tz.contract.transfer({ to: kt, amount: Number(pot), mutez: true, parameter: { entrypoint: 'default', value: toParam(list) } });
    await op.confirmation(1); ok = true;
  } catch (e) { err = (e.message || '').slice(0, 90) + ' ' + JSON.stringify((e.errors || []).map(x => x.with?.string || x.error_message || x.id)).slice(0, 200); }
  const after = await readAll(list), ka = await tzBal(kt);
  const got = list.map((x, i) => after[i] - before[i]);
  const exact = got.every((g, i) => g === (x => BigInt(ok ? list[i].amt : 0))(0) * (list[i].evm ? 10n ** 12n : 1n));
  console.log(`${name}: ok=${ok} expected=${expectOk} ${ok === expectOk ? 'PASS' : 'FAIL'} | exact=${exact} | contractDelta=${ka - kb}${err ? ' | ' + err : ''}`);
  return ok;
}

// A: 2 tz + 2 evm, exact split of 400000 mutez
await run('A mixed 2tz+2evm', [{ tz: freshTz(), amt: 100000 }, { evm: freshEvm(), amt: 100000 }, { tz: freshTz(), amt: 100000 }, { evm: freshEvm(), amt: 100000 }], 400000n, true);
// B: one 0x recipient is a contract with no receive() -> whole op must revert, tz recipients must get nothing
const NO_RECEIVE = '0x2306c83638bECFf7F567d5b330602D0dDb5780af';
await run('B failing 0x leg', [{ tz: freshTz(), amt: 100000 }, { evm: NO_RECEIVE, amt: 100000 }, { tz: freshTz(), amt: 100000 }], 300000n, false);
// C: wrong total
await run('C sum mismatch', [{ tz: freshTz(), amt: 100000 }, { evm: freshEvm(), amt: 100000 }], 300000n, false);
// D: sub-mutez edge: 1 mutez to a 0x is 10^12 wei, representable
await run('D 1 mutez to 0x', [{ evm: freshEvm(), amt: 1 }], 1n, true);
