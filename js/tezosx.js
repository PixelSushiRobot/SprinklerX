/* The Tezos X payout, as one testable unit: everything the overlay needs to show the plan, check
   it, and send it. No DOM here, and the wallet and chain reads are passed in, so the whole flow
   (including every way it can refuse) runs in the unit tests with fakes.

   The rule this module exists to keep: what the user reviews, what is checked, and what the
   wallet is asked to sign are the same plan. */
import { buildPlan, planKey, checkBalance, formatMutez } from './plan.js';
import { splitOperation, assertOperationMatchesPlan } from './micheline.js';
import { chooseRoute, syncCampaignFaces } from './route.js';
import { isOperationHash } from './chain.js';
import { tezosxNet, payNet } from './config.js';
const xName = () => tezosxNet().label;   // the chosen Tezos X network's own name (js/config.js)

export const shortAddr = a => (a ? a.slice(0, 6) + '…' + a.slice(-4) : '');

/* the route for this garden on this Tezos X network config */
export const routeFor = (creators, net, payer = 'tezos') => {
  syncCampaignFaces(creators, payer);
  return chooseRoute(creators, {
    enabled: !!(net && net.enabled), contract: net && net.contract, label: net && net.label,
  }, payer);
};

/* rows for the confirm table: plain data, the overlay escapes it when it draws */
export const confirmRows = plan => plan.recipients.map(r => ({
  id: r.id, kind: r.kind, name: r.name, addr: r.addr, short: shortAddr(r.addr), amount: formatMutez(r.mutez),
}));

/* One advisory line for creators with no name and for 0x addresses with no checksum, or ''.
   `unnamed` and `unchecked` are recipients ({ addr }). Both routes use it (js/overlay.js confirmWarnings). */
export function addressWarning(unnamed, unchecked = []) {
  const n = unnamed.length;
  const bare = new Set(unchecked.map(r => r.addr.toLowerCase()));
  const both = unnamed.filter(r => bare.has(r.addr.toLowerCase())).length;
  const named = unchecked.length - both;
  const evmAddresses = (k, adj = '') => `${k} ${adj}EVM ${k === 1 ? 'address' : 'addresses'}`;
  if (!n) return named ? `[!] ${evmAddresses(named)} can't be checked for typos. Check ${named === 1 ? 'it' : 'them'} before sending.` : '';
  let line;
  if (n === 1) {
    line = `[!] Check ${shortAddr(unnamed[0].addr)}: no name was found${both ? ", and a typo can't be detected" : ''}.`;
  } else if (both === n) {
    line = `[!] No name was found for ${n} creators, and typos in their EVM addresses can't be detected. Check each address.`;
  } else {
    line = `[!] No name was found for ${n} creators. Check their addresses.`;
    if (both) line += ` ${both} of them ${both === 1 ? 'is an EVM address' : 'are EVM addresses'} where a typo can't be detected.`;
  }
  if (named) line += ` ${evmAddresses(named, 'named ')} also can't be checked for typos.`;
  return line;
}

/* Advisory lines under the table. None of them blocks sending. */
export function warnings(plan, creators) {
  const out = [];
  const byId = new Map(creators.map(c => [c.id, c]));
  const unnamed = plan.recipients.filter(r => r.name === shortAddr(r.addr));
  // an all-lowercase or all-uppercase 0x carries no checksum, so a typo in it cannot be detected
  const unchecked = plan.recipients.filter(r => r.kind === 'evm' && byId.get(r.id) && byId.get(r.id).checksummed === false);
  const addrLine = addressWarning(unnamed, unchecked);
  if (addrLine) out.push(addrLine);
  const least = plan.recipients.reduce((m, r) => (r.mutez < m ? r.mutez : m), plan.potMutez);
  if (least < 100_000n) out.push(`[!] Smallest share is ${formatMutez(least)} XTZ.`);
  const drifted = creators.filter(c => c._resolverDrift);
  if (drifted.length) out.push(`[!] ${drifted.length} ${drifted.length === 1 ? 'name/campaign now points elsewhere' : 'names/campaigns now point elsewhere'} — payment uses each saved address (see the table).`);
  return out;
}

/* Where tz recipients land on the Tezos X route. All-0x gardens need no extra line: Paying on
   already names the network. Test networks also say the tez does not go to the L1 payout network. */
export function destinationNote(plan) {
  const nTz = plan.recipients.filter(r => r.kind !== 'evm').length;
  if (!nTz) return '';
  const who = nTz === 1 ? 'The Tezos creator will receive this XTZ in their account' : 'Tezos creators will receive this XTZ in their accounts';
  const notL1 = tezosxNet().testnet ? `, not ${payNet().label}` : '';
  return `${who} on ${xName()}${notL1}.`;
}

