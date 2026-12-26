/* The payout plan — one frozen snapshot of who gets exactly how many mutez.

   Built once, when the confirm dialog opens. The confirm table, the transaction that gets
   signed and the success screen all read this same object, so what the user reviews is
   what the contract is asked to pay. Nothing here touches the DOM or the network.

   Rounding is cumulative flooring in BigInt mutez:

       share_i = floor(pot * C_i / W) - floor(pot * C_(i-1) / W)

   where w_i are integer weights, C_i their running total and W = C_n. The shares add up to
   exactly the pot by construction (the sum telescopes to floor(pot * W / W) = pot), and each
   is within one mutez of its ideal pot * w_i / W. Both routes use it: the Tezos X call and,
   since 14 Dec 2026, the plain Tezos batch in overlay.js, which used to floor each share and
   hand the remainder to the largest (the old payoutMutez, now removed). */

import { checkEvmAddress } from './evm-address.js';

export const MUTEZ_PER_TEZ = 1_000_000n;
export const MAX_RECIPIENTS = 80;   // product cap; SprinklerTz itself rejects more than 100 (TOO_MANY)
const TZ_ADDR = /^(tz1|tz2|tz3|KT1)[1-9A-HJ-NP-Za-km-z]{33}$/;

/* SX-06: last gate before a plan is frozen — canonical 0x/tz forms, no zero address, no dupes. */
export function validateRecipient(kind, addr) {
  const k = kind === 'evm' ? 'evm' : 'tz';
  if (k === 'evm') {
    const r = checkEvmAddress(String(addr ?? ''));
    if (!r.ok) return r;
    return { ok: true, addr: r.address };
  }
  const a = String(addr ?? '').trim();
  if (!TZ_ADDR.test(a)) return { ok: false, reason: 'not a valid Tezos address' };
  return { ok: true, addr: a };
}

/* "90" -> 90000000n, "1.5" -> 1500000n. Plain decimal only, at most 6 decimals: anything
   else (1e2, 0.0000001, "abc") is refused instead of rounded, so the pot is exactly what the
   user typed. Returns { mutez } or { error }. */
export function parsePotMutez(text) {
  const s = String(text ?? '').trim();
  const m = /^(\d+)(?:\.(\d{1,6}))?$/.exec(s);
  if (!m) return { error: 'Enter the pot as a plain number, with at most 6 decimals.' };
  const mutez = BigInt(m[1]) * MUTEZ_PER_TEZ + BigInt((m[2] || '').padEnd(6, '0') || '0');
  if (mutez <= 0n) return { error: 'The pot must be more than zero.' };
  return { mutez };
}

/* integer weights from computeSplit()'s percentages (which sum to 100). 1e6 per percent keeps
   six digits of the weighting; the floor of 1 stops a tiny weight from vanishing. */
export const weightsFromPercent = percents => percents.map(p => BigInt(Math.max(1, Math.round(p * 1e6))));

/* cumulative flooring. pot: BigInt, weights: BigInt[] (all > 0). Returns BigInt[]. */
export function splitAmounts(pot, weights) {
  if (typeof pot !== 'bigint' || pot < 0n) throw new TypeError('pot must be a non-negative BigInt');
  if (!weights.length) return [];
  let W = 0n;
  for (const w of weights) {
    if (typeof w !== 'bigint' || w <= 0n) throw new TypeError('weights must be positive BigInts');
    W += w;
  }
  const out = [];
  let cum = 0n, prev = 0n;
  for (const w of weights) {
    cum += w;
    const cur = (pot * cum) / W;     // BigInt division floors for non-negative operands
    out.push(cur - prev);
    prev = cur;
  }
  return out;
}

/* 1500000n -> "1.5", 90000000n -> "90", 1n -> "0.000001". Exact: no float, trailing zeros trimmed. */
export function formatMutez(m) {
  const v = BigInt(m), neg = v < 0n, a = neg ? -v : v;
  const whole = a / MUTEZ_PER_TEZ, frac = (a % MUTEZ_PER_TEZ).toString().padStart(6, '0').replace(/0+$/, '');
  return (neg ? '-' : '') + whole.toString() + (frac ? '.' + frac : '');
}

