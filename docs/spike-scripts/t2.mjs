import { evm, provider, GW_EVM } from './lib.mjs';
import { ethers } from 'ethers';
import mc from '@taquito/michel-codec';
import fs from 'fs';

const kt = fs.readFileSync('probe.tz.addr', 'utf8').trim();
const dest = process.argv[2];
const mutez = BigInt(process.argv[3] ?? 1000000);
const gasLimit = BigInt(process.argv[4] ?? 3000000);

// Micheline binary of `Pair "dest" ""` (strip the 0x05 PACK tag)
const packed = mc.packDataBytes({ prim: 'Pair', args: [{ string: dest }, { string: '' }] }).bytes;
const data = '0x' + packed.slice(2);

const iface = new ethers.Interface(['function callMichelson(string destination, string entrypoint, bytes data) payable']);
const calldata = iface.encodeFunctionData('callMichelson', [kt, 'default', data]);

console.log('data', data);
const before = await provider.getBalance(dest);
const evmBefore = await provider.getBalance(evm.address);
try {
  const tx = await evm.sendTransaction({ to: GW_EVM, data: calldata, value: mutez * 10n ** 12n, gasLimit });
  console.log('tx', tx.hash);
  const r = await tx.wait();
  console.log('status', r.status, 'gasUsed', r.gasUsed.toString());
} catch (e) {
  console.log('FAILED:', (e.shortMessage || e.message).slice(0, 300), e.receipt ? 'status ' + e.receipt.status + ' gasUsed ' + e.receipt.gasUsed : '');
}
const after = await provider.getBalance(dest);
const evmAfter = await provider.getBalance(evm.address);
console.log('recipient before', before.toString(), 'after', after.toString());
console.log('sender spent (wei)', (evmBefore - evmAfter).toString());
