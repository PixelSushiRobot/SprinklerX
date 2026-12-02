/* EVM wallet -> gateway -> SprinklerTz v1, from the throwaway EVM key. Four cases, small pots.
   Recipients are fresh random addresses, so every balance change is exactly what was paid. */
import { provider, evm, tz, GW_EVM, ERPC } from './lib.mjs';
import { ethers } from 'ethers';
import mc from '@taquito/michel-codec';
import utils from '@taquito/utils';
import { randomBytes } from 'crypto';
import fs from 'fs';

const KT = JSON.parse(fs.readFileSync('/Users/Jeffrey/Developer/GitHub/SprinklerX/contracts/deployments.json', 'utf8')).networks.previewnet.address;
const iface = new ethers.Interface(['function callMichelson(string,string,bytes) payable']);
const TYPE = { prim: 'list', args: [{ prim: 'pair', args: [{ prim: 'or', args: [{ prim: 'address', annots: ['%tz'] }, { prim: 'string', annots: ['%evm'] }] }, { prim: 'mutez' }] }] };
const sleep = ms => new Promise(r => setTimeout(r, ms));
const retry = async f => { for (let k = 0; k < 6; k++) { try { return await f(); } catch (e) { await sleep(600 * (k + 1)); } } throw new Error('read failed'); };
const freshTz = () => ({ evm: false, addr: utils.b58Encode(new Uint8Array(randomBytes(20)), utils.PrefixV2.Ed25519PublicKeyHash) });
const freshEvm = () => ({ evm: true, addr: ethers.getAddress('0x' + randomBytes(20).toString('hex')) });
const bal = r => retry(async () => (r.evm ? await provider.getBalance(r.addr) : BigInt(await tz.rpc.getBalance(r.addr))));

function build(list) {
  const value = list.map(r => ({ prim: 'Pair', args: [r.evm ? { prim: 'Right', args: [{ string: r.addr }] } : { prim: 'Left', args: [{ string: r.addr }] }, { int: String(r.mutez) }] }));
  const data = '0x' + mc.packDataBytes(value, TYPE).bytes.slice(2);   // drop the 0x05 PACK tag
  return iface.encodeFunctionData('callMichelson', [KT, 'split', data]);
}

async function run(name, list, expectOk, forceSend = false) {
  const pot = list.reduce((s, r) => s + BigInt(r.mutez), 0n);
  const calldata = build(list);
  const value = pot * 10n ** 12n;
  const before = []; for (const r of list) before.push(await bal(r));
  let gas = null, estErr = '';
  try { gas = await provider.estimateGas({ from: evm.address, to: GW_EVM, data: calldata, value }); }
  catch (e) { estErr = (e.info?.error?.message || e.shortMessage || e.message || '').replace(/\s+/g, ' ').slice(0, 150); }
  let status = 'not sent', used = '', hash = '';
  if (gas !== null || forceSend) {
    const gasLimit = gas !== null ? gas * 12n / 10n : 4_000_000n;
    const fee = await provider.getFeeData();
    const nonce = await provider.getTransactionCount(evm.address, 'latest');
    const signed = await evm.signTransaction({ to: GW_EVM, data: calldata, value, gasLimit, nonce, chainId: 128064, type: 2, maxFeePerGas: (fee.maxFeePerGas ?? 2000000000n) * 2n, maxPriorityFeePerGas: fee.maxPriorityFeePerGas ?? 0n });
    const r = await (await fetch(ERPC, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'eth_sendRawTransaction', params: [signed] }) })).json();
    if (!r.result) { status = 'rejected by node: ' + JSON.stringify(r.error).slice(0, 120); }
    else {
      hash = r.result;
      for (let k = 0; k < 40; k++) { const rc = await provider.getTransactionReceipt(hash); if (rc) { status = rc.status === 1 ? 'success' : 'REVERTED'; used = rc.gasUsed.toString(); break; } await sleep(3000); }
      if (!used) status = 'no receipt after 120 s';
    }
  }
  const after = []; for (const r of list) after.push(await bal(r));
  const want = list.map(r => BigInt(r.mutez) * (r.evm ? 10n ** 12n : 1n));
  const paid = after.map((a, i) => a - before[i]);
  const allExact = paid.every((p, i) => p === want[i]), nonePaid = paid.every(p => p === 0n);
  const kb = await retry(async () => BigInt(await tz.rpc.getBalance(KT)));
  const ok = expectOk ? (status === 'success' && allExact) : (status !== 'success' && nonePaid);
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}\n      estimate: ${gas !== null ? gas + ' gas' : 'FAILED ' + estErr}\n      send: ${status}${used ? ' gasUsed ' + used : ''} ${hash.slice(0, 14)}\n      recipients paid exactly their share: ${allExact} | none paid: ${nonePaid} | SprinklerTz holds ${kb}`);
  return ok;
}

const t = (n, m) => Array.from({ length: n }, () => ({ ...freshTz(), mutez: m }));
const e = (n, m) => Array.from({ length: n }, () => ({ ...freshEvm(), mutez: m }));
const NO_RECEIVE = { evm: true, addr: '0x2306c83638bECFf7F567d5b330602D0dDb5780af' };
const results = [];
console.log('SprinklerTz', KT, '| EVM sender', evm.address, '| balance', ethers.formatEther(await provider.getBalance(evm.address)), 'XTZ\n');
results.push(await run('A  EVM wallet -> all tz (2)', t(2, 1000), true));
results.push(await run('B  EVM wallet -> MIXED: 2 tz + 2 0x   (EVM -> Michelson -> EVM, never tested)', [...t(2, 1000), ...e(2, 1000)], true));
results.push(await run('C  EVM wallet -> all 0x (2)', e(2, 1000), true));
results.push(await run('D  EVM wallet -> tz + a 0x contract that refuses tez (must revert, pay no one)', [...t(1, 1000), { ...NO_RECEIVE, mutez: 1000 }], false, true));
console.log(results.every(Boolean) ? '\nall 4 as expected' : '\nSOME DID NOT BEHAVE AS EXPECTED');
