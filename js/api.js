import { TZKT } from './config.js';
import { creators } from './state.js';
import { renderAll } from './grid.js';
import { syncConfirmReady } from './overlay.js';
import { isValidTezosAddress } from './base58check.js';
import { lookupEvmProfile } from './evmprofile.js';
import { addrsEqual } from './pinned.js';
import { etherlinkXtzAddress } from './route.js';

const clampN = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
// ipfs.io stopped serving hotlinked images in Sept 2026. Filebase's public gateway sends CORS headers,
// which the garden card needs (js/garden.js).
const IPFS_GATEWAY = 'https://ipfs.filebase.io/ipfs/';
const OLD_IPFS_GATEWAY = 'https://ipfs.io/ipfs/';
export const ipfsURL = u => !u ? null : (u.startsWith('ipfs://') ? IPFS_GATEWAY + u.slice(7) : u);
// saved lists can still hold avatar URLs on the retired gateway
export const currentAvatar = u => (typeof u === 'string' && u.startsWith(OLD_IPFS_GATEWAY)) ? IPFS_GATEWAY + u.slice(OLD_IPFS_GATEWAY.length) : u;
// objkt avatar CDN: returns the wallet's custom avatar if set, else a generated default
const objktAvatar = a => 'https://avatar.objkt.com/v1/' + a;
async function fetchJSON(url, opts) { const r = await fetch(url, opts); if (!r.ok) throw new Error('http ' + r.status); return r.json(); }

/* objkt holder profile (alias + avatar) by address, batched: calls made in the same
   tick — every visible steward, or a whole pasted list of creators — coalesce into one
   holder(where:{address:{_in:[…]}}) query, and each address is cached for the session.
   This is the single objkt-profile path for both stewards and creators. */
const objktProfileCache = new Map();
let profQueue = new Map(), profTimer = null;
function objktProfile(addr) {
  if (!addr) return Promise.resolve({ alias: null, logo: null });
  if (objktProfileCache.has(addr)) return Promise.resolve(objktProfileCache.get(addr));
  if (profQueue.has(addr)) return profQueue.get(addr).promise;
  let resolve; const promise = new Promise(r => (resolve = r));
  profQueue.set(addr, { promise, resolve });
  if (!profTimer) profTimer = setTimeout(flushProfiles, 0);
  return promise;
}
function flushProfiles() {
  profTimer = null;
  const batch = profQueue; profQueue = new Map();
  fetch('https://data.objkt.com/v3/graphql', {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ query: 'query($a:[String!]){holder(where:{address:{_in:$a}}){address alias logo}}', variables: { a: [...batch.keys()] } })
  }).then(r => r.json()).catch(() => null).then(j => {
    const found = new Map();
    for (const h of (j && j.data && j.data.holder) || []) found.set(h.address, { alias: h.alias || null, logo: h.logo ? ipfsURL(h.logo) : null });
    for (const [addr, { resolve }] of batch) { const prof = found.get(addr) || { alias: null, logo: null }; objktProfileCache.set(addr, prof); resolve(prof); }
  });
}

/* a whale-sized paste resolves up to 80 creators at once — each one is a few TzKT
   calls, so cap how many resolve in parallel (the public APIs rate-limit bursts), and
   coalesce the re-render each one triggers into one per frame */
const ENRICH_PARALLEL = 6;
let enrichInflight = 0; const enrichWaiting = [];
function enrichSlot() { if (enrichInflight < ENRICH_PARALLEL) { enrichInflight++; return Promise.resolve(); } return new Promise(r => enrichWaiting.push(r)); }
function enrichDone() { const next = enrichWaiting.shift(); if (next) next(); else enrichInflight--; }
let renderQueued = false;
function renderSoon() { if (renderQueued) return; renderQueued = true; requestAnimationFrame(() => { renderQueued = false; renderAll(); syncConfirmReady(); }); }

/* resolve address / .tez name, pull activity + balance, real avatar */
export async function enrichCreator(c) {
  await enrichSlot();
  try { await enrichOne(c); } finally { enrichDone(); }
  renderSoon();
}
/* TzKT keeps listing .tez domains long after they expire; Tezos Domains stops resolving them at
   `expiration`. A record with no expiration never expires. */
