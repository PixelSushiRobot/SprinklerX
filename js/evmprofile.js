/* Name and avatar for a pasted 0x address, from Web3.bio (CORS-open, no key). Display only: the
   address is what gets paid, and nothing here is ever used to decide who is paid.

   The API returns every profile linked to the address, and some entries carry a DIFFERENT address
   (a Basename or Farcaster account that merely links to it). Only an entry whose own address equals
   the pasted one is used, so a name is shown only if it resolves back to this address. An entry with
   no name, or a bare "ethereum" entry, is ignored: an address with no profile keeps its short form. */

const BASE = 'https://api.web3.bio/ns/';
const PRIORITY = ['ens', 'basenames', 'lens', 'farcaster'];   // first match wins; ENS is the most established
const cache = new Map();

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

export const _clearCache = () => cache.clear();   // for tests
