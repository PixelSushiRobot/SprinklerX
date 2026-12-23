/* The wallet button in the header, and the wallet picker it shares with the confirm dialog.

   Wording (docs/HANDOFF.md, owner 11 Dec 2026): actions are generic ("connect wallet", "Tezos
   wallet", "EVM wallet"); a list of installed wallets shows each one's own name and icon (icons were
   off for a day, 15 Dec 2026, and are back since Phantom's shows); a
   connected wallet shows its name when known.

   Everything a wallet supplies (name, icon) is set with textContent / img.src from values already
   cleaned in js/evmwallet.js. Nothing here goes through innerHTML. */
import { $ } from './dom.js';
import { creators } from './state.js';
import { routeFor } from './tezosx.js';
import { tezosxNet, TEZOSX_KEY, getPayNetKey } from './config.js';
import { manualChainText } from './evmwallet.js';
import { getSession, onSession, connectTezos, connectEvmWallet, disconnect, listEvmWallets, lastChoice, restoreSession } from './session.js';

/* Rainbow (owner, 13-14 Dec 2026): needs Previewnet set as a testnet and its testnet mode on; see RAINBOW_TIPS.
   Takes a wallet list entry or a session. */
export const isRainbow = w => !!w && (/^me\.rainbow/i.test(w.walletId || w.rdns || '') || /rainbow/i.test(w.name || ''));
/* MetaMask 13.55 refuses sends on a network a site added (issue #47773): named only in that error. */
/* Shown when a send from Rainbow fails or is cancelled (owner, 14 and 22 Dec 2026): Rainbow adds a network as mainnet unless it is
   marked as a testnet, and counts a Previewnet balance only in testnet mode, so it can refuse a send for "not enough".
   Its "you need some Tezos X Previewnet" screen has only a close button, which the page sees as a cancel. */
export const rainbowTips = (n = tezosxNet().label) => `Using Rainbow? If it said you need some ${n}, check two things in Rainbow, then try again: ${n} is set as a Testnet in its network settings, and Testnet mode is turned on.`;
export const isMetaMask = w => !!w && (/^io\.metamask/i.test(w.walletId || w.rdns || '') || /metamask/i.test(w.name || ''));

export const shortAddr = a => (a ? a.slice(0, 6) + '…' + a.slice(-4) : '');

/* The Tezos network this garden pays on, so a Tezos wallet is connected where it will be used. */
export const tezosKeyForGarden = () => (routeFor(creators, tezosxNet(), 'tezos').route === 'tezosx' ? TEZOSX_KEY : getPayNetKey());

/* "Rabby · 0xcDf6…2cBA", or "Tezos wallet · tz1a…" when the brand is not known */
export const sessionWho = s => (s ? s.name || (s.kind === 'evm' ? 'EVM wallet' : 'Tezos wallet') : '');   // the wallet's own name, as it announces it
export function sessionLabel(s) {
  if (!s) return '';
  return sessionWho(s) + ' · ' + shortAddr(s.address);
}

/* The wallet refused to add the network: give the details to add it by hand. */
export const addFailedText = () => "Your wallet couldn't add " + tezosxNet().label + ". Add it in the wallet's network settings (" + manualChainText(tezosxNet()) + '), then connect again.';

/* One plain sentence for a failed connect. Tezos wording is the one the dialog always used. */
export function connectErrorText(e, kind) {
  const m = (e && e.message) || '';
  if (e && e.code === 'REJECTED') return 'You declined in the wallet.';
  if (e && e.code === 'NO_ACCOUNT') return "The wallet didn't share an account. Unlock it and try again.";
  if (kind === 'evm') {
    if (e && e.code === 'WRONG_NETWORK') return "Your wallet didn't switch to " + tezosxNet().label + ". Switch it in the wallet and try again.";
    if (e && e.code === 'ADD_FAILED') return addFailedText();
    return 'The wallet could not connect' + (m ? ': ' + m : '.');
  }
  if (e && e.code === 'WRONG_NETWORK') return 'That wallet account is on a different network. Switch it to ' + tezosxNet().label + ' in the wallet, or use another account.';
  if ((e && e.code === 'LOAD') || /load|unavailable|library/i.test(m)) return "wallet library didn't load — hard-refresh and try again";
  if (e && (e.errorType === 'ABORTED_ERROR' || /abort|cancel|closed the modal/i.test(m))) return 'connection cancelled — try again';
  return 'wallet error: ' + (m || 'unknown — see console');
}

const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text !== undefined) n.textContent = text; return n; };

/* Draws the picker into `box`: a Tezos wallet option, then the installed EVM wallets by name.
   The remembered kind goes first. onError(text) shows a failed connect; tezosKey() is the
   network a Tezos wallet should connect on. */
