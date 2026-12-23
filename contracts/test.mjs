/* Tests for a deployed SprinklerTz, run against a real network.

     SPRINKLERX_TZ_KEY=edsk... npm test            Previewnet, the default
     SPRINKLERX_TZ_KEY=edsk... npm test -- previewnet

   Success cases are real sends of a few mutez to fresh random recipients, so every
   balance change can be checked exactly. Failure cases use the node's simulation
   (estimate), which runs the whole operation including the gateway call. A rejected
   call never reaches the chain, so these tests show the call is refused and nothing
   is paid at simulation, not that an injected operation fails on chain. */
import crypto from 'node:crypto';
import utils from '@taquito/utils';
import { needNetwork, assertChain, toolkit, retry, readDeployments, codeHash, chainScript } from './lib.mjs';
import { runCases } from './cases.mjs';

const network = process.argv[2] && !process.argv[2].startsWith('--') ? process.argv[2] : 'previewnet';
const net = needNetwork(network);
await assertChain(network);
const dep = readDeployments();
const addr = dep.networks[network]?.address;
if (!addr) { console.error(`No deployment recorded for ${network}. Run \`npm run deploy\` first.`); process.exit(1); }

const tezos = await toolkit(network, { sign: true });
const tzBal = a => retry(async () => BigInt(await tezos.rpc.getBalance(a)));
const evmBal = a => retry(async () => {
  const r = await (await fetch(net.evmRpc, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'eth_getBalance', params: [a, 'latest'] }) })).json();
  if (!r.result) throw new Error('eth_getBalance failed');
  return BigInt(r.result);
});

const toValue = list => list.map(x => ({
  prim: 'Pair',
  args: [x.evm !== undefined ? { prim: 'Right', args: [{ string: x.evm }] } : { prim: 'Left', args: [{ string: x.tz }] }, { int: String(x.amt) }],
}));
const sum = list => list.reduce((s, x) => s + BigInt(x.amt), 0n);
const param = list => ({ entrypoint: 'split', value: toValue(list) });
const reasonOf = e => ((e.errors || []).map(x => x.with?.string || x.error_message || x.id).join(' | ') || e.message || '').replace(/\s+/g, ' ');

let passed = 0, failed = 0;
const ok = (name, detail = '') => { passed++; console.log(`  PASS  ${name}${detail ? '  ' + detail : ''}`); };
let skipped = 0;
const skip = (name, why) => { skipped++; console.log(`  SKIP  ${name}  (${why})`); };
const bad = (name, detail) => { failed++; console.log(`  FAIL  ${name}  ${detail}`); };
const readBal = x => x.evm !== undefined ? evmBal(x.evm) : tzBal(x.tz);

/* a real send; every recipient must end up with exactly its share, the contract with nothing */
async function expectPaid(name, list, amount = sum(list)) {
  try {
    const before = await Promise.all(list.map(readBal));
    const kb = await tzBal(addr);
    const op = await tezos.contract.transfer({ to: addr, amount: Number(amount), mutez: true, parameter: param(list) });
    await op.confirmation(1);
    const after = await Promise.all(list.map(readBal));
    const wrong = list.filter((x, i) => after[i] - before[i] !== BigInt(x.amt) * (x.evm !== undefined ? 10n ** 12n : 1n));
    const held = (await tzBal(addr)) - kb;
    if (wrong.length) bad(name, `${wrong.length} recipient(s) got the wrong amount`);
    else if (held !== 0n) bad(name, `contract balance changed by ${held}`);
    else ok(name, `(${list.length} recipients, ${amount} mutez, ${op.hash})`);
  } catch (e) { bad(name, 'send failed: ' + reasonOf(e).slice(0, 200)); }
}

/* a simulated call that must be refused with the given reason */
async function expectRejected(name, list, amount, reason) {
  try {
    await tezos.estimate.transfer({ to: addr, amount: Number(amount), mutez: true, parameter: param(list) });
    bad(name, 'was accepted but should have been rejected');
  } catch (e) {
    const why = reasonOf(e);
    if (reason.test(why)) ok(name, `(${why.slice(0, 70)})`);
    else bad(name, `rejected for a different reason: ${why.slice(0, 160)}`);
  }
}

console.log(`SprinklerTz at ${addr} on ${net.name}`);
console.log('\ncode pin');
try {
  const onChain = codeHash(await chainScript(network, addr));
  onChain === dep.codeHash ? ok('deployed code matches the pinned hash', onChain.slice(0, 22) + '...') : bad('deployed code matches the pinned hash', `${onChain} vs ${dep.codeHash}`);
} catch (e) { bad('deployed code matches the pinned hash', e.message); }

await runCases({ expectPaid, expectRejected, ok, bad, skip, net, tzBal, addr, freshTz: () => utils.b58Encode(new Uint8Array(crypto.randomBytes(20)), utils.PrefixV2.Ed25519PublicKeyHash), freshEvm: () => '0x' + crypto.randomBytes(20).toString('hex') });

console.log(`\n${passed} passed, ${failed} failed${skipped ? `, ${skipped} skipped` : ''}`);
process.exit(failed ? 1 : 0);
