/* The one connected wallet, shared by the header button and the confirm dialog.

   A session is { kind: 'tezos' | 'evm', address, name, icon, netKey?, provider? }:
     - tezos: `netKey` is the network the Tezos wallet is connected on (a Tezos wallet connects to
       one network at a time: the payout network for an all-tz garden, Tezos X for a garden with a 0x).
     - evm:   `provider` is the EIP-1193 object of the wallet that was picked; `name` and `icon` are
       the wallet's own (MetaMask, Rabby…), cleaned in js/evmwallet.js, or '' / null if unknown.
   Only one wallet pays at a time, so connecting one replaces the other.

   The last choice is remembered (js/store.js: the kind, and which EVM wallet), never an address.
   On load it is used only to pick up a wallet that is ALREADY connected, without a prompt
   (eth_accounts for an EVM wallet, getActive for a Tezos one); nothing ever connects on its own. */
import * as tez from './wallet.js';
import { discoverWallets, connectEvm, safeIcon, walletName } from './evmwallet.js';
import { checkEvmAddress } from './evm-address.js';
import { tezosxNet, getPayNetKey } from './config.js';
import { store } from './store.js';

let s = null;
const subs = new Set();
export const getSession = () => s;
export const onSession = cb => { subs.add(cb); return () => subs.delete(cb); };
function set(v) {
  s = v;
  for (const f of subs) { try { f(s); } catch (e) { console.error('[sprinkler x] wallet listener failed:', e); } }
}
export const lastChoice = () => store.wallet.get();
const evmKey = entry => entry.rdns || entry.id;

/* the installed EVM wallets, asked once per page (EIP-6963) */
let evmList = null;
export function listEvmWallets({ refresh = false } = {}) {
  if (!evmList || refresh) evmList = discoverWallets().catch(() => []);
  return evmList;
}

/* ---- EVM wallet events: a changed or emptied account updates the session ---- */
let unlisten = null;
function dropEvmListeners() { if (unlisten) { unlisten(); unlisten = null; } }
function listenEvm(provider) {
  dropEvmListeners();
  if (!provider || typeof provider.on !== 'function') return;
  const onAccounts = accs => {
    if (!s || s.provider !== provider) return;
    const a = checkEvmAddress(Array.isArray(accs) ? accs[0] : null);
    set(a.ok ? { ...s, address: a.address } : null);
  };
  const onChain = () => { if (s && s.provider === provider) set({ ...s }); };   // redraw: the dialog checks the chain again
  provider.on('accountsChanged', onAccounts);
  provider.on('chainChanged', onChain);
  unlisten = () => {
    if (typeof provider.removeListener !== 'function') return;
    provider.removeListener('accountsChanged', onAccounts);
    provider.removeListener('chainChanged', onChain);
  };
}

/* ---- Tezos wallet ---- */
/* Fill in the Tezos wallet's name and icon after connecting (js/wallet.js walletBrand). Done after the
   session is set, so a slow or missing answer never holds up the connect; applied only if the same
   Tezos session is still the current one. Cleaned the same way as an EVM wallet's name and icon. */
async function brandTezos() {
  const was = s;
  if (!was || was.kind !== 'tezos') return;
  const b = await tez.walletBrand();
  if (!b || s !== was) return;
  const name = walletName(b.name), icon = safeIcon(b.icon);
  if (name || icon) set({ ...s, name, icon });
}

const loadFail = () => Object.assign(new Error(tez.walletLoadError() || 'wallet library did not load'), { code: 'LOAD' });

/* key: the network this garden pays on (js/overlay.js and js/walletbar.js work it out).
   Picking "Connect Tezos Wallet" while a Tezos wallet is already connected (header: "use another wallet")
   asks for a new pairing, so another Tezos wallet can be chosen; without this the SDK silently reused the
   connected one and nothing happened (owner, 17 Dec 2026). If that new pairing fails or is cancelled, the
   old pairing is already gone, so the session is cleared rather than left showing a wallet that cannot pay. */
export async function connectTezos(key) {
  if (!(await tez.walletReady())) throw loadFail();
  const fresh = !!(s && s.kind === 'tezos');
  let address;
  try { address = await tez.connect(key, { fresh }); }
  catch (e) { if (fresh && s && s.kind === 'tezos') set(null); throw e; }
  if (!address) throw Object.assign(new Error('the wallet returned no account'), { code: 'NO_ACCOUNT' });
  dropEvmListeners();
  store.wallet.set({ kind: 'tezos' });
  set({ kind: 'tezos', address, name: '', icon: null, netKey: key });
  brandTezos();
  return address;
}
/* A Tezos account the wallet already has on `key`, found without a prompt. Asking on another
   network rebuilds the Tezos client, which drops the old network's session (js/wallet.js), so a
   miss clears any Tezos session here too, as the dialog always did. */
export async function adoptTezos(key) {
  if (s && s.kind === 'evm') return null;
  try {
    if (!(await tez.walletReady())) return null;
    const address = await tez.getActive(key);
    if (!address) { if (s && s.kind === 'tezos') set(null); return null; }
    if (!s || s.kind !== 'tezos' || s.address !== address || s.netKey !== key) { set({ kind: 'tezos', address, name: '', icon: null, netKey: key }); brandTezos(); }
    return address;
  } catch (e) { return null; }
}
// the Tezos SDK announces account changes; only matters while a Tezos wallet is the one paying
window.addEventListener('tez-account', e => {
  if (!s || s.kind !== 'tezos') return;
  const a = e.detail || null;
  if (!a) set(null);
  else if (a !== s.address) set({ ...s, address: a });
});

/* ---- EVM wallet ---- */
/* entry: one item from listEvmWallets(). Asks for an account, then puts the wallet on Tezos X. */
export async function connectEvmWallet(entry) {
  const address = await connectEvm(entry.provider, tezosxNet());
  if (s && s.kind === 'tezos') { try { await tez.disconnect(); } catch (e) { /* nothing to drop */ } }
  store.wallet.set({ kind: 'evm', evm: evmKey(entry) });
  listenEvm(entry.provider);
  set({ kind: 'evm', address, name: entry.id === 'injected' ? '' : entry.name, walletId: evmKey(entry), icon: entry.icon, provider: entry.provider });
  return address;
}

export async function disconnect() {
  const was = s;
  dropEvmListeners();
  set(null);
  if (was && was.kind === 'tezos') { try { await tez.disconnect(); } catch (e) { /* already gone */ } }
  if (was && was.kind === 'evm') {
    // best effort: wallets that support it forget this site; others keep it until removed in the wallet
    try { await was.provider.request({ method: 'wallet_revokePermissions', params: [{ eth_accounts: {} }] }); } catch (e) { /* not supported */ }
  }
}

/* On load: pick up the remembered wallet if it is still connected. Never prompts. */
export async function restoreSession() {
  const last = lastChoice();
  if (!last || last.kind === 'tezos') return adoptTezos(getPayNetKey());   // as before this update
  const list = await listEvmWallets();
  const entry = list.find(w => evmKey(w) === last.evm) || (list.length === 1 ? list[0] : null);
  if (!entry) return null;
  try {
    const a = checkEvmAddress((await entry.provider.request({ method: 'eth_accounts' }) || [])[0]);
    if (!a.ok || (s && s.kind === 'evm')) return null;
    listenEvm(entry.provider);
    set({ kind: 'evm', address: a.address, name: entry.id === 'injected' ? '' : entry.name, walletId: evmKey(entry), icon: entry.icon, provider: entry.provider });
    return a.address;
  } catch (e) { return null; }
}
