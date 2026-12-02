/* Shared by e2e.mjs (prepare) and e2e-verify.mjs (verify). Read-only against Previewnet. */
import os from 'node:os';
import path from 'node:path';
import { getJSON, retry, NETWORKS, readDeployments } from './lib.mjs';

export const net = NETWORKS.previewnet;
export const API = 'https://api.previewnet.tezosx.tzkt.io/v1';
export const KT = readDeployments().networks.previewnet.address;
export const WEI = 10n ** 12n;
export const statePath = label => path.join(os.tmpdir(), `sprinklerx-e2e-${label}.json`);

export const tzBal = a => retry(async () => BigInt(await getJSON(`${net.rpc}/chains/main/blocks/head/context/contracts/${a}/balance`)));
export const evmBal = a => retry(async () => {
  const r = await (await fetch(net.evmRpc, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'eth_getBalance', params: [a, 'latest'] }) })).json();
  if (!r.result) throw new Error('eth_getBalance failed');
  return BigInt(r.result);
});
export const bal = r => (r.kind === 'evm' ? evmBal(r.addr) : tzBal(r.addr));
export const tez = m => `${m / 1_000_000n}.${(m % 1_000_000n).toString().padStart(6, '0')}`;
