/* TEMPORARY workaround, remove when the wallet SDK fixes it.

   Octez Connect 5.0.5 (and 5.0.6-rc.1) open https://wallet.kukai.app for Kukai on the web
   whatever the network, because Kukai's entry in its wallet list only has `mainnet` and
   `shadownet` links. That is the mainnet wallet, which rejects Tezos X Previewnet
   (NETWORK_NOT_SUPPORTED). The Previewnet build lives at https://previewnet.tezosx.kukai.app.
   Both facts are in docs/TEZOSX_SPIKES.md. Check 5.0.6 (planned 9 Dec 2026) and delete this
   file, its import in wallet.js and `kukaiLink` in config.js once the SDK has the link.

   What it does: while a Tezos X client is active, a window.open() aimed at the mainnet Kukai
   host is pointed at the Previewnet one instead. The SDK opens a blank window first and then
   sets its location, so the returned window's location.href is rewritten too. Nothing else is
   touched: a URL is rewritten only if it is exactly the mainnet Kukai origin, and the
   replacement is a fixed constant from config.js, never anything taken from the URL. */

const FROM = 'https://wallet.kukai.app';

/* pure, so it can be tested: the rewritten URL, or the input unchanged */
export function rewriteKukaiUrl(url, target) {
  if (!target || typeof url !== 'string') return url;
  const next = url.slice(FROM.length, FROM.length + 1);
  if (!url.startsWith(FROM) || !(next === '' || next === '/' || next === '?' || next === '#')) return url;
  return target + url.slice(FROM.length);
}

let target = null;
let installed = false;

/* `to` is the Previewnet Kukai origin while a Tezos X client is active, or null to switch off */
export function setKukaiLink(to) {
  target = to || null;
  if (!installed && target && typeof window !== 'undefined') install();
}

function install() {
  installed = true;
  const realOpen = window.open.bind(window);
  window.open = (u, ...rest) => {
    const w = realOpen(typeof u === 'string' ? rewriteKukaiUrl(u, target) : u, ...rest);
    if (!w || !target) return w;
    const locationProxy = loc => new Proxy(loc, {
      set(l, k, v) { l[k] = k === 'href' ? rewriteKukaiUrl(v, target) : v; return true; },
      get(l, k) { const x = l[k]; return typeof x === 'function' ? x.bind(l) : x; }
    });
    return new Proxy(w, {
      get(t, p) {
        if (p === 'location') return locationProxy(t.location);
        const x = t[p]; return typeof x === 'function' ? x.bind(t) : x;
      },
      set(t, p, v) { t[p] = v; return true; }
    });
  };
}
