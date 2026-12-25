/* Name and avatar for a pasted 0x address, and exact-name lookup to an address, from Web3.bio
   (CORS-open, no key). Reverse names are display only: the address is what gets paid.

   The API returns every profile linked to an address or a name, and some entries carry a DIFFERENT
   address or identity (a Basename or Farcaster account that merely links to it). Reverse lookup
   uses an entry only when its own address equals the pasted one. Forward lookup uses an entry only
   when its identity and platform match the typed name, then pays that resolved 0x. Prefix and
   look-alike search are not done. An entry with no name, or a bare "ethereum" entry, is ignored:
   an address with no profile keeps its short form. */

import { checkEvmAddress } from './evm-address.js';

const BASE = 'https://api.web3.bio/ns/';
const DOMAIN = 'https://api.web3.bio/domain/';
const PRIORITY = ['ens', 'basenames', 'lens', 'farcaster'];   // first match wins; ENS is the most established
const cache = new Map();
const nameCache = new Map();

/* Names come from public registries anyone can write to: strip control, zero-width and bidi-override
   characters (they can reorder or hide text), collapse whitespace and cap the length. */
const UNSAFE = /[\u0000-\u001f\u007f-\u009f\u00ad\u061c\u180e\u200b-\u200f\u2028-\u202e\u2060-\u206f\ufeff\ufff9-\ufffb]/g;
export const cleanName = s => String(s ?? '').replace(UNSAFE, '').replace(/\s+/g, ' ').trim().slice(0, 40);