export function renderPicker(box, { tezosKey = tezosKeyForGarden, onError = () => {}, idPrefix = 'pick', tezosId = null } = {}) {
  box.textContent = '';
  box.classList.add('wpick');
  const last = lastChoice();
  let busy = false;
  const run = async (btn, kind, fn) => {
    if (busy) return;
    busy = true; onError('');
    const label = btn.querySelector('.wpick-name'), was = label.textContent;
    btn.disabled = true; label.textContent = 'connecting…';
    try { await fn(); }
    catch (e) {
      console.error('[sprinkler x] connect failed:', e);
      onError(connectErrorText(e, kind));
      if (btn.isConnected) { btn.disabled = false; label.textContent = was; }
    } finally { busy = false; }
  };

  const tezSec = el('div', 'wpick-sec');
  tezSec.append(el('div', 'wpick-h', 'Tezos wallet'));
  const tb = el('button', 'wpick-item'); tb.type = 'button'; tb.id = tezosId || idPrefix + 'Tezos';
  tb.append(el('span', 'wpick-name', 'Connect Tezos Wallet'));
  tb.onclick = () => run(tb, 'tezos', () => connectTezos(tezosKey()));
  tezSec.append(tb);

  const evmSec = el('div', 'wpick-sec');
  evmSec.append(el('div', 'wpick-h', 'EVM wallet'));
  const list = el('div', 'wpick-list'); list.append(el('p', 'wpick-empty', 'looking for wallets…'));
  evmSec.append(list);
  // ask again each time the list opens: a wallet that answered late, or loaded after the page, still shows up
  listEvmWallets({ refresh: true }).then(wallets => {
    list.textContent = '';
    if (!wallets.length) { list.append(el('p', 'wpick-empty', 'No EVM wallet found in this browser.')); return; }
    wallets.forEach((w, i) => {
      const b = el('button', 'wpick-item'); b.type = 'button'; b.id = idPrefix + 'Evm' + i; b.dataset.wallet = w.rdns || w.id;
      if (w.icon) { const img = el('img', 'wpick-icon'); img.alt = ''; img.src = w.icon; img.onerror = () => img.remove(); b.append(img); }
      b.append(el('span', 'wpick-name', w.name));   // the wallet's own name: "Rabby Wallet", "MetaMask" (owner, 16 Dec 2026)
      if (last && last.kind === 'evm' && last.evm === (w.rdns || w.id)) b.append(el('span', 'wpick-tag', 'last used'));
      b.onclick = () => run(b, 'evm', () => connectEvmWallet(w));
      list.append(b);
    });
  });

  if (last && last.kind === 'evm') box.append(evmSec, tezSec); else box.append(tezSec, evmSec);
}

/* ---- the header button ---- */
const bar = $('walletBar');
let menuOpen = false;

function closeMenu() {
  menuOpen = false;
  const m = $('walletMenu'); if (m) m.hidden = true;
  const b = $('hdrWallet'); if (b) b.setAttribute('aria-expanded', 'false');
}
function openMenu() {
  menuOpen = true;
  const m = $('walletMenu'), s = getSession();
  m.textContent = '';
  const err = el('p', 'note err wmenu-err');
  if (s) {
    m.append(el('p', 'wmenu-who', sessionLabel(s)));
    const d = el('button', 'flink', 'disconnect'); d.type = 'button'; d.id = 'hdrDisconnect';
    d.onclick = async () => { closeMenu(); await disconnect(); };
    const sw = el('button', 'flink', 'use another wallet'); sw.type = 'button'; sw.id = 'hdrSwitch';
    sw.onclick = () => { const p = el('div'); m.replaceChildren(p, err); renderPicker(p, { onError: t => { err.textContent = t; }, idPrefix: 'hdr' }); };
    const row = el('div', 'wmenu-acts'); row.append(sw, d);
    m.append(row);
  } else {
    const p = el('div'); m.append(p);
    renderPicker(p, { onError: t => { err.textContent = t; }, idPrefix: 'hdr' });
  }
  m.append(err);
  m.hidden = false;
  $('hdrWallet').setAttribute('aria-expanded', 'true');
  placeMenu();
}

/* Keep the menu inside the screen on narrow layouts: it hangs from the wallet button's right edge, and is
   shifted right when that would push its left edge past the screen (owner, 15 Dec 2026). */
const EDGE = 8;
function placeMenu() {
  const m = $('walletMenu');
  if (!m || m.hidden) return;
  m.style.right = '0px';
  const left = m.getBoundingClientRect().left;
  if (left < EDGE) m.style.right = (left - EDGE) + 'px';
}
window.addEventListener('resize', () => { if (menuOpen) placeMenu(); });

function renderBar() {
  if (!bar) return;
  const s = getSession();
  bar.textContent = '';
  const b = el('button', 'btn ghost wc-btn hdr-wallet'); b.type = 'button'; b.id = 'hdrWallet';
  b.setAttribute('aria-haspopup', 'true'); b.setAttribute('aria-expanded', 'false');
  if (s) {
    if (s.icon) { const img = el('img', 'wpick-icon'); img.alt = ''; img.src = s.icon; img.onerror = () => img.remove(); b.append(img); }
    // name and address in separate spans: a long name is the part that gets cut ("…"), the address always
    // shows whole, as 6…4 for both kinds (owner, 17 Dec 2026). Same text as sessionLabel().
    b.append(el('span', 'hdr-who', sessionWho(s) + ' · '), el('span', 'hdr-addr', shortAddr(s.address)));
    b.title = 'Connected wallet';
  } else b.append(el('span', '', 'connect wallet'));
  b.onclick = e => { e.stopPropagation(); if (menuOpen) closeMenu(); else openMenu(); };
  const m = el('div', 'wmenu'); m.id = 'walletMenu'; m.hidden = true; m.setAttribute('role', 'dialog'); m.setAttribute('aria-label', 'Wallet');
  m.onclick = e => e.stopPropagation();
  bar.append(b, m);
  menuOpen = false;
}

if (bar) {
  onSession(() => renderBar());
  document.addEventListener('click', () => { if (menuOpen) closeMenu(); });
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && menuOpen) { closeMenu(); $('hdrWallet').focus(); } });
  renderBar();
  restoreSession();
}
