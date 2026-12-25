/* Shared helpers for the SprinklerTz deploy / hash / test scripts.
   Dev tooling only. Nothing here ships with the site.

   Secrets: the signing key is read from the SPRINKLERX_TZ_KEY environment
   variable and is never written to disk or printed. */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { Parser } from '@taquito/michel-codec';
import { TezosToolkit } from '@taquito/taquito';
import { InMemorySigner } from '@taquito/signer';

export const DIR = path.dirname(fileURLToPath(import.meta.url));
export const SOURCE = path.join(DIR, 'sprinkler_tz.tz');
export const DEPLOYMENTS = path.join(DIR, 'deployments.json');

/* Deploy targets for SprinklerTz. Test networks run the full on-chain case suite; Etherlink Mainnet is listed for
   originate / `--verify` only (real tez, no `refusingEvm` — the refuse-order cases stay on testnets). Etherlink
   Shadownet added 22 Dec 2026: same Michelson protocol as Previewnet (PsUshuai) and the same gateway %call_evm type
   (docs/TEZOSX_SPIKES.md). Mainnet chain id checked 25 Dec 2026. Endpoints: docs.etherlink.com. */
export const NETWORKS = {
  previewnet: {
    name: 'Tezos X Previewnet',
    rpc: 'https://michelson.previewnet.tezosx.nomadic-labs.com',
    evmRpc: 'https://evm.previewnet.tezosx.nomadic-labs.com',
    chainId: 'NetXY2oPPzkxUW1',
    explorer: 'https://tzkt.previewnet.tezosx.nomadic-labs.com',
    faucet: 'https://faucet.previewnet.tezosx.nomadic-labs.com',
    // an EVM contract with no receive(): it refuses plain tez, so paying it must revert the whole call (cases.mjs)
    refusingEvm: '0x2306c83638bECFf7F567d5b330602D0dDb5780af',
  },
  'etherlink-shadownet': {
    name: 'Etherlink Shadownet Testnet',
    rpc: 'https://michelson.etherlink.shadownet.octez.io',
    evmRpc: 'https://node.shadownet.etherlink.com',
    chainId: 'NetXtLrzvQDobza',
    explorer: 'https://shadownet.etherlink.tzkt.io',
    // No Michelson-side faucet yet (22 Dec 2026). EVM test tokens: https://shadownet.faucet.etherlink.com/
    faucet: 'https://shadownet.faucet.etherlink.com/',
    // `contract Refuse {}` (no receive), deployed by the owner from Remix on 22 Dec 2026. A Previewnet address does
    // not carry over: on another chain it is just an empty account that accepts tez.
    refusingEvm: '0x1433d0A331287b7ef693160dEF75800A7e3D53F6',
  },
  etherlink: {
    name: 'Etherlink Mainnet',
    rpc: 'https://michelson.etherlink.mainnet.octez.io',
    evmRpc: 'https://node.mainnet.etherlink.com',
    evmChainId: 42793,
    chainId: 'NetXohUVN5QWR4f',
    explorer: 'https://etherlink.tzkt.io',
    bridge: 'https://bridge.etherlink.com/tezos',
  },
};

export const sleep = ms => new Promise(r => setTimeout(r, ms));

/* The public RPCs return 503 under bursts, so every read retries with a growing pause. */
export async function retry(fn, tries = 6) {
  let last;
  for (let k = 0; k < tries; k++) {
    try { return await fn(); } catch (e) { last = e; await sleep(600 * (k + 1)); }
  }
  throw last;
}

export async function getJSON(url, init) {
  return retry(async () => {
    const r = await fetch(url, init);
    if (!r.ok) throw new Error(`HTTP ${r.status} for ${url}`);
    return r.json();
  });
}

/* ---- code hash ------------------------------------------------------------
   sha256 of the canonical JSON of the contract's Micheline script (parameter,
   storage, code). Key order is sorted, so the hash does not depend on how a node
   or a parser happens to order fields, and comments and whitespace in the source
   file do not change it. The same function hashes the script read back from a node,
   which is how a deployed contract is checked against the pinned value. */
const canon = v =>
  Array.isArray(v) ? '[' + v.map(canon).join(',') + ']'
    : v && typeof v === 'object' ? '{' + Object.keys(v).sort().map(k => JSON.stringify(k) + ':' + canon(v[k])).join(',') + '}'
      : JSON.stringify(v);
export const codeHash = script => 'sha256:' + crypto.createHash('sha256').update(canon(script)).digest('hex');

export const parseSource = () => new Parser().parseScript(fs.readFileSync(SOURCE, 'utf8'));

export async function chainScript(network, address) {
  const net = NETWORKS[network];
  const j = await getJSON(`${net.rpc}/chains/main/blocks/head/context/contracts/${address}/script`);
  return j.code;
}

/* ---- deployments.json: the pinned hash plus one address per network ---------- */
export const readDeployments = () =>
  fs.existsSync(DEPLOYMENTS)
    ? JSON.parse(fs.readFileSync(DEPLOYMENTS, 'utf8'))
    : { contract: 'SprinklerTz', codeHash: null, networks: {} };
export const writeDeployments = d => fs.writeFileSync(DEPLOYMENTS, JSON.stringify(d, null, 2) + '\n');

export function needNetwork(name) {
  if (!NETWORKS[name]) {
    console.error(`unknown network "${name}". Known: ${Object.keys(NETWORKS).join(', ')}`);
    process.exit(2);
  }
  return NETWORKS[name];
}

export async function assertChain(network) {
  const net = NETWORKS[network];
  const id = await getJSON(`${net.rpc}/chains/main/chain_id`);
  if (id !== net.chainId) throw new Error(`${net.name}: RPC reports chain ${id}, expected ${net.chainId}. Refusing to continue.`);
}

export async function toolkit(network, { sign = false } = {}) {
  const t = new TezosToolkit(NETWORKS[network].rpc);
  if (sign) {
    const key = process.env.SPRINKLERX_TZ_KEY;
    if (!key) {
      console.error('Set SPRINKLERX_TZ_KEY to a Tezos secret key (edsk...) for a funded throwaway account.\nNever commit it.');
      process.exit(2);
    }
    t.setProvider({ signer: await InMemorySigner.fromSecretKey(key) });
  }
  return t;
}
