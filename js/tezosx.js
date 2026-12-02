/* The Tezos X payout, as one testable unit: everything the overlay needs to show the plan, check
   it, and send it. No DOM here, and the wallet and chain reads are passed in, so the whole flow
   (including every way it can refuse) runs in the unit tests with fakes.

   The rule this module exists to keep: what the user reviews, what is checked, and what the
   wallet is asked to sign are the same plan. */
import { buildPlan, planKey, checkBalance, formatMutez } from './plan.js';
import { splitOperation, assertOperationMatchesPlan } from './micheline.js';
import { chooseRoute } from './route.js';

export const shortAddr = a => (a ? a.slice(0, 6) + '…' + a.slice(-4) : '');

/* the route for this garden on this Tezos X network config */
export const routeFor = (creators, net) => chooseRoute(creators, { enabled: !!(net && net.enabled), contract: net && net.contract });

/* rows for the confirm table: plain data, the overlay escapes it when it draws */
export const confirmRows = plan => plan.recipients.map(r => ({
  id: r.id, kind: r.kind, name: r.name, addr: r.addr, short: shortAddr(r.addr), amount: formatMutez(r.mutez),
}));

/* Advisory lines under the table. None of them blocks sending. */
export function warnings(plan, creators) {
  const out = [];
  const byId = new Map(creators.map(c => [c.id, c]));
  const unnamed = plan.recipients.filter(r => r.name === shortAddr(r.addr));
  if (unnamed.length) {
    out.push(`[!] ${unnamed.length} ${unnamed.length === 1 ? 'recipient has' : 'recipients have'} no name — double-check ${unnamed.length === 1 ? 'that address' : 'those addresses'}.`);
  }
  // an all-lowercase or all-uppercase 0x carries no checksum, so a typo in it cannot be detected
  const unchecked = plan.recipients.filter(r => r.kind === 'evm' && byId.get(r.id) && byId.get(r.id).checksummed === false);
  if (unchecked.length) {
    out.push(`[!] ${unchecked.length === 1 ? 'A 0x address is' : unchecked.length + ' 0x addresses are'} in a single letter case, so a typo could not be detected. Check ${unchecked.length === 1 ? 'it' : 'them'} character by character.`);
  }
  const least = plan.recipients.reduce((m, r) => (r.mutez < m ? r.mutez : m), plan.potMutez);
  if (least < 100_000n) out.push(`[!] smallest share is ${formatMutez(least)} XTZ.`);
  return out;
}

/* One neutral line saying where the money lands. It is the same for every Tezos X garden, because
   the tz recipients are paid on Tezos X too, not on Tezos L1. */
export function destinationNote(plan) {
  const nEvm = plan.recipients.filter(r => r.kind === 'evm').length;
  const where = nEvm === plan.recipients.length
    ? 'Everyone here is paid on Tezos X, a test network.'
    : `${nEvm} of ${plan.recipients.length} recipients are 0x addresses. Everyone is paid on Tezos X, a test network.`;
  return `${where} Tez sent to a tz address arrives in that address's Tezos X account, not on Tezos L1.`;
}

/* The funding line, as data the overlay turns into text and a link. */
export function fundingMessage(check, net) {
  if (check.unknown) return { text: "Couldn't read your balance on Tezos X just now. Try again in a moment.", retry: true };
  if (check.ok) return { text: `Balance on Tezos X: ${formatMutez(check.balance)} XTZ. This needs about ${formatMutez(check.need)} XTZ including fees.` };
  return {
    text: `Not enough on Tezos X: you have ${formatMutez(check.balance)} XTZ and this needs about ${formatMutez(check.need)} XTZ including fees (${formatMutez(check.short)} more).`,
    href: net.faucet, linkText: 'Get test XTZ from the faucet',
  };
}

const isCancel = e => !!e && (e.errorType === 'ABORTED_ERROR' || /abort|reject|cancel|denied/i.test(String(e.message || '')));

/* Plan the garden, check it against what the dialog showed, then send. `deps`:
     getBalance(rpc, address) -> BigInt | null
     sendOperation(op) -> hash                 (throws if the wallet refuses)
     waitForOperation(api, hash) -> { state }  (applied | failed | timeout)

   Returns a status; it never throws for an expected outcome:
     refused   the garden cannot be planned (reason)
     changed   the garden is not what the dialog showed: nothing was sent
     funds     the balance cannot cover it (check)
     cancelled the user said no in the wallet
     error     the wallet or network failed before anything was sent (error)
     applied | failed | timeout   what happened after sending (hash) */
export async function execute({ creators, percents, potText, shownKey, net, address, deps, buildOperation = splitOperation }) {
  // The route check ran when the dialog opened, but this is the last stop before a wallet prompt, so
  // it does not rely on that: a missing or malformed contract address would otherwise match its own
  // plan (both sides blank) and be signed as a payment to nowhere.
  if (!net || !net.enabled || !/^KT1[1-9A-HJ-NP-Za-km-z]{33}$/.test(net.contract || '')) {
    return { status: 'refused', reason: 'The Tezos X splitter contract is not set up for this network.' };
  }
  const built = buildPlan(creators, percents, potText);
  if (built.error) return { status: 'refused', reason: built.error.message };
  const plan = built.plan;
  if (planKey(plan) !== shownKey) return { status: 'changed', plan };

  // `buildOperation` is a parameter only so a test can hand in a faulty builder and prove the check
  // below stops it. The app always uses the default.
  const op = buildOperation(plan, net.contract);
  assertOperationMatchesPlan(op, plan, net.contract);   // a mismatch is a bug: throw, never sign

  const check = checkBalance(await deps.getBalance(net.rpc, address), plan);
  if (!check.ok) return { status: 'funds', check, plan };

  let hash;
  try { hash = await deps.sendOperation(op); }
  catch (e) { return isCancel(e) ? { status: 'cancelled' } : { status: 'error', error: e, plan }; }
  if (!hash) return { status: 'error', error: new Error('the wallet did not return an operation hash'), plan };

  const outcome = await deps.waitForOperation(net.api, hash);
  return { status: outcome.state, hash, plan, outcome };
}
