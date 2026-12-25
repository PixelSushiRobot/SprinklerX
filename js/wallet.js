/* Tezos wallet connect + batch payout via Octez Connect (tzip-10). Wallet forges
   + signs; no Taquito, no build step.

   The CDN import is pinned to an exact version, not a bare major (`@5`) — a
   floating major-version pin lets esm.sh silently serve a different release
   on every visit, and this module is the code that builds the payout
   operation every user signs. See SECURITY_AUDIT.md finding #3. Bump this
   deliberately, on purpose, after checking the changelog — not by drifting.

   The import failure is caught and kept internal (`loadError`, surfaced via
   `walletReady()`/`walletLoadError()`) rather than thrown at module-eval
   time, so a CDN outage degrades to a clear in-app error instead of an
   unhandled rejection breaking the rest of the module graph — the same
   isolation the previous window.tez/window.tezError bridge gave, without
   putting the payout primitive on `window` where any other script on the
   page could call it. See SECURITY_AUDIT.md finding #2. */
import { NETS, getPayNetKey, accountOnNet } from './config.js';
import { setKukaiLink } from './kukai-link.js';

// 5.0.5 fixes the pairing/session advisory (rogue peer injection, unauthenticated
// ChangeAccountRequest/Disconnect) that affects <= 5.0.4. See SECURITY_AUDIT.md #3. 5.0.6 (11 Dec 2026)
// checks sign requests and wallet peers more strictly and bundles wallet list v1.0.7, whose Kukai entry
// has a Previewnet link, but only under the typed network name, so with our custom network Kukai web still
// opened the mainnet wallet. js/kukai-link.js is back (removed 16 Dec, restored 17 Dec 2026).
// Back on 5.0.5 (18 Dec 2026, owner's live test): 5.0.6 lists Kukai web as a WalletConnect wallet, so
// "Use Browser" no longer goes through window.open with ?type=tzip10, js/kukai-link.js never sees it, and
// Kukai opens its mainnet site and answers NETWORK_NOT_SUPPORTED. 5.0.5 + the rewrite is the pair that sent
// on chain (docs/TEZOSX_SPIKES.md, 2 Dec). Return to 5.0.6 once its Kukai entry works with a custom network.
// Restored exactly (18 Dec 2026) from e06faa5, the last commit where Kukai web worked: js/kukai-link.js and
// test/kukai-link.test.mjs as they were, wired by setKukaiLink(NETS[key].kukaiLink || null) in ensure().
// The 17 Dec rewrite missed that the SDK opens a blank window and sets its location afterwards.
const SDK_VERSION = '5.0.5';

let DAppClientCtor = null;
let loadError = null;
let client = null, clientNet = null;
let switching = false;

const readyPromise = (async () => {
  try {
    const mod = await import(`https://esm.sh/@tezos-x/octez.connect-sdk@${SDK_VERSION}?bundle`);
    DAppClientCtor = mod.DAppClient;
  } catch (e) {
    loadError = (e && e.message) || 'wallet library failed to load';
    console.error('[sprinkler x] wallet load failed:', e);
  }
})();

// resolves once the SDK has either loaded or failed — never rejects
export async function walletReady() { await readyPromise; return !loadError; }
export function walletLoadError() { return loadError; }

// The payout network is chosen at runtime, but a DAppClient fixes its network
// at construction — so we build (and rebuild) the client to match the selection.
function build(key) {
  const n = NETS[key];
  const c = new DAppClientCtor({ name: 'Sprinkler X', network: { type: n.network, name: n.networkName, rpcUrl: n.rpc } });
  // octez.connect warns if ACTIVE_ACCOUNT_SET isn't subscribed; bridge it to the app.
  // On Tezos X an account the wallet reports on another network is not a usable account: it is
  // announced as "no account", so the dialog never shows it as connected. (L1 is unchanged.)
  c.subscribeToEvent('ACTIVE_ACCOUNT_SET', (account) => {
    if (client && client !== c) return;   // a client for the other network, replaced in ensure()
    if (switching && !account) return;   // ensure() or connect({ fresh }) is dropping the old pairing
    const usable = account && (!n.tezosx || accountOnNet(account, n));
    window.dispatchEvent(new CustomEvent('tez-account', { detail: (usable && account.address) || null }));
  });
  return c;
}
// `key` defaults to the chosen payout network (the existing L1 flow). A garden with a 0x recipient
// passes the Tezos X key instead: switching between the two rebuilds the client and drops the
// session, so the wallet has to be connected again on the other network.
/* Forget a wallet pairing completely, not just the active account. The SDK keeps paired wallets (peers) in
   storage shared by every client, so a client built for another network would send its request down the
   old pairing: Kukai, paired on mainnet, got a Previewnet request, opened its mainnet site (no new link,
   so js/kukai-link.js had nothing to rewrite) and answered NETWORK_NOT_SUPPORTED (owner, 18 Dec 2026).
   Each step is optional in a given SDK build, so a missing or failing one is skipped, and each gets at most
   3 s: a step that never answered left "Connect Tezos Wallet" doing nothing (owner, 18 Dec 2026). The old
   client is not destroyed: destroy() also tore down the SDK's shared popup, so the new client could not
   show the wallet list. */
const within = (p, ms) => Promise.race([p, new Promise(r => setTimeout(r, ms))]);
async function dropPairing(c) {
  if (!c) return;
  // Only the active account, as before 18 Dec. Removing all peers and accounts as well wiped WalletConnect's
  // session records under the SDK (console: "WalletConnectCommunicationClient … No matching …", owner 18 Dec 2026).
  for (const m of ['clearActiveAccount']) {
    try { if (typeof c[m] === 'function') await within(c[m](), 3000); } catch (e) { /* skip this step */ }
  }
}

