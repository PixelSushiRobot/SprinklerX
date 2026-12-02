import { evm, provider, tz, GW_EVM } from './lib.mjs';
import { ethers } from 'ethers';
import mc from '@taquito/michel-codec';
import utils from '@taquito/utils';
import { randomBytes } from 'crypto';
import fs from 'fs';

const kt = fs.readFileSync('/Users/Jeffrey/Developer/GitHub/SprinklerX/contracts/sprinkler_tz.tz.addr', 'utf8').trim();
const N = Number(process.argv[2] ?? 3);
const potMutez = BigInt(process.argv[3] ?? 1000000);
const tamper = process.argv[4] === 'tamper';       // make the sum wrong to prove the revert

// N fresh tz1 recipients (random hashes) and a cumulative-flooring split of the pot, equal weights
const addrs = Array.from({ length: N }, () => utils.b58Encode(new Uint8Array(randomBytes(20)), utils.PrefixV2.Ed25519PublicKeyHash));
const amts = addrs.map((_, i) => (potMutez * BigInt(i + 1)) / BigInt(N) - (potMutez * BigInt(i)) / BigInt(N));
if (tamper) amts[0] += 1n;
console.log('sum check', amts.reduce((a, b) => a + b, 0n) === potMutez ? 'exact' : 'WRONG (tamper)');

const type = { prim: 'list', args: [{ prim: 'pair', args: [{ prim: 'address' }, { prim: 'mutez' }] }] };
const value = addrs.map((a, i) => ({ prim: 'Pair', args: [{ string: a }, { int: amts[i].toString() }] }));
const data = '0x' + mc.packDataBytes(value, type).bytes.slice(2);   // drop the 0x05 PACK tag
console.log('micheline bytes', (data.length - 2) / 2);

const iface = new ethers.Interface(['function callMichelson(string destination, string entrypoint, bytes data) payable']);
const calldata = iface.encodeFunctionData('callMichelson', [kt, 'split', data]);
const sleep = ms => new Promise(r => setTimeout(r, ms));
const balOf = async a => {
  for (let k = 0; k < 6; k++) {
    try { return BigInt(await tz.rpc.getBalance(a)); } catch (e) { await sleep(500 * (k + 1)); }
  }
  throw new Error('balance read failed for ' + a);
};
const readAll = async list => { const out = []; for (const a of list) out.push(await balOf(a)); return out; };   // sequential: the public RPC rate-limits bursts
console.log('reading balances...'); const before = await readAll(addrs); console.log('read ok');
const evmBefore = await provider.getBalance(evm.address);
console.log('sending...'); try {
  const tx = await evm.sendTransaction({ to: GW_EVM, data: calldata, value: potMutez * 10n ** 12n, gasLimit: 30000000n });
  const r = await tx.wait();
  console.log('tx', tx.hash, 'status', r.status, 'gasUsed', r.gasUsed.toString());
} catch (e) {
  console.log('REVERTED/FAILED:', (e.shortMessage || e.message).slice(0, 200), e.receipt ? 'status ' + e.receipt.status : '');
}
const after = await readAll(addrs);
const paid = after.reduce((s, a, i) => s + (a - before[i]), 0n);
const mismatches = after.filter((a, i) => a - before[i] !== amts[i]).length;
console.log('recipients received (mutez)', paid.toString(), 'of pot', potMutez.toString(), '| wrong shares:', mismatches);
console.log('contract balance (mutez)', (await balOf(kt)).toString());
console.log('sender spent (wei)', (evmBefore - (await provider.getBalance(evm.address))).toString());
