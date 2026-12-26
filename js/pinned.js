/* SX-03 (24 Dec 2026): saved lists and drafts pay the stored address; tokens are looked
   up again only for display. If a name or campaign slug now resolves elsewhere, the UI
   marks it but payment stays on the pinned address. */

import { makeCreator, makeEvmCreator, looksLikeEvm } from './state.js';

const TZ = /^(tz1|tz2|tz3|KT1)[1-9A-HJ-NP-Za-km-z]{33}$/;
const isSlug = t => /^[a-z0-9][a-z0-9-]{1,60}$/i.test(t);
const slugInput = t => {
  const s = String(t || '').trim();
  return s && isSlug(s) && !TZ.test(s) && !looksLikeEvm(s);
};

export const addrsEqual = (a, b, kind = 'tz') => {
  if (!a || !b) return false;
  return kind === 'evm' ? String(a).toLowerCase() === String(b).toLowerCase() : a === b;
};

/* One stored recipient row → a creator with addr pinned, or null if the pin is unusable. */
export function creatorFromPinned(entry) {
  if (!entry || typeof entry !== 'object') return null;
  const input = String(entry.input || '').trim();
  let pinned = String(entry.address || '').trim();

  if (!pinned) {
    if (!input) return null;
    return makeCreator(input);   // legacy rows: no pin, same as a fresh add
  }

  if (looksLikeEvm(pinned)) {
    const built = makeEvmCreator(pinned);
    if (!built.creator) return null;
    const c = built.creator;
    c._pinnedAddr = c.addr;
    c._input = input || c.addr;
    if (slugInput(input)) { c._slug = input; c._named = true; c.id = input.toLowerCase(); }
    if (entry.name) { c.name = entry.name; c._named = true; }
    if (entry.avatar) c.avatar = entry.avatar;
    c._loading = false;
    return c;
  }

  if (!TZ.test(pinned)) return null;
  const base = (input && makeCreator(input)) || makeCreator(pinned);
  if (!base || base.kind !== 'tz') return null;
  const c = base;
  c.addr = pinned;
  c._pinnedAddr = pinned;
  c._loading = false;
  if (slugInput(input)) { c._slug = input; c._named = true; c.id = input.toLowerCase(); c._l1Addr = pinned; c._xPending = true; }
  else if (input && /\.tez$/i.test(input)) { c._input = input; c._isAddr = false; c.id = input.toLowerCase(); }
  if (entry.name) { c.name = entry.name; c._named = true; }
  if (entry.avatar) c.avatar = entry.avatar;
  return c;
}

export const driftLabel = (c, short = a => a) => {
  if (!c || !c._resolverDrift || !c.addr) return '';
  return `Name/campaign now points to ${short(c._resolverDrift)} — paying ${short(c.addr)} (saved address).`;
};