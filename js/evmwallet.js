/* EVM wallets in the browser: find them, connect one, and put it on the Tezos X chain.
   Step 1 of the EVM wallet route (docs/HANDOFF.md). Nothing here signs or sends.

   Discovery is EIP-6963: the page asks with an `eip6963:requestProvider` event and every
   installed wallet answers with `eip6963:announceProvider` ({ info, provider }). That finds
   several wallets side by side instead of whichever one grabbed `window.ethereum`. If none
   answer, a lone `window.ethereum` is offered as a fallback.

   Wallet names and icons come from browser extensions, which anyone can publish, so they are
   cleaned like Web3.bio names (js/evmprofile.js) and an icon must be an https URL or a data:
   image. Display only: the provider object is what is used, never anything parsed from the name.

   `win` is passed in so the unit tests run without a browser. */
import { cleanName } from './evmprofile.js';
import { checkEvmAddress } from './evm-address.js';

/* An icon is shown only through img.src (js/walletbar.js), where an SVG cannot run scripts or load other
   files, so an SVG sent as plain or percent-encoded text is as safe as a base64 one. Other image types must
   be base64; any other scheme is refused.
   Phantom (owner, 16 Dec 2026) announces a 3708-character base64 PNG that this check refused. The likely cause
   is line breaks or spaces inside the base64, which browsers ignore in a data: URL but the pattern did not
   allow; so whitespace is removed from a base64 payload before checking. It was still refused after that, so
   the payload is also percent-decoded first (%3D for "=", %2B for "+"), as a browser does when it reads a
   data: URL. The console then said "not a base64 image" with a line break before "data:": the real cause
   (owner's log, 16 Dec 2026) is whitespace BEFORE the URL, which browsers also ignore. So the whole icon string
   is trimmed first. A refused icon is logged with the wallet's name and the exact characters that failed, or
   the first characters when the string isn't recognised as an image at all. */
