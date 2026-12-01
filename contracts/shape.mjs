/* Asks the node whether the operation built by the app's own js/plan.js + js/micheline.js is
   accepted by the deployed SprinklerTz. This is the strict check that Taquito's pack in
   test/micheline.test.mjs is not (that one also packs a string where mutez belongs).

     SPRINKLERX_TZ_KEY=edsk... npm run shape

   Nothing is sent: it uses the node's simulation (estimate), which runs the whole operation
   including the gateway call. Each case must come out the way it is expected to, so a node
   that is down or rejects everything shows up as FAIL, never as a vacuous PASS. */
import { toolkit, assertChain, readDeployments, retry } from './lib.mjs';
import { buildPlan } from '../js/plan.js';
import { splitOperation } from '../js/micheline.js';

const network = 'previewnet';
await assertChain(network);
const KT = readDeployments().networks[network]?.address;
if (!KT) { console.error('No deployment recorded. Run `npm run deploy` first.'); process.exit(1); }
const tezos = await toolkit(network, { sign: true });

const TZ = 'tz1burnburnburnburnburnburnburjAYjjX';
const EVM = '0xd8dA6BF26964aF9D7eEd9e03E53415D37aA96045';
const mk = (kind, addr, i) => ({ id: kind + i, kind, addr, name: 'n', _loading: false, _err: null });
const reason = e => ((e.errors || []).map(x => x.with?.string || x.error_message || x.id).join(' | ') || e.message || '').replace(/\s+/g, ' ');

/* returns 'accepted', or the rejection reason. A network failure throws instead, so it is
   never mistaken for a rejection. */
async function simulate(op) {
  try {
    await retry(() => tezos.estimate.transfer({ to: op.destination, amount: Number(op.amount), mutez: true, parameter: op.parameters }), 3);
    return 'accepted';
  } catch (e) {
    const r = reason(e);
    // Not a verdict on the operation's shape: the node is down, or the account cannot pay.
    // Counting these as "refused" would let a broken setup pass every negative case.
    if (/balance_too_low|HTTP|fetch|ECONN|ETIMEDOUT|503|timeout|counter|storage_exhausted|gas_exhausted/i.test(r)) {
      throw new Error('inconclusive, not a rejection of the operation: ' + r.slice(0, 160));
    }
    return r;
  }
}

let failed = 0;
async function check(label, op, expect) {
  const got = await simulate(op);
  const ok = expect === 'accepted' ? got === 'accepted' : got !== 'accepted' && expect.test(got);
  if (!ok) failed++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}  ->  ${got === 'accepted' ? 'accepted' : 'refused: ' + got.slice(0, 110)}`);
}

const garden = [mk('tz', TZ, 1), mk('evm', EVM, 2), mk('tz', TZ, 3)];
// a pot of 10 mutez (0.00001 tez), so the throwaway account never runs short; shares are 5, 3 and 2
const POT = '0.00001';
const plan = buildPlan(garden, [50, 30, 20], POT).plan;
const clone = o => structuredClone(o);

await check('the operation built from a plan is accepted', splitOperation(plan, KT), 'accepted');

const wrongAmount = clone(splitOperation(plan, KT)); wrongAmount.amount = '9';
await check('attached amount that is not the pot is refused', wrongAmount, /SUM_MISMATCH/);

// the node's own typecheck message names the offending value; match the type error, not just any refusal
const mutezString = clone(splitOperation(plan, KT)); mutezString.parameters.value[0].args[1] = { string: '5' };
await check('mutez as {string} instead of {int} is refused', mutezString, /mir|type|expected|invalid|ill/i);

const noWrapper = clone(splitOperation(plan, KT)); noWrapper.parameters.value[0].args[0] = { string: TZ };
await check('a recipient without the Left/Right wrapper is refused', noWrapper, /mir|type|expected|invalid|ill/i);

const badEvm = buildPlan([mk('tz', TZ, 1), mk('evm', '0x' + 'ab'.repeat(19), 2)], [50, 50], POT).plan;
await check('a malformed 0x built into a plan is refused by the gateway', splitOperation(badEvm, KT), /Invalid EVM address/);

console.log(failed ? `\n${failed} FAILED` : '\nall passed');
process.exit(failed ? 1 : 0);
