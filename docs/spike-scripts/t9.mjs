import { tz, provider } from './lib.mjs';
import utils from '@taquito/utils';
import { randomBytes } from 'crypto';
import fs from 'fs';

const mixed = fs.readFileSync('mixed.tz.addr', 'utf8').trim();
const v0 = 'KT1VecUStuwjLaUjmhzWCMfNxCaGfb6QctzT';          // contracts/sprinkler_tz.tz as deployed
const sleep = ms => new Promise(r => setTimeout(r, ms));
const retry = async f => { for (let k = 0; k < 8; k++) { try { return await f(); } catch (e) { await sleep(700 * (k + 1)); } } throw new Error('read failed'); };
const tzBal = a => retry(async () => BigInt(await tz.rpc.getBalance(a)));
const evmBal = a => retry(() => provider.getBalance(a));
const freshTz = () => utils.b58Encode(new Uint8Array(randomBytes(20)), utils.PrefixV2.Ed25519PublicKeyHash);
const freshEvm = () => '0x' + randomBytes(20).toString('hex');
const L = a => ({ prim: 'Left', args: [{ string: a }] });
const R = a => ({ prim: 'Right', args: [{ string: a }] });
const t0 = Date.now(); const log = (...a) => console.log(((Date.now() - t0) / 1000).toFixed(0).padStart(4) + 's', ...a);
const errOf = e => (e.message || '').slice(0, 80) + ' ' + JSON.stringify((e.errors || []).map(x => x.with?.string || x.error_message || x.id)).slice(0, 200);

// ---- A: 100 recipients, 50 tz + 50 0x, 1 mutez each, one operation
{
  const list = Array.from({ length: 100 }, (_, i) => i % 2 ? { evm: freshEvm() } : { tz: freshTz() });
  const value = list.map(x => ({ prim: 'Pair', args: [x.evm ? R(x.evm) : L(x.tz), { int: '1' }] }));
  const before = []; for (const x of list) before.push(x.evm ? await evmBal(x.evm) : await tzBal(x.tz));
  log('A: read balances, sending 100 mixed');
  let ok = false, err = '', hash = '';
  try {
    const op = await tz.contract.transfer({ to: mixed, amount: 100, mutez: true, parameter: { entrypoint: 'default', value } });
    hash = op.hash; await op.confirmation(1); ok = true;
  } catch (e) { err = errOf(e); }
  let wrong = 0, paidTz = 0n, paidEvm = 0n;
  for (let i = 0; i < list.length; i++) {
    const x = list[i], d = (x.evm ? await evmBal(x.evm) : await tzBal(x.tz)) - before[i];
    const want = x.evm ? 10n ** 12n : 1n;
    if (d !== want) wrong++; if (x.evm) paidEvm += d; else paidTz += d;
  }
  log(`A: 100 mixed ok=${ok} ${ok ? 'PASS' : 'FAIL'} wrongShares=${wrong} paid tz=${paidTz} mutez, 0x=${paidEvm} wei (want 50 and ${50n * 10n ** 12n}) contract=${await tzBal(mixed)} ${hash} ${err}`);
}

// ---- B/C: the cap of 100 on contracts/sprinkler_tz.tz (v0): exactly 100 passes, 101 is rejected
async function capTest(n, expectOk) {
  const addrs = Array.from({ length: n }, freshTz);
  const value = addrs.map(a => ({ prim: 'Pair', args: [{ string: a }, { int: '1' }] }));
  let ok = false, err = '';
  try {
    const op = await tz.contract.transfer({ to: v0, amount: n, mutez: true, parameter: { entrypoint: 'split', value } });
    await op.confirmation(1); ok = true;
  } catch (e) { err = errOf(e); }
  log(`${n === 100 ? 'B' : 'C'}: v0 with ${n} recipients ok=${ok} expected=${expectOk} ${ok === expectOk ? 'PASS' : 'FAIL'} ${err}`);
}
await capTest(100, true);
await capTest(101, false);
log('v0 balance', (await tzBal(v0)).toString());