const isExpired = d => !!d && !!d.expiration && Date.parse(d.expiration) <= Date.now();
const TEZ_NAME = /^([a-z0-9][a-z0-9-]{0,62}\.)+tez$/i;
async function domainRecord(name) {
  const d = await fetchJSON(`${TZKT}/v1/domains?name=${encodeURIComponent(name.toLowerCase())}`);
  return (Array.isArray(d) && d[0]) || null;
}
// TzKT returns the forward record as an object {address}; hack.tez subdomains
// set no forward record, so fall back to the owner (who claimed the name)
const domainAddress = rec => (rec && !isExpired(rec) && (((rec.address && rec.address.address)) || (rec.owner && rec.owner.address))) || null;

/* Live domains that can describe a wallet: its primary (reverse) name first, whoever owns that
   domain, then the domains the wallet owns. */
const OWNED_LIMIT = 100;
async function walletDomains(addr, withPrimary) {
  const ownedURL = `${TZKT}/v1/domains?owner=${addr}&limit=${OWNED_LIMIT}`;
  const owned = fetchJSON(ownedURL).then(list => {
    if (!Array.isArray(list)) return [];
    const live = list.filter(d => !isExpired(d));
    if (list.length < OWNED_LIMIT || live.length === list.length) return live;
    // expired domains filled the page and may hide live ones
    return fetchJSON(`${ownedURL}&expiration.gt=${encodeURIComponent(new Date().toISOString())}`)
      .then(more => Array.isArray(more) ? more.filter(d => !isExpired(d)) : live, () => live);
  }).catch(() => []);
  const primary = withPrimary
    ? fetchJSON(`${TZKT}/v1/domains?address=${addr}&reverse=true`).then(list => Array.isArray(list) ? list.filter(d => d && d.reverse && !isExpired(d)) : []).catch(() => [])
    : [];
  const [first, rest] = await Promise.all([primary, owned]);
  return [...first, ...rest];
}

async function liveResolverAddress(c) {
  if (c._slug) {
    try {
      const info = await ttcrowdResolve(c._slug);
      if (info && info.address) return info.address;
    } catch (e) { /* slug lookup is display-only for pinned recipients */ }
    return null;
  }
  if (c._input && /\.tez$/i.test(c._input)) {
    // an expired name points nowhere, so there is no drift to report; payment stays on the saved address
    try {
      const rec = await domainRecord(c._input);
      if (isExpired(rec)) c._expiredName = rec.name || c._input.toLowerCase();
      return domainAddress(rec);
    } catch (e) { return null; }
  }
  return null;
}

