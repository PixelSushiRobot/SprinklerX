/* Kukai web on Tezos X Previewnet: send "Use Browser" to the Previewnet wallet, not the mainnet one.

   Restored 17 Dec 2026 (owner: Kukai opened at the wrong address after the 16 Dec removal). Octez Connect
   5.0.6's wallet list does have a Previewnet link for Kukai, but it is stored under the typed network name
   `tezosx-previewnet`. The app connects with { type: 'custom', name: 'tezosx-previewnet' } (Temple refuses
   the typed one, docs/TEZOSX_SPIKES.md), and the SDK looks the link up by network type with mainnet as the
   fallback, so it still opens https://wallet.kukai.app. That entry's host, previewnet.kukai.app, is also not
   the one the owner gave (previewnet.tezosx.kukai.app), so it is not used either.

   Temporary. Remove once the SDK picks a Previewnet link for a custom network, and Kukai web opens the right
   wallet without this. Same limits as before (SECURITY_AUDIT.md):
   - active only while the Tezos X client exists (js/wallet.js turns it on and off);
   - rewrites only a URL that is exactly https://wallet.kukai.app followed by the end, "/", "?" or "#";
   - the new host is the fixed constant NETS.previewnet.kukaiLink, never text taken from the URL; the path,
     query (the pairing data) and fragment are kept as they were.
   5.0.6 opens wallet links by clicking a link element it creates (not attached to the page) rather than
   with window.open, so both are covered. */
import { NETS } from './config.js';

/* Kukai web hosts the SDK may open: the mainnet wallet (its fallback), and the two Previewnet names that
   are not the owner's (5.0.6's own entry uses previewnet.kukai.app). Each is matched exactly. */
const FROM = ['https://wallet.kukai.app', 'https://previewnet.kukai.app', 'https://tezosx-previewnet.kukai.app'];
let on = false;

/* The rewritten URL, or the same value when it is not exactly one of the Kukai web hosts above. */
export function kukaiRewrite(url, to = NETS.previewnet.kukaiLink) {
  if (typeof url !== 'string') return url;
  for (const f of FROM) {
    if (!url.startsWith(f)) continue;
    const rest = url.slice(f.length);
    if (rest !== '' && !'/?#'.includes(rest[0])) continue;   // wallet.kukai.app.evil.com, wallet.kukai.appx
    return to + rest;
  }
  return url;
}

/* For the console: which host a wallet link went to, never the pairing data after it. */
const hostOf = u => { try { return new URL(String(u)).origin; } catch { return String(u).slice(0, 40); } };
const note = (how, from, to) => console.info('[sprinkler x] wallet link (' + how + '):', hostOf(from), from === to ? '(unchanged)' : '→ ' + hostOf(to), on ? '' : '[Tezos X rewrite off]');

export function setKukaiLink(enabled) { on = !!enabled; }

let installed = false;
export function installKukaiLink(win = globalThis.window) {
  if (installed || !win) return;
  installed = true;
  const fix = u => (on ? kukaiRewrite(typeof u === 'string' ? u : (u && u.href) || u) : u);
  const isKukai = u => typeof u === 'string' && /^https:\/\/[^/?#]*kukai\.app([/?#]|$)/i.test(u);

  const open = win.open;
  if (typeof open === 'function') win.open = function (url, ...rest) {
    const to = fix(url);
    if (isKukai(typeof url === 'string' ? url : url && url.href)) note('window.open', url, to);
    return open.call(this, to, ...rest);
  };

  const A = win.HTMLAnchorElement && win.HTMLAnchorElement.prototype;
  if (!A) return;
  const before = a => {
    if (!a || typeof a.href !== 'string' || !isKukai(a.href)) return;
    const from = a.href, n = on ? kukaiRewrite(from) : from;
    note('link', from, n);
    if (n !== from) a.href = n;
  };
  const click = A.click;
  A.click = function () { before(this); return click.call(this); };
  const dispatch = win.EventTarget.prototype.dispatchEvent;
  A.dispatchEvent = function (ev) { if (ev && ev.type === 'click') before(this); return dispatch.call(this, ev); };

  /* A real click on a link the SDK shows (a plain <a href target=_blank>, possibly inside its shadow DOM)
     goes through neither of the two above. Catch it in the capture phase, before the browser follows it,
     and change that link's href; composedPath() reaches into shadow roots. Middle-click (auxclick) and
     Enter on a focused link both arrive as these events too. 18 Dec 2026: no "wallet link" line appeared,
     so the 5.0.6 popup's Kukai web link is clicked this way. */
  const onUserClick = ev => {
    const path = typeof ev.composedPath === 'function' ? ev.composedPath() : [ev.target];
    for (const n of path) {
      if (n && typeof n.href === 'string' && typeof n.tagName === 'string' && n.tagName.toUpperCase() === 'A') { before(n); return; }
    }
  };
  if (typeof win.addEventListener === 'function') {
    win.addEventListener('click', onUserClick, true);
    win.addEventListener('auxclick', onUserClick, true);
  }
}
