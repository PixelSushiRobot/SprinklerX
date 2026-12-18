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

const FROM = 'https://wallet.kukai.app';
let on = false;

/* The rewritten URL, or the same value when it is not exactly the mainnet Kukai web wallet. */
export function kukaiRewrite(url, to = NETS.previewnet.kukaiLink) {
  if (typeof url !== 'string' || !url.startsWith(FROM)) return url;
  const rest = url.slice(FROM.length);
  if (rest !== '' && !'/?#'.includes(rest[0])) return url;   // wallet.kukai.app.evil.com, wallet.kukai.appx
  return to + rest;
}

export function setKukaiLink(enabled) { on = !!enabled; }

let installed = false;
export function installKukaiLink(win = globalThis.window) {
  if (installed || !win) return;
  installed = true;
  const fix = u => (on ? kukaiRewrite(typeof u === 'string' ? u : (u && u.href) || u) : u);

  const open = win.open;
  if (typeof open === 'function') win.open = function (url, ...rest) { return open.call(this, fix(url), ...rest); };

  const A = win.HTMLAnchorElement && win.HTMLAnchorElement.prototype;
  if (!A) return;
  const before = a => { if (on && a && typeof a.href === 'string') { const n = kukaiRewrite(a.href); if (n !== a.href) a.href = n; } };
  const click = A.click;
  A.click = function () { before(this); return click.call(this); };
  const dispatch = win.EventTarget.prototype.dispatchEvent;
  A.dispatchEvent = function (ev) { if (ev && ev.type === 'click') before(this); return dispatch.call(this, ev); };
}