async function enrichOne(c) {
  // removed while it waited for a slot — nothing to resolve
  if (!creators.includes(c)) return;
  // A campaign keeps its Tezos L1 wallet as the saved address. The Etherlink 0x is
  // looked up here, then the grid switches to it only when this garden pays on Tezos X.
  if (c._slug) {
    c._l1Addr = c._pinnedAddr || c._l1Addr || c.addr;
    try {
      const info = await ttcrowdResolve(c._slug);
      if (info && info.address && c._pinnedAddr && !addrsEqual(info.address, c._pinnedAddr, 'tz')) c._resolverDrift = info.address;
      if (info && info.address && !c._pinnedAddr) c._l1Addr = c._l1Addr || info.address;
      c._xAddr = (info && info.xAddress) || null;
      if (info && info.avatar && !c.avatar) c.avatar = info.avatar;
    } catch (e) { c._xAddr = null; }
    c._xPending = false;
    c.kind = 'tz';
    c.addr = c._l1Addr;
  }
  if (c._pinnedAddr) {
    const pinned = c._pinnedAddr;
    const live = await liveResolverAddress(c);
    if (live && !addrsEqual(live, pinned, c.kind || 'tz')) c._resolverDrift = live;
    c.addr = pinned;
  }
  // A 0x recipient is already validated (EIP-55) and has no profile here: objkt, TzKT, hack.tez
  // and Teztree are all keyed on Tezos addresses. Duplicates are still caught, by address.
  if (c.kind === 'evm') {
    if (creators.some(x => x !== c && x.addr && x.addr.toLowerCase() === c.addr.toLowerCase())) { c._err = 'duplicate'; c._loading = false; return; }
    // a name and avatar from Web3.bio, only when the name resolves back to this exact address. Display
    // only: a miss, a failure or a slow answer leaves the short address, and never blocks sending.
    const prof = await lookupEvmProfile(c.addr);
    if (prof && creators.includes(c)) {
      if (!c._named) c.name = prof.name;
      if (!c.avatar && prof.avatar) c.avatar = prof.avatar;
      c._profileSource = prof.source;
    }
    c._loading = false;
    return;
  }
  try {
    if (!c.addr && !c._pinnedAddr) {
      const addr = domainAddress(await domainRecord(c._input));
      if (addr) c.addr = addr;
      else throw new Error('name not found');
    }
    // catch a mistyped/corrupted address before it's ever shown as "resolved" —
    // the shape regex in makeCreator lets a bad checksum through, and a wallet
    // would otherwise be the first thing to reject it, well after the user has
    // reviewed the whole batch
    if (!(await isValidTezosAddress(c.addr))) {
      c._err = 'invalid address'; c._loading = false;
      return;
    }
    // reject a second entry that resolves to an address already in the list
    // (e.g. someone added once as alice.tez and once as her tz1… address)
    if (creators.some(x => x !== c && x.addr && x.addr === c.addr)) {
      c._err = 'duplicate'; c._loading = false;
      return;
    }
    const acc = await fetchJSON(`${TZKT}/v1/accounts/${c.addr}`);
    const tx = (acc && acc.numTransactions) || 0;
    c.activity = clampN(Math.log10(tx + 1) / 4 * 100, 3, 100);
    const balTez = ((acc && acc.balance) || 0) / 1e6;
    c.received = clampN(Math.log10(balTez + 1) / 6 * 100, 3, 100);
    const prof = await resolveProfile(c.addr);
    if (c._pinnedAddr) await dropStaleSaved(c);
    // fetch Tezos Domains once, only if we still need a name fallback or an
    // avatar — hack.tez / .tez profile pictures live on owned (sub)domain records
    let doms = null;
    const needName = c._isAddr && !c._named && !prof.alias;
    const needPic = !c.avatar && !prof.logo;
    if (needName || needPic) doms = await walletDomains(c.addr, needName);

    // adopt a clean username for both a typed address and a typed .tez — linking a
    // wallet to an objkt alias or teztree handle is the identity they chose to present,
    // so prefer it. A raw address then falls back to an owned .tez / account alias /
    // truncated form; a typed .tez keeps itself as the fallback. A name that came from
    // a search-result pick (_named) is left untouched.
    if (!c._named) {
      if (prof.alias) c.name = prof.alias;
      else {
        const tt = (await teztreeAll().catch(() => [])).find(h => h.address === c.addr);
        if (tt) c.name = tt.displayName || tt.handle;
        else if (c._isAddr) {
          const best = Array.isArray(doms) ? bestDomain(doms) : null;
          if (best && best.name) c.name = best.name;
          else if (acc && acc.alias) c.name = acc.alias;
        }
      }
    }
    // avatar order: objkt custom logo → hack.tez / .tez profile picture → objkt default
    if (!c.avatar) c.avatar = prof.logo || (Array.isArray(doms) ? bestPicture(doms, c.addr) : null) || objktAvatar(c.addr);
    c._loading = false;
  } catch (e) {
    c._loading = false; c._err = 'not found';
  }
}

/* Saved lists and drafts keep the label and avatar they were saved with. A label that is a .tez
   name which has since expired is looked up again, and an avatar on the retired gateway moves. */
async function dropStaleSaved(c) {
  c.avatar = currentAvatar(c.avatar);
  const label = String(c.name || '').toLowerCase();
  if (c._slug || !TEZ_NAME.test(label)) return;
  let expired = !!c._expiredName && c._expiredName.toLowerCase() === label;
  if (!expired && label !== String(c._input || '').toLowerCase()) expired = isExpired(await domainRecord(label).catch(() => null));
  if (!expired) return;
  c.name = c.addr.slice(0, 6) + '…' + c.addr.slice(-4);
  c._named = false;
  c._isAddr = true;
}

/* best-effort objkt profile (mainnet catalog): clean alias + avatar in one hit —
   delegates to the batched, session-cached loader above */
const resolveProfile = objktProfile;
/* when a wallet holds several .tez names, pick the one to display: its reverse
   (primary) name if it set one, else the fewest-label / shortest / most-recent */