const SAFE_ICON = /^(https:\/\/[^\s"'<>]+|data:image\/(png|svg\+xml|webp|jpeg|gif);base64,[A-Za-z0-9+/=]+|data:image\/svg\+xml(;charset=[\w-]+)?,[\s\S]+)$/;
const BASE64_IMG = /^(data:image\/(?:png|svg\+xml|webp|jpeg|gif);base64,)([\s\S]*)$/i;
const pctDecode = s => { try { return decodeURIComponent(s); } catch { return s; } };
const b64Payload = s => pctDecode(s).replace(/\s+/g, '');
/* A wallet's name as shown in the app: cleaned (cleanName), then without a trailing browser word that some
   wallets add ("Temple Wallet Chrome" → "Temple Wallet", owner 17 Dec 2026). Used for EVM and Tezos wallets.
   If nothing would be left, the cleaned name is kept. */
const BROWSER_TAIL = /[\s\-–—·|(]*\b(?:for\s+)?(?:google\s+)?(?:chrome|chromium|firefox|brave|edge|opera|safari)(?:\s+(?:extension|browser|web\s*store))?\)?\s*$/i;
export const walletName = raw => {
  const n = cleanName(raw);
  const t = n.replace(BROWSER_TAIL, '').trim();
  return t || n;
};

export const safeIcon = raw => {
  if (typeof raw !== 'string' || raw.length >= 100_000) return null;
  const u = raw.trim();   // also drops a leading byte-order mark
  const m = u.match(BASE64_IMG);
  const v = m ? m[1].toLowerCase() + b64Payload(m[2]) : u;
  return SAFE_ICON.test(v) ? v : null;
};

const codeOf = c => 'U+' + c.codePointAt(0).toString(16).toUpperCase().padStart(4, '0') + ' ' + JSON.stringify(c);

/* The characters in a base64 icon that the check refused, for the console: "U+005F _", "U+002D -". */
export const badIconChars = raw => {
  const u = typeof raw === 'string' ? raw.trim() : '';
  const m = u.match(BASE64_IMG);
  if (!m) return 'not a base64 image, starts with ' + ([...String(raw)].slice(0, 6).map(codeOf).join(', ') || 'nothing');
  return [...new Set(b64Payload(m[2]).replace(/[A-Za-z0-9+/=]/g, ''))].slice(0, 10)
    .map(codeOf).join(', ') || 'none';
};

const iconOf = info => {
  const icon = safeIcon(info.icon);
  if (!icon && info.icon) console.warn('[sprinkler x] wallet icon refused:', String(info.name).slice(0, 40), String(info.icon).slice(0, 60), String(info.icon).length, 'bad characters:', badIconChars(info.icon));
  return icon;
};

const isProvider = p => !!p && typeof p.request === 'function';

/* Resolves after `waitMs` with [{ id, name, icon, rdns, provider }], one per wallet, in the order
   they answered. Never rejects. */
export function discoverWallets({ win = window, waitMs = 400 } = {}) {
  return new Promise(resolve => {
    const found = new Map();
    const onAnnounce = ev => {
      const d = ev && ev.detail;
      if (!d || !d.info || !isProvider(d.provider)) return;
      const id = typeof d.info.uuid === 'string' && d.info.uuid ? d.info.uuid : null;
      if (!id || found.has(id)) return;
      if ([...found.values()].some(w => w.provider === d.provider)) return;   // the same wallet announced twice
      found.set(id, {
        id,
        name: walletName(d.info.name) || 'EVM wallet',
        icon: iconOf(d.info),
        rdns: typeof d.info.rdns === 'string' ? d.info.rdns.slice(0, 100) : '',
        provider: d.provider,
      });
    };
    win.addEventListener('eip6963:announceProvider', onAnnounce);
    win.dispatchEvent(new Event('eip6963:requestProvider'));
    setTimeout(() => {
      win.removeEventListener('eip6963:announceProvider', onAnnounce);
      const list = [...found.values()];
      if (!list.length && isProvider(win.ethereum)) {
        list.push({ id: 'injected', name: 'EVM wallet', icon: null, rdns: '', provider: win.ethereum });
      }
      resolve(list);
    }, waitMs);
  });
}

const hexChain = id => '0x' + Number(id).toString(16);

/* what wallet_addEthereumChain needs to add Tezos X Previewnet to a wallet that lacks it */
export function chainParams(net) {
  return {
    chainId: hexChain(net.evmChainId),
    chainName: net.evmChainName,
    nativeCurrency: { name: 'XTZ', symbol: 'XTZ', decimals: 18 },
    rpcUrls: [net.evmRpc],
    ...(net.evmExplorer ? { blockExplorerUrls: [net.evmExplorer] } : {}),
  };
}

/* Errors this module throws carry a `code` the dialog can word plainly:
     REJECTED       the person said no in the wallet
     NO_ACCOUNT     the wallet returned no usable address
     WRONG_NETWORK  the wallet is still not on the Tezos X chain after asking
     WALLET_ERROR   anything else the wallet threw */
const fail = (code, message, cause) => { const e = new Error(message); e.code = code; if (cause) e.cause = cause; return e; };
/* MetaMask mobile and some others wrap the real code as { code: -32603, data: { originalError: { code } } } */
const codes = e => [e && e.code, e && e.data && e.data.originalError && e.data.originalError.code];
const isReject = e => codes(e).includes(4001);
const isBusy = e => codes(e).includes(-32002);

async function ask(provider, method, params) {
  try { return await provider.request(params === undefined ? { method } : { method, params }); }
  catch (e) { throw isReject(e) ? fail('REJECTED', 'you declined in the wallet', e) : e; }
}

/* Is the wallet on the Tezos X chain right now? */
export async function onChain(provider, net) {
  const id = await ask(provider, 'eth_chainId');
  return typeof id === 'string' && parseInt(id, 16) === Number(net.evmChainId);
}

/* The network details a person types into the wallet when it won't add the chain itself. */
export function manualChainText(net) {
  return 'Network: ' + net.evmChainName + ' · RPC: ' + net.evmRpc + ' · Chain ID: ' + Number(net.evmChainId) +
    ' · Symbol: XTZ' + (net.evmExplorer ? ' · Explorer: ' + net.evmExplorer : '');
}

/* Put the wallet on the Tezos X chain: switch, or add it first if the wallet has never seen it.
   Wallets don't agree on how to say "unknown chain": MetaMask uses code 4902, Rainbow says
   "Chain Id not supported" with another code. So any refused switch leads to an add, except a
   decline or "a request is already open" (-32002). If the add fails too, the error carries the
   details for adding the network by hand (ADD_FAILED).
   Checks the chain again at the end, because some wallets resolve the switch without switching. */
export async function ensureChain(provider, net) {
  if (await onChain(provider, net)) return;
  const chainId = hexChain(net.evmChainId);
  try {
    await ask(provider, 'wallet_switchEthereumChain', [{ chainId }]);
  } catch (e) {
    if (e && e.code === 'REJECTED') throw e;
    if (isBusy(e)) throw fail('WALLET_ERROR', 'the wallet already has a request open. Finish or close it in the wallet, then try again', e);
    try {
      await ask(provider, 'wallet_addEthereumChain', [chainParams(net)]);
    } catch (e2) {
      if (e2 && e2.code === 'REJECTED') throw e2;
      throw fail('ADD_FAILED', 'the wallet could not add ' + net.evmChainName, e2);
    }
    if (!(await onChain(provider, net))) {
      try { await ask(provider, 'wallet_switchEthereumChain', [{ chainId }]); }
      catch (e3) { if (e3 && e3.code === 'REJECTED') throw e3; }   // otherwise the check below reports it
    }
  }
  if (!(await onChain(provider, net))) throw fail('WRONG_NETWORK', 'the wallet is not on ' + net.evmChainName);
}

/* Connect: ask for an account, then put the wallet on the Tezos X chain. Returns the EIP-55 address. */
export async function connectEvm(provider, net) {
  let accounts;
  try { accounts = await ask(provider, 'eth_requestAccounts'); }
  catch (e) { throw e && e.code === 'REJECTED' ? e : fail('WALLET_ERROR', (e && e.message) || 'the wallet did not connect', e); }
  const first = Array.isArray(accounts) ? accounts[0] : null;
  const check = checkEvmAddress(first);
  if (!check.ok) throw fail('NO_ACCOUNT', 'the wallet returned no usable address');
  await ensureChain(provider, net);
  // MetaMask grants a site its accounts per network: the grant above was for the network the wallet was on
  // then, so ask again on Tezos X if needed (the owner hit 4100 "not authorized" on send, 14 Dec 2026)
  const auth = await authorizeAccount(provider, check.address);
  if (auth === 'cancelled') throw fail('REJECTED', 'declined in the wallet');
  if (auth !== 'ok') throw fail('NO_ACCOUNT', 'the wallet did not allow this account on ' + net.evmChainName);
  return check.address;
}

const sameAddr = (a, b) => typeof a === 'string' && typeof b === 'string' && a.toLowerCase() === b.toLowerCase();

/* Is `address` usable by this site on the wallet's current network? Asks without a prompt first
   (eth_accounts), then once with one (eth_requestAccounts). 'ok' | 'cancelled' | 'other' (the wallet
   answered with other accounts or none) | 'error'.
   `ask: true` is for after the wallet has just refused a send (4100): it asks for a fresh connection
   (wallet_requestPermissions, a prompt) instead, then re-reads the accounts. MetaMask 13.55 permits a
   network added by a site with an empty account list, refuses every send there, and eth_requestAccounts
   doesn't repair it (MetaMask issue #47773; hit by the owner 14 Dec 2026). A wallet without
   wallet_requestPermissions falls back to eth_requestAccounts. */
export async function authorizeAccount(provider, address, { ask: askFirst = false } = {}) {
  const has = a => Array.isArray(a) && a.some(x => sameAddr(x, address));
  if (askFirst) {
    try {
      await provider.request({ method: 'wallet_requestPermissions', params: [{ eth_accounts: {} }] });
      return has(await provider.request({ method: 'eth_accounts' })) ? 'ok' : 'other';
    } catch (e) {
      if (codes(e).includes(4001)) return 'cancelled';
      if (!codes(e).some(c => c === 4200 || c === -32601)) return 'error';   // else: not supported, ask the old way
    }
  } else {
    try { if (has(await provider.request({ method: 'eth_accounts' }))) return 'ok'; }
    catch (e) { /* fall through to asking */ }
  }
  try {
    return has(await provider.request({ method: 'eth_requestAccounts' })) ? 'ok' : 'other';
  } catch (e) {
    return codes(e).includes(4001) ? 'cancelled' : 'error';
  }
}

/* the already-connected address, without prompting; null if none or not on the Tezos X chain */
export async function getActiveEvm(provider, net) {
  try {
    const accounts = await provider.request({ method: 'eth_accounts' });
    const check = checkEvmAddress(Array.isArray(accounts) ? accounts[0] : null);
    if (!check.ok || !(await onChain(provider, net))) return null;
    return check.address;
  } catch (e) { return null; }
}