/* Fingerprint for an in-flight or finished 0x pre-check (SX-08): Tezos X network, EVM RPC, and
   each EVM recipient's address and share. Stale async results with a different tag are ignored. */
export function evmRecipientCheckTag(plan, netKey, evmRpc) {
  const evm = (plan && plan.recipients || []).filter(r => r && r.kind === 'evm');
  const body = evm.map(r => `${String(r.addr).toLowerCase()}:${r.mutez}`).join('|');
  return `${netKey || ''}|${evmRpc || ''}|${body}`;
}

/* What the dialog says about the 0x pre-check (js/evmcheck.js), as data the overlay draws.
   `check` is undefined while it runs, else the object from checkEvmRecipients() (plus optional `tag`).
     block: keep the send button off. True while checking, and when a recipient refuses.
     note:  the line under the button when blocked ('' otherwise).
     warn:  an advisory line for the warnings box ('' if none). Never blocks.
   A recipient the node could not answer for is only a warning: a flaky node must not stop a valid
   garden, and the wallet's own refusal (explainSendError) is still there behind it. */
export function recipientCheckView(check, plan, expectTag = null) {
  const evm = plan.recipients.filter(r => r.kind === 'evm');
  if (!evm.length) return { block: false, loading: false, note: '', warn: '' };
  const checking = { block: true, loading: true, note: 'Checking that each EVM creator can receive tez…', warn: '' };
  if (!check) return checking;
  if (check.tag && expectTag && check.tag !== expectTag) return checking;
  const label = addr => {
    const r = evm.find(x => x.addr.toLowerCase() === String(addr).toLowerCase());
    const s = shortAddr(addr);
    return r && r.name && r.name !== s ? `${r.name} (${s})` : s;
  };
  const refusing = check.refusing || [], unknown = check.unknown || [];
  if (refusing.length) {
    const one = refusing.length === 1;
    return {
      block: true, loading: false, warn: '',
      note: `${one ? 'This 0x address' : 'These 0x addresses'} can't receive tez: ${refusing.map(label).join(', ')}. Remove ${one ? 'it' : 'them'} to continue.`,
    };
  }
  if (unknown.length) {
    const one = unknown.length === 1;
    return {
      block: false, loading: false, note: '',
      warn: `[!] Couldn't check whether ${one ? '1 EVM creator' : unknown.length + ' EVM creators'} can receive tez.`,
    };
  }
  return { block: false, loading: false, note: '', warn: '' };
}

/* The "Balance" row under the wallet, as data the overlay draws: just the balance (owner, 23 Dec 2026: "the balance
   should just be balance"). What a short send needs, and where to get more, is the note under the send button
   (shortNote). If the balance could not be read it says so and offers a retry, and never shows a guess. */
export function balanceView(check) {
  if (check.unknown) return { text: 'unavailable', retry: true };
  const text = `${formatMutez(check.balance)} XTZ`;
  return check.ok ? { text } : { text, short: true };
}
/* Where the paying account can get tez: a network's `bridge` for a Tezos wallet, its `faucet` for an EVM wallet, else
   whichever one it has (23 Dec 2026: on Etherlink Shadownet the faucet only funds a 0x account); null when neither. */
export function fundLink(net, kind = 'tezos') {
  const order = kind === 'evm' ? ['faucet', 'bridge'] : ['bridge', 'faucet'];
  const k = order.find(x => net && net[x]);
  return k ? { href: net[k], linkText: k } : null;
}
/* The note under the send button when the balance is short, as { before, link, after } for the overlay to draw (link
   is { href, linkText } or null). It starts with what the send needs, `need` in mutez from checkBalance or
   evmBalanceCheck (pot plus the fee reserve). A tz account sent to a bridge is told which tab, and that the wallet's
   EVM balance doesn't count (owner, 23 Dec 2026: Temple showed 0.897 XTZ for its EVM account while the dialog said 0). */
export function shortNote(net, kind, need) {
  const needs = `This send needs about ${formatMutez(need)} XTZ`;
  const xtz = net && net.testnet ? 'test XTZ' : 'XTZ';   // real tez on mainnet is not "test XTZ" (24 Dec 2026)
  const l = fundLink(net, kind);
  if (!l) return { before: needs + '.', link: null, after: '' };
  if (l.linkText === 'bridge' && kind === 'tezos')
    return { before: needs + ` in this tz account. Add ${xtz} with the `, link: l, after: " (Michelson tab). Your wallet's EVM balance doesn't count here." };
  return { before: needs + `. Get ${xtz} from the `, link: l, after: '.' };
}