async function ensure(key = getPayNetKey()) {
  await readyPromise;
  if (loadError) throw new Error(loadError);
  if (client && clientNet === key) return client;
  if (client) {
    const old = client;
    client = null;   // the old client's events are ignored from here (build)
    switching = true;
    try { await dropPairing(old); } finally { switching = false; }   // drop the old network's session and pairing
  }
  client = build(key); clientNet = key;
  setKukaiLink(NETS[key].kukaiLink || null);   // temporary Kukai workaround, Tezos X only (js/kukai-link.js)
  return client;
}

/* Tezos X only: refuse an account that the wallet reports on a different network. Wallets differ
   (Temple reports the custom name, Kukai the typed one), so accountOnNet() accepts either. L1 is
   left exactly as it was. */
async function activeOn(c, key) {
  const acc = await c.getActiveAccount();
  if (acc && NETS[key].tezosx && !accountOnNet(acc, NETS[key])) {
    const e = new Error('the wallet is connected to a different network'); e.code = 'WRONG_NETWORK'; throw e;
  }
  return acc;
}

/* returns the connected address, prompting the wallet if needed. `fresh`: forget the active account and
   pair again, so the user can pick a different Tezos wallet (js/session.js). While that runs, the SDK's
   "no account" event is not passed on, so the open wallet menu stays put until the new pairing answers. */
export async function connect(key = getPayNetKey(), { fresh = false } = {}) {
  const c = await ensure(key);
  // which network the wallet is asked for: Kukai only goes to Previewnet when this says previewnet
  console.info('[sprinkler x] Tezos wallet connect on', key, '(' + NETS[key].networkName + ')');
  if (fresh) {
    switching = true;
    try { await dropPairing(c); await c.requestPermissions(); }
    finally { switching = false; }
  } else {
    const active = await c.getActiveAccount();
    if (!active) await c.requestPermissions();   // network is set on the client
  }
  const acc = await activeOn(c, key);
  return acc ? acc.address : null;
}
// returns the already-connected address, or null (also null for an account on the wrong Tezos X network)
export async function getActive(key = getPayNetKey()) {
  const c = await ensure(key);
  try { const a = await activeOn(c, key); return a ? a.address : null; }
  catch (e) { if (e && e.code === 'WRONG_NETWORK') return null; throw e; }
}

/* One prepared operation (js/micheline.js builds it from the plan), signed by the wallet. The
   account's network is checked again right before asking, so a session that switched networks in
   the wallet cannot sign this for the wrong chain. Returns the operation hash. */
export function assertPayer(acc, expectedFrom) {
  if (!expectedFrom || !acc || !acc.address) return;
  if (acc.address !== expectedFrom) {
    const e = new Error('the active wallet account changed'); e.code = 'ACCOUNT_CHANGED'; throw e;
  }
}

export async function sendOperation(op, key, expectedFrom = null) {
  const c = await ensure(key);
  const acc = await activeOn(c, key);
  if (!acc || !acc.address) {
    const e = new Error('no active account'); e.errorType = 'NO_ADDRESS_ERROR'; throw e;
  }
  assertPayer(acc, expectedFrom);
  const res = await c.requestOperation({ operationDetails: [op] });
  return res.transactionHash || res.opHash || (res.transactionHashes && res.transactionHashes[0]) || '';
}
/* The connected Tezos wallet's own name and icon ("Temple", "Kukai"), as the wallet sent them when it
   paired; { name, icon } with raw values, or null. js/session.js cleans them like the EVM ones. Tries the
   SDK's getWalletInfo() first, then the paired peer that matches the active account (getPeers()). Either
   may be missing in a given SDK build, or the wallet may send no icon, so this never throws. Display only. */
export async function walletBrand() {
  const c = client;
  if (!c) return null;
  try {
    if (typeof c.getWalletInfo === 'function') {
      const w = await c.getWalletInfo();
      if (w && (w.name || w.icon)) return { name: w.name || '', icon: w.icon || null };
    }
  } catch (e) { /* not reported: fall back to the peer */ }
  try {
    if (typeof c.getPeers !== 'function') return null;
    const peers = (await c.getPeers()) || [];
    const acc = await c.getActiveAccount();
    const id = acc && acc.origin && acc.origin.id;
    const p = peers.find(x => x && id && (x.senderId === id || x.id === id || x.publicKey === id)) || (peers.length === 1 ? peers[0] : null);
    return p && (p.name || p.icon) ? { name: p.name || '', icon: p.icon || null } : null;
  } catch (e) { return null; }
}
export async function disconnect() { if (client) await client.clearActiveAccount(); }
// rebuild for a new payout network, clearing any prior session
export async function setNetwork() { await ensure(); }
// recipients: [{ addr, mutez }] — one batched operation; the wallet forges + signs
export async function sprinkle(recipients, expectedFrom = null) {
  const c = await ensure();
  const acc = await activeOn(c, getPayNetKey());
  if (!acc || !acc.address) {
    const e = new Error('no active account'); e.errorType = 'NO_ADDRESS_ERROR'; throw e;
  }
  assertPayer(acc, expectedFrom);
  const res = await c.requestOperation({
    operationDetails: recipients.map(r => ({
      kind: 'transaction',
      destination: r.addr,
      amount: String(r.mutez)   // mutez, as a string
    }))
  });
  return res.transactionHash || res.opHash || (res.transactionHashes && res.transactionHashes[0]) || '';
}
