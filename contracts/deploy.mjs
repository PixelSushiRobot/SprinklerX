/* Originate SprinklerTz on a network and record the result in deployments.json.

     SPRINKLERX_TZ_KEY=edsk... npm run deploy -- previewnet
     npm run deploy -- previewnet --verify     check an existing deployment, no key needed

   Repeatable: it refuses to deploy if the source does not match the pinned hash, and
   --verify reads the deployed script back and compares its hash with the pin. */
import { NETWORKS, needNetwork, assertChain, toolkit, parseSource, codeHash, chainScript, readDeployments, writeDeployments } from './lib.mjs';

const [network = 'previewnet', ...flags] = process.argv.slice(2).filter(a => !a.startsWith('--')).concat(process.argv.slice(2).filter(a => a.startsWith('--')));
const net = needNetwork(network);
await assertChain(network);

const d = readDeployments();
const sourceHash = codeHash(parseSource());
if (!d.codeHash) { console.error('No pinned hash yet. Run `npm run hash -- --pin` first.'); process.exit(2); }
if (sourceHash !== d.codeHash) { console.error(`The source (${sourceHash}) differs from the pinned hash (${d.codeHash}).\nReview the change, then run \`npm run hash -- --pin\`.`); process.exit(1); }

if (flags.includes('--verify')) {
  const dep = d.networks[network];
  if (!dep) { console.error(`No deployment recorded for ${network}.`); process.exit(1); }
  const onChain = codeHash(await chainScript(network, dep.address));
  console.log(`${net.name} ${dep.address}\n  on-chain hash: ${onChain}\n  pinned hash  : ${d.codeHash}`);
  if (onChain !== d.codeHash) { console.error('MISMATCH: the deployed code is not the pinned code.'); process.exit(1); }
  console.log('OK: deployed code matches the pin.');
  process.exit(0);
}

const tezos = await toolkit(network, { sign: true });
const from = await tezos.signer.publicKeyHash();
const bal = BigInt(await tezos.rpc.getBalance(from));
console.log(`deploying from ${from} (${bal} mutez) to ${net.name}`);
// Origination plus the test suite costs well under 0.1 tez of fees and storage burn on
// Previewnet; 0.3 tez leaves headroom without asking for a full faucet drip.
const MIN_BALANCE = 300_000n;
if (bal < MIN_BALANCE) {
  const fund = net.faucet ? `Fund it at ${net.faucet}` : `Fund the deployer via the bridge (${net.bridge || 'see js/config.js'})`;
  console.error(`Balance is too low (need ${MIN_BALANCE} mutez). ${fund}`);
  process.exit(1);
}

const script = parseSource();
const code = script.filter(x => x.prim === 'code')[0];
const storage = script.filter(x => x.prim === 'storage')[0];
const parameter = script.filter(x => x.prim === 'parameter')[0];
const op = await tezos.contract.originate({ code: [parameter, storage, code], init: { prim: 'Unit' } });
console.log('operation', op.hash);
const contract = await op.contract();

const onChain = codeHash(await chainScript(network, contract.address));
if (onChain !== d.codeHash) { console.error(`Deployed ${contract.address} but its code hash ${onChain} does not match the pin ${d.codeHash}.`); process.exit(1); }

d.networks[network] = { address: contract.address, operation: op.hash, deployedAt: new Date().toISOString() };
writeDeployments(d);
console.log(`deployed ${contract.address}\n${net.explorer}/${contract.address}\nrecorded in deployments.json`);