/* Wallets wrap the same failure in different shapes (Temple nests the node's error several levels
   deep; Kukai gives only a code). Collect the short identifying fields of an error and everything
   nested in it, and nothing else: matching on the whole object would catch unrelated words such as
   "balance_updates" in an operation dump. */
const ERR_FIELDS = ['message', 'errorType', 'name', 'id', 'error_message', 'errorDetails', 'description', 'title', 'type', 'code'];
const SKIP_KEYS = new Set(['operationsWithResults', 'metadata', 'operation_result', 'internal_operation_results', 'balance_updates', 'parameters', 'value']);
function errorText(e, depth = 0, seen = new Set()) {
  if (e === null || e === undefined || depth > 6) return '';
  if (typeof e === 'string') return e;
  if (typeof e !== 'object' || seen.has(e)) return '';
  seen.add(e);
  let out = '';
  for (const f of ERR_FIELDS) if (typeof e[f] === 'string') out += ' ' + e[f];
  // Wallets nest the real error under different keys (`errors`, `error`, `lastError`, `cause`...),
  // so follow any key that holds an error-like object or an array of them. What is READ from each
  // level is still only the short identifying fields above, and the operation dump (the
  // `operationsWithResults` and `metadata` branches, full of words like "balance_updates") is
  // never walked for text.
  for (const k of Object.keys(e)) {
    if (SKIP_KEYS.has(k)) continue;
    const v = e[k];
    if (Array.isArray(v)) v.forEach(x => { out += ' ' + errorText(x, depth + 1, seen); });
    else if (v && typeof v === 'object') out += ' ' + errorText(v, depth + 1, seen);
  }
  return out;
}

/* Temple's error carries the node's whole simulation, including which internal operation failed.
   When a cross-runtime call to a 0x address is the one that failed, return that address, so the
   user is told which recipient to remove. Returns '' when the error does not say (Kukai's does not). */
export function failedEvmRecipient(e, depth = 0, seen = new Set()) {
  if (!e || typeof e !== 'object' || depth > 8 || seen.has(e)) return '';
  seen.add(e);
  const internals = e.internal_operation_results;
  if (Array.isArray(internals)) {
    for (const op of internals) {
      const v = op && op.parameters && op.parameters.entrypoint === 'call_evm' ? op.parameters.value : null;
      const to = v && v.args && v.args[0] && v.args[0].string;
      if (op && op.result && op.result.status === 'failed' && typeof to === 'string' && /^0x[0-9a-fA-F]{40}$/.test(to)) return to;
    }
  }
  for (const k of Object.keys(e)) {
    const v = e[k];
    const found = Array.isArray(v) ? v.map(x => failedEvmRecipient(x, depth + 1, seen)).find(Boolean) : (v && typeof v === 'object' ? failedEvmRecipient(v, depth + 1, seen) : '');
    if (found) return found;
  }
  return '';
}

/* What the user is told when the wallet could not send. Every message says what is known, and none
   sends them to fix something that is not the cause. */
export function explainSendError(e) {
  // This runs while the user is already looking at a failure, so it must never throw itself: an error
  // object with a throwing getter, or one nobody foresaw, still gets the plain fallback message.
  try { return explainSendErrorUnsafe(e); }
  catch (_) { return 'The wallet reported an error, so nothing is known to have been sent. Try again.'; }
}
function explainSendErrorUnsafe(e) {
  if (e && e.code === 'WRONG_NETWORK') return `That wallet account is on a different network. Switch it to ${xName()} in the wallet.`;
  const t = errorText(e);
  // a recipient the network would not pay: the node's own estimation failed on the cross-runtime call
  if (/gateway_error|Cross-runtime call failed|Gateway problem|Invalid EVM address|BAD_RECIPIENT/i.test(t)) {
    const who = failedEvmRecipient(e);
    return "The network refused this garden while checking it, so nothing was sent and no one was paid. " +
      (who ? `The 0x address ${who.slice(0, 6)}…${who.slice(-4)} can't receive tez (it is probably a smart contract that doesn't accept it). Remove it and try again.`
        : "One of the EVM creators can't receive tez (for example a smart contract that doesn't accept it). The wallet doesn't say which one. Remove any 0x address you aren't sure is an ordinary wallet and try again.");
  }
  if (/SUM_MISMATCH|ZERO_AMOUNT|EMPTY|TOO_MANY/.test(t)) {
    return 'The contract refused these amounts. That should not happen and is a bug in Sprinkler X. Nothing was sent.';
  }
  if (/balance_too_low|insufficient|not enough/i.test(t)) {
    return "The wallet reports the account doesn't have enough on Tezos X for this and the fees. Nothing was sent.";
  }
  // a bare "parameters invalid" is ambiguous: an unfunded wallet gives the same code (docs/TEZOSX_SPIKES.md)
  if (/PARAMETERS_INVALID/i.test(t)) {
    return "Your wallet refused this and didn't say why. Your balance looked enough, so a likely cause is a recipient that can't receive tez, such as an EVM smart contract. No transaction was reported, so nothing is known to have been sent.";
  }
  return 'The wallet reported an error, so nothing is known to have been sent. Try again.';
}