/* A stable fingerprint of what a plan pays. The confirm dialog keeps the plan it showed, and
   just before signing the garden is rebuilt into a fresh plan: if the two keys differ, something
   changed the garden under the dialog and nothing is signed. */
export const planKey = plan => JSON.stringify([plan.potMutez.toString(), plan.recipients.map(r => [r.kind, r.addr, r.mutez.toString()])]);

/* A rough fee reserve for the Tezos X route, from the Previewnet estimates in
   docs/TEZOSX_SPIKES.md (a 100-recipient operation: about 29k mutez of fee plus up to 25.7k of
   storage burn for brand-new tz accounts; a 0x recipient needs no storage). It is deliberately a
   little high. The wallet shows the exact fee when it signs; this only stops a send that would
   obviously fail for lack of funds, which wallets report as an unhelpful "parameters invalid". */
export const feeReserveMutez = (nTz, nEvm) => BigInt(3000 + 600 * nTz + 300 * nEvm);

/* balance: BigInt mutez or null (unknown). Returns { ok, balance, need, reserve, short }. */
export function checkBalance(balance, plan) {
  const nEvm = plan.recipients.filter(r => r.kind === 'evm').length;
  const reserve = feeReserveMutez(plan.recipients.length - nEvm, nEvm);
  const need = plan.potMutez + reserve;
  if (balance === null || balance === undefined) return { ok: false, unknown: true, need, reserve };
  return { ok: balance >= need, balance, need, reserve, short: balance >= need ? 0n : need - balance };
}

const deepFreeze = o => { Object.values(o).forEach(v => { if (v && typeof v === 'object') deepFreeze(v); }); return Object.freeze(o); };

/* creators: the garden, in order. percents: computeSplit()'s output for it. potText: the
   amount field's value. Returns { plan } or { error: { code, message } }.

   codes: no-recipients, not-ready (a creator is still resolving or has an error), pot,
          too-many, pot-too-small (some share would be 0 mutez; the contract refuses those),
          bad-recipient, duplicate-recipient */
export function buildPlan(creators, percents, potText) {
  const fail = (code, message) => ({ error: { code, message } });
  if (!creators.length) return fail('no-recipients', 'Add at least one recipient.');
  if (creators.length > MAX_RECIPIENTS) return fail('too-many', `A garden holds at most ${MAX_RECIPIENTS} recipients.`);
  if (percents.length !== creators.length) throw new Error('percents must match creators');
  const bad = creators.filter(c => !c.addr || c._loading || c._err);
  if (bad.length) return fail('not-ready', 'Some recipients are still resolving or have an error.');

  const pot = parsePotMutez(potText);
  if (pot.error) return fail('pot', pot.error);

  const amounts = splitAmounts(pot.mutez, weightsFromPercent(percents));
  const zero = amounts.findIndex(a => a === 0n);
  if (zero >= 0) {
    return fail('pot-too-small', `That pot is too small to give all ${creators.length} recipients at least 1 mutez. Raise it or remove recipients.`);
  }
  const seen = new Set();
  const recipients = [];
  for (let i = 0; i < creators.length; i++) {
    const c = creators[i];
    const kind = c.kind || 'tz';
    const v = validateRecipient(kind, c.addr);
    if (!v.ok) {
      const why = kind === 'evm' ? `This 0x address can't be paid: ${v.reason}.` : `Recipient ${i + 1} isn't a valid Tezos address.`;
      return fail('bad-recipient', why);
    }
    const key = kind === 'evm' ? v.addr.toLowerCase() : v.addr;
    if (seen.has(key)) return fail('duplicate-recipient', 'Each recipient must be a different address.');
    seen.add(key);
    recipients.push({ id: c.id, kind, addr: v.addr, name: c.name, mutez: amounts[i] });
  }
  return { plan: deepFreeze({ potMutez: pot.mutez, recipients }) };
}