function bestDomain(list) {
  const valid = (list || []).filter(d => d && d.name);
  if (!valid.length) return null;
  const rev = valid.find(d => d.reverse);
  if (rev) return rev;
  return valid.slice().sort((a, b) => {
    const la = a.name.split('.').length, lb = b.name.split('.').length;
    if (la !== lb) return la - lb;                                  // alice.tez before x.hack.tez
    if (a.name.length !== b.name.length) return a.name.length - b.name.length;
    return (b.lastTime || '').localeCompare(a.lastTime || '');      // most recently active
  })[0];
}
/* a wallet can own many profile records (several hack.tez identities), each with its
   own picture. pick the one that represents the wallet: its declared primary hack.tez
   identity, then its reverse .tez, then a lone picture — never guess among many */
function bestPicture(list, addr) {
  const withPic = (list || []).filter(d => d && d.data && d.data['openid:picture']);
  if (!withPic.length) return null;
  const primary = withPic.find(d => d.data['hack:primary'] === addr);
  const rev = withPic.find(d => d.reverse);
  const pick = primary || rev || (withPic.length === 1 ? withPic[0] : null);
  return pick ? ipfsURL(pick.data['openid:picture']) : null;
}

async function objktSearch(q) {
  const term = '%' + q.replace(/[%_\\]/g, '') + '%';
  // banned holders are excluded in the query so they cannot fill the six slots; `_neq` alone would drop a null flag
  const body = { query: 'query($q:String!){holder(where:{alias:{_ilike:$q},_or:[{flag:{_is_null:true}},{flag:{_neq:"banned"}}]},order_by:{alias:asc},limit:6){address alias logo}}', variables: { q: term } };
  const r = await fetch('https://data.objkt.com/v3/graphql', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  const j = await r.json();
  return ((j && j.data && j.data.holder) || []).filter(h => h.address && h.alias).map(h => ({ address: h.address, name: h.alias, logo: h.logo, src: 'objkt' }));
}
/* strip a .hack.tez / .tez suffix to the bare label — the hack.tez & teztree
   search indexes match the label (fafo), not the full fafo.hack.tez string */
const bareLabel = q => q.replace(/\.(hack\.)?tez$/i, '').trim();
/* hack.tez builder directory — substring search over label, name, bio, skills, projects */
async function hacktezSearch(q) {
  const label = bareLabel(q);
  if (!label) return [];
  const r = await fetch('https://hacktez.com/api/v1/members?limit=8&q=' + encodeURIComponent(label));
  if (!r.ok) return [];
  const j = await r.json();
  // hack.tez members set no forward address record — the wallet is `owner`.
  // urls.avatar returns the custom picture if set, else a generated hackatar.
  return ((j && j.data) || []).filter(m => m.owner).map(m => {
    const st = m.profile && m.profile.status, np = m.counts && m.counts.projects;
    const meta = [st, np ? np + (np === 1 ? ' project' : ' projects') : ''].filter(Boolean).join(' · ');
    return { address: m.owner, name: m.name || m.label, logo: (m.urls && m.urls.avatar) || null, src: 'hack.tez', meta };
  });
}
/* teztree link-in-bio handles — no search endpoint, so pull the (small) namespace once and filter locally */
let teztreeCache = null;
async function teztreeAll() {
  if (teztreeCache) return teztreeCache;
  const r = await fetch('https://www.teztree.com/api/v1/handles/recent?limit=200');
  if (!r.ok) return (teztreeCache = []);
  const j = await r.json();
  return (teztreeCache = ((j && j.handles) || []).filter(h => h.address));
}
async function teztreeSearch(q) {
  const t = bareLabel(q).toLowerCase();
  if (!t) return [];
  const all = await teztreeAll();
  return all.filter(h => (h.handle || '').toLowerCase().includes(t) || (h.displayName || '').toLowerCase().includes(t)).slice(0, 6).map(h => ({ address: h.address, name: h.displayName || h.handle, logo: null, src: 'teztree' }));
}
/* TTCrowd campaigns (crowd.thetezos.com). The list now carries the payout wallet
   (tezos_l1_recipient) and not_taking flag inline, so a picked campaign adds without
   a second call; /summary stays as a fallback only if a row is missing its address. */
const TTC = 'https://crowd.thetezos.com/api/public';
let ttcrowdCache = null;
async function ttcrowdList() {
  if (ttcrowdCache) return ttcrowdCache;
  try {
    const j = await fetchJSON(`${TTC}/campaigns`);
    const arr = Array.isArray(j) ? j : (j && j.campaigns) || [];
    return (ttcrowdCache = arr.filter(c => c.status === 'active'));
  } catch (e) { return (ttcrowdCache = []); }
}
const campaignRow = c => ({ slug: c.slug, name: c.title, logo: c.logo_url || c.banner_url || null, address: c.tezos_l1_recipient || null, closed: !!c.not_taking, meta: c.percent != null ? Math.round(c.percent) + '% raised' : '', src: 'ttcrowd' });
export async function ttcrowdSearch(q) {
  const t = q.toLowerCase();
  return (await ttcrowdList()).filter(c => (c.title || '').toLowerCase().includes(t) || (c.tagline || '').toLowerCase().includes(t)).slice(0, 6).map(campaignRow);
}
export async function ttcrowdBrowse() { return (await ttcrowdList()).map(campaignRow); }
/* one cached /summary fetch per slug, shared by resolve + steward lookups. A failed
   fetch caches as null so re-opening the dropdown doesn't hammer the API. */
const summaryCache = new Map();
function ttcrowdSummary(slug) {
  if (!summaryCache.has(slug)) summaryCache.set(slug, fetchJSON(`${TTC}/c/${encodeURIComponent(slug)}/summary`).catch(() => null));
  return summaryCache.get(slug);
}
/* resolve a campaign's payout wallet (missing from the list), its accepting-state,
   and a better avatar. XTZ native only — the fa2/USDt donation target is ignored. */
export async function ttcrowdResolve(slug) {
  const j = await ttcrowdSummary(slug);
  if (!j) throw new Error('summary unavailable');
  const address = j.recipient_address || (j.recipient_wallets && j.recipient_wallets[0] && j.recipient_wallets[0].address) || null;
  const closed = !!(j.is_closed || j.not_taking);
  const st = j.steward || {};
  const avatar = (j.theme && j.theme.logo_url) || st.avatar_url || (j.theme && j.theme.banner_url) || j.banner_url || null;
  return { address, xAddress: etherlinkXtzAddress(j), closed, avatar };
}
/* campaign stewards (the people running it) — only in /summary, not the list.
   Returns display names for every steward; a campaign with more than one is uncommon. */
export async function ttcrowdStewards(slug) {
  const j = await ttcrowdSummary(slug);
  if (!j) return [];
  const arr = Array.isArray(j.stewards) && j.stewards.length ? j.stewards : (j.steward ? [j.steward] : []);
  // resolve each steward's objkt alias (batched with every other visible steward);
  // prefer that clean username, fall back to the campaign's .tez / alias / tzdomain
  const profs = await Promise.all(arr.map(s => s && s.address ? objktProfile(s.address) : Promise.resolve(null)));
  const seen = new Set(), names = [];
  arr.forEach((s, i) => {
    const prof = profs[i];
    const n = (((prof && prof.alias) || (s && (s.name || s.alias || s.tzdomain))) || '').trim();
    if (n && !seen.has(n)) { seen.add(n); names.push(n); }
  });
  return names;
}
/* per-source memo — each discovery source is cached by query for the session, so
   retyping or backspacing to a prior term resolves with no network round-trip, and
   two in-flight searches for the same term share one call. Failures cache as []. */
const srcCache = { objkt: new Map(), 'hack.tez': new Map(), teztree: new Map() };
function memoSource(name, fn, q) {
  const cache = srcCache[name], key = q.trim().toLowerCase();
  if (cache.has(key)) return cache.get(key);
  const p = fn(q).catch(() => []);
  cache.set(key, p);
  return p;
}
/* the three creator sources as separate streams, so the caller can render each as it
   lands instead of waiting for the slowest. Rows carry their own `src` tag, so the
   same-address merge across sources now happens consumer-side (search.js), letting it
   stay incremental as each source arrives. */
export function searchSources(q) {
  return [
    { src: 'objkt', p: memoSource('objkt', objktSearch, q) },
    { src: 'hack.tez', p: memoSource('hack.tez', hacktezSearch, q) },
    { src: 'teztree', p: memoSource('teztree', teztreeSearch, q) }
  ];
}
/* warm the slow cold caches (teztree namespace, campaign list) on focus, so the
   first keystroke's search isn't paying to fetch them on the critical path */
export function warmSearch() { teztreeAll().catch(() => { }); ttcrowdList().catch(() => { }); }
