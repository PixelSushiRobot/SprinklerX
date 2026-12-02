import { evm, provider, tz, GW_EVM, ERPC } from './lib.mjs';
import { ethers } from 'ethers';
import mc from '@taquito/michel-codec';
import utils from '@taquito/utils';
import { randomBytes } from 'crypto';
import fs from 'fs';

const kt = fs.readFileSync('/Users/Jeffrey/Developer/GitHub/SprinklerX/contracts/sprinkler_tz.tz.addr', 'utf8').trim();
const n = Number(process.argv[2] ?? 30);
const gasLimit = BigInt(process.argv[3] ?? 0);          // 0 = use eth_estimateGas * 1.2
const pot = 1000000n;
const t0 = Date.now();
const log = (...a) => console.log(((Date.now() - t0) / 1000).toFixed(1).padStart(6) + 's', ...a);

const addrs = Array.from({ length: n }, () => utils.b58Encode(new Uint8Array(randomBytes(20)), utils.PrefixV2.Ed25519PublicKeyHash));
const amts = addrs.map((_, i) => pot * BigInt(i + 1) / BigInt(n) - pot * BigInt(i) / BigInt(n));
const type = { prim: 'list', args: [{ prim: 'pair', args: [{ prim: 'address' }, { prim: 'mutez' }] }] };
const value = addrs.map((a, i) => ({ prim: 'Pair', args: [{ string: a }, { int: amts[i].toString() }] }));
const data = '0x' + mc.packDataBytes(value, type).bytes.slice(2);
const iface = new ethers.Interface(['function callMichelson(string,string,bytes) payable']);
const calldata = iface.encodeFunctionData('callMichelson', [kt, 'split', data]);

const est = await provider.estimateGas({ from: evm.address, to: GW_EVM, data: calldata, value: pot * 10n ** 12n });
const gas = gasLimit || est * 12n / 10n;
log('estimate', est.toString(), 'using gasLimit', gas.toString());

const nonce = await provider.getTransactionCount(evm.address, 'latest');
const fee = await provider.getFeeData();
const signed = await evm.signTransaction({ to: GW_EVM, data: calldata, value: pot * 10n ** 12n, gasLimit: gas, nonce, chainId: 128064, type: 2, maxFeePerGas: (fee.maxFeePerGas ?? 2000000000n) * 2n, maxPriorityFeePerGas: fee.maxPriorityFeePerGas ?? 0n });
log('signed, nonce', nonce, 'rawTx bytes', (signed.length - 2) / 2);

const send = await Promise.race([
  fetch(ERPC, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'eth_sendRawTransaction', params: [signed] }) }).then(r => r.json()),
  new Promise(r => setTimeout(() => r({ timeout: true }), 60000)),
]);
log('sendRawTransaction ->', JSON.stringify(send).slice(0, 250));
const hash = send.result;
if (!hash) process.exit(0);

for (let k = 0; k < 40; k++) {
  const r = await provider.getTransactionReceipt(hash);
  if (r) { log('mined: status', r.status, 'gasUsed', r.gasUsed.toString(), 'block', r.blockNumber); break; }
  await new Promise(r => setTimeout(r, 3000));
  if (k === 39) log('no receipt after 120s');
}
