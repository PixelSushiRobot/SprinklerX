/* Read-only checks before originating SprinklerTz on a Tezos X / Etherlink Michelson network.
   No signing key required.

     npm run preflight -- etherlink
     npm run preflight -- etherlink-shadownet */
import { NETWORKS, needNetwork, assertChain, getJSON } from './lib.mjs';

const GATEWAY = 'KT18oDJJKXMKhfE1bSuAPGp92pYcwVDiqsPw';
const network = process.argv[2];
if (!network) {
  console.error('Usage: npm run preflight -- <network>   (e.g. etherlink, etherlink-shadownet)');
  process.exit(2);
}
const net = needNetwork(network);

await assertChain(network);
const header = await getJSON(`${net.rpc}/chains/main/blocks/head/header`);
console.log(`${net.name}: chain ${header.chain_id}, protocol ${header.protocol}, level ${header.level}`);

const ep = await getJSON(`${net.rpc}/chains/main/blocks/head/context/contracts/${GATEWAY}/entrypoints`);
const names = Object.keys(ep.entrypoints || {});
if (!names.includes('call_evm')) {
  console.error(`Gateway ${GATEWAY} is missing %call_evm (has: ${names.join(', ')})`);
  process.exit(1);
}
console.log(`Gateway ${GATEWAY} entrypoints include call_evm (${names.join(', ')})`);

if (net.evmRpc) {
  const want = net.evmChainId;
  const r = await fetch(net.evmRpc, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'eth_chainId', params: [] }),
  });
  if (!r.ok) throw new Error(`EVM RPC HTTP ${r.status}`);
  const j = await r.json();
  const got = Number.parseInt(String(j.result), 16);
  console.log(`EVM ${net.evmRpc}: chainId ${got} (0x${got.toString(16)})`);
  if (want != null && got !== want) {
    console.error(`Expected evmChainId ${want} in lib.mjs / js/config.js`);
    process.exit(1);
  }
}

console.log('OK: preflight passed.');