/* only https avatars, as everywhere else in the app (a data: or javascript: URL is dropped) */
export const safeAvatar = u => (typeof u === 'string' && /^https:\/\/[^\s"'<>]+$/.test(u) && u.length < 500 ? u : null);

/* entries: the API's JSON; addr: the address that was asked about. Returns { name, avatar, source } or null. */
export function pickProfile(entries, addr) {
  if (!Array.isArray(entries) || typeof addr !== 'string') return null;
  const want = addr.toLowerCase();
  const mine = entries.filter(e => e && typeof e === 'object' && typeof e.address === 'string' && e.address.toLowerCase() === want && PRIORITY.includes(e.platform));
  for (const p of PRIORITY) {
    const e = mine.find(x => x.platform === p);
    if (!e) continue;
    const name = cleanName(e.displayName || e.identity);
    if (name) return { name, avatar: safeAvatar(e.avatar), source: p };
  }
  return null;
}

/* null when there is no profile or the lookup failed. Never throws, never blocks longer than `timeoutMs`,
   and caches both hits and misses for the session so a pasted list is not re-asked. */
export async function lookupEvmProfile(addr, { fetchFn = fetch, timeoutMs = 6000 } = {}) {
  const key = String(addr).toLowerCase();
  if (cache.has(key)) return cache.get(key);
  let result = null;
  const ctl = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timer = ctl ? setTimeout(() => ctl.abort(), timeoutMs) : null;
  try {
    const r = await fetchFn(BASE + encodeURIComponent(key), ctl ? { signal: ctl.signal } : undefined);
    if (r.ok) result = pickProfile(await r.json(), key);
    else if (r.status === 429 || r.status >= 500) return null;     // rate-limited or down: do not cache, may work later
  } catch (e) { return null; }                                    // offline or timed out: same
  finally { if (timer) clearTimeout(timer); }
  cache.set(key, result);
  return result;
}

export const _clearCache = () => { cache.clear(); nameCache.clear(); };   // for tests

/* Exact EVM identities only. A bare word is left to Tezos search; a look-alike or prefix is not a hit.
   .base.eth is checked before .eth, so a Basename is not treated as an ENS name. Farcaster names
   need the .farcaster suffix, because a handle such as vitalik.eth is a different account from ENS. */
const LABEL = '[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?';
const ENS_NAME = new RegExp(`^(?:${LABEL}\\.)+eth$`, 'i');
const BASE_NAME = new RegExp(`^(?:${LABEL}\\.)+base\\.eth$`, 'i');
const LENS_NAME = new RegExp(`^${LABEL}\\.lens$`, 'i');
const FARCASTER_NAME = new RegExp(`^(?:${LABEL}\\.)+farcaster$`, 'i');

export function parseEvmName(input) {
  const raw = String(input ?? '').trim();
  if (!raw || raw.length > 80) return null;
  const name = raw.toLowerCase();
  if (BASE_NAME.test(name)) return { name, platform: 'basenames', query: name, domain: true };
  if (ENS_NAME.test(name)) return { name, platform: 'ens', query: name, domain: true };
  if (LENS_NAME.test(name)) return { name, platform: 'lens', query: name, domain: false };
  if (FARCASTER_NAME.test(name)) return { name, platform: 'farcaster', query: name.replace(/\.farcaster$/i, ''), domain: false };
  return null;
}

const sameIdentity = (got, want, platform) => {
  const a = String(got || '').trim().toLowerCase();
  const b = String(want || '').trim().toLowerCase();
  if (!a || !b) return false;
  if (a === b) return true;
  // Web3.bio stores Farcaster handles without the .farcaster suffix the docs use for lookup
  return platform === 'farcaster' && (a + '.farcaster' === b || a === b.replace(/\.farcaster$/, ''));
};

const asEntries = body => Array.isArray(body) ? body : (body && typeof body === 'object' ? [body] : []);

/* Pick the one profile whose identity and platform match the typed name. Returns the entry or null. */
export function pickExactProfile(body, parsed) {
  if (!parsed) return null;
  const hits = asEntries(body).filter(e => e && typeof e === 'object' && e.platform === parsed.platform && sameIdentity(e.identity, parsed.name, parsed.platform));
  return hits.length === 1 ? hits[0] : (hits.find(e => sameIdentity(e.identity, parsed.query, parsed.platform)) || null);
}

const checksummed = addr => {
  const r = checkEvmAddress(String(addr || ''));
  return r.ok ? r.address : null;
};

async function fetchJson(url, fetchFn, signal) {
  const r = await fetchFn(url, signal ? { signal } : undefined);
  if (r.status === 429 || r.status >= 500) { const err = new Error('unavailable'); err.retry = true; throw err; }
  if (!r.ok) return null;
  return r.json();
}

/* Resolve an exact EVM name to the address it pays. null on a miss, a mismatch, or a failure.
   Domain platforms (ENS, Basenames) also need a resolvedAddress that matches the profile, so an
   owner record with no payment address is refused. */
export async function lookupEvmName(input, { fetchFn = fetch, timeoutMs = 6000 } = {}) {
  const parsed = parseEvmName(input);
  if (!parsed) return null;
  if (nameCache.has(parsed.name)) return nameCache.get(parsed.name);
  const ctl = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timer = ctl ? setTimeout(() => ctl.abort(), timeoutMs) : null;
  let result = null;
  try {
    const nsUrl = BASE + parsed.platform + '/' + encodeURIComponent(parsed.query);
    const profileBody = await fetchJson(nsUrl, fetchFn, ctl && ctl.signal);
    const profile = pickExactProfile(profileBody, parsed);
    const profileAddr = profile && checksummed(profile.address);
    if (!profile || !profileAddr) { nameCache.set(parsed.name, null); return null; }
    let pay = profileAddr;
    if (parsed.domain) {
      const domain = await fetchJson(DOMAIN + encodeURIComponent(parsed.name), fetchFn, ctl && ctl.signal);
      if (!domain || typeof domain !== 'object' || Array.isArray(domain)) { nameCache.set(parsed.name, null); return null; }
      if (domain.platform !== parsed.platform || !sameIdentity(domain.identity, parsed.name, parsed.platform)) { nameCache.set(parsed.name, null); return null; }
      const resolved = checksummed(domain.resolvedAddress);
      if (!resolved || resolved.toLowerCase() !== profileAddr.toLowerCase()) { nameCache.set(parsed.name, null); return null; }
      pay = resolved;
    }
    result = { name: parsed.name, address: pay, avatar: safeAvatar(profile.avatar), platform: parsed.platform };
  } catch (e) {
    if (e && e.retry) return null;
    return null;
  } finally { if (timer) clearTimeout(timer); }
  nameCache.set(parsed.name, result);
  return result;
}