const isCancel = e => !!e && (e.errorType === 'ABORTED_ERROR' || /abort|reject|cancel|denied/i.test(String(e.message || '')));

/* Did the wallet refuse BEFORE sending? Only these say so for certain (security review SX-01, 24 Dec 2026): the
   account is on another network, a Beacon error type that is raised before anything is broadcast, or the node's
   own simulation refusing (the patterns explainSendError reads). Anything else, a lost connection, a timeout, a
   BROADCAST_ERROR or UNKNOWN_ERROR, may have come after the operation reached the network: the send is "unknown",
   never "nothing was sent". Used by the L1 route too (js/overlay.js). */
const PRE_BROADCAST = new Set(['NETWORK_NOT_SUPPORTED', 'NO_ADDRESS_ERROR', 'NO_PRIVATE_KEY_FOUND_ERROR', 'NOT_GRANTED_ERROR',
  'PARAMETERS_INVALID_ERROR', 'TOO_MANY_OPERATIONS', 'TRANSACTION_INVALID_ERROR', 'SIGNATURE_TYPE_NOT_SUPPORTED']);
export function refusedBeforeSending(e) {
  try {
    if (!e) return false;
    if (e.code === 'WRONG_NETWORK' || e.code === 'ACCOUNT_CHANGED' || PRE_BROADCAST.has(e.errorType)) return true;
    const t = errorText(e);
    return /gateway_error|Cross-runtime call failed|Gateway problem|Invalid EVM address|BAD_RECIPIENT|balance_too_low|PARAMETERS_INVALID/i.test(t)
      || /SUM_MISMATCH|ZERO_AMOUNT|TOO_MANY/.test(t);
  } catch (_) { return false; }
}

/* Plan the garden, check it against what the dialog showed, then send. `deps`:
     getBalance(rpc, address) -> BigInt | null
     sendOperation(op) -> hash                 (throws if the wallet refuses)
     waitForOperation(api, hash) -> { state }  (applied | failed | timeout)

   Returns a status; it never throws for an expected outcome:
     refused   the garden cannot be planned (reason)
     changed   the garden is not what the dialog showed: nothing was sent
     funds     the balance cannot cover it (check)
     cancelled the user said no in the wallet
     error     the wallet refused before sending (refusedBeforeSending): nothing was sent (error)
     unknown   the wallet was asked and gave no clear answer (an error after asking, or no hash): it may have sent
     unknown-hash   the wallet returned something that is not an operation hash: it may have sent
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
  // the send may be in flight from here on: the caller records it (js/pending.js) before the wallet is asked
  if (typeof deps.beforeSign === 'function') deps.beforeSign();
  try { hash = await deps.sendOperation(op); }
  catch (e) {
    if (isCancel(e)) return { status: 'cancelled' };
    return refusedBeforeSending(e) ? { status: 'error', error: e, plan } : { status: 'unknown', error: e, plan };
  }
  // The hash goes into an explorer link and is polled against the indexer, so it must look like one.
  // This is checked AFTER sending: a wallet that returned something else, or nothing, has still been
  // asked to sign, so the outcome is unknown, not "nothing sent" (the caller shows no second send for it).
  if (!hash) return { status: 'unknown', error: new Error('the wallet did not return an operation hash'), plan };
  if (!isOperationHash(hash)) return { status: 'unknown-hash', plan };
  if (typeof deps.onSent === 'function') { try { deps.onSent(hash); } catch (e) { /* display only */ } }

  const outcome = await deps.waitForOperation(net.api, hash, { expect: { payer: address, contract: net.contract, plan } });
  // indexer says applied but the operation is not this payment: never success (security review SX-04)
  if (outcome.state === 'mismatch') return { status: 'unknown-hash', plan };
  return { status: outcome.state, hash, plan, outcome };
}
