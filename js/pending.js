/* The one send that may be in flight (security review SX-01, 24 Dec 2026).

   A send is recorded right before the wallet is asked to sign, on every route (L1, Tezos X from a Tezos wallet,
   Tezos X from an EVM wallet), and cleared only on a definite outcome: applied, failed on chain, cancelled in the
   wallet, or refused before broadcasting. Anything else (no hash, an odd hash, a lost connection, a timeout) leaves
   it in place, and while it is there the dialog will not send anything: closing the dialog, reconnecting or
   reloading the page does not clear it, because it lives in local storage. It ends when the network confirms the
   recorded hash (js/overlay.js checks once each time the dialog opens), or when the user says they checked their
   wallet's history and it was not sent.

   Storage can be unavailable (private mode): the record is then kept in memory for the page's lifetime, so the
   dialog is still paused until a reload. Everything read back is checked; a malformed record is ignored. */

import { store } from './store.js';
import { NETS } from './config.js';

const V = 1;
const ROUTES = ['l1', 'tezosx', 'evm'];
const OP_HASH = /^o[1-9A-HJ-NP-Za-km-z]{50}$/;
const TX_HASH = /^0x[0-9a-fA-F]{64}$/;
let mem = null;

function valid(p) {
  if (!p || typeof p !== 'object' || p.v !== V) return null;
  if (!ROUTES.includes(p.route) || !Object.prototype.hasOwnProperty.call(NETS, p.net)) return null;
  if (typeof p.at !== 'number' || !Number.isFinite(p.at)) return null;
  const hashOk = p.hash === null || (p.route === 'evm' ? TX_HASH : OP_HASH).test(String(p.hash));
  return {
    v: V, route: p.route, net: p.net, at: p.at,
    payer: typeof p.payer === 'string' ? p.payer.slice(0, 64) : '',
    key: typeof p.key === 'string' ? p.key : '',
    pot: typeof p.pot === 'string' && /^\d{1,12}(\.\d{1,6})?$/.test(p.pot) ? p.pot : '',
    n: Number.isInteger(p.n) && p.n > 0 && p.n <= 100 ? p.n : 0,
    hash: hashOk ? p.hash : null,
  };
}

/* the recorded send, or null */
export function pendingSend() { return valid(store.pending.get()) || valid(mem); }

/* record a send about to be signed: { route, net, payer, key (planKey), pot (text), n } */
export function beginSend({ route, net, payer, key, pot, n, now = Date.now() }) {
  const p = { v: V, route, net, payer, key, pot, n, at: now, hash: null };
  mem = p;
  store.pending.set(p);
}

/* the wallet returned a hash for the recorded send: keep it, so the send can be checked later */
export function noteSentHash(hash) {
  const p = pendingSend(); if (!p) return;
  if (!(p.route === 'evm' ? TX_HASH : OP_HASH).test(String(hash))) return;   // a hash of the wrong shape is never stored
  p.hash = hash;
  mem = p;
  store.pending.set(p);
}

/* a definite outcome: nothing is in flight any more */
export function settleSend() { mem = null; store.pending.clear(); }

/* Which outcomes end the record. Statuses from js/tezosx.js execute and js/evmsend.js executeEvm. A status not
   listed (unknown, unknown-hash, timeout, or anything new) keeps the dialog paused. */
const DEFINITE = new Set(['applied', 'failed', 'cancelled', 'error', 'refused', 'changed', 'network', 'funds', 'account']);
export const endsPending = status => DEFINITE.has(status);
