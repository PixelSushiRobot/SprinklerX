/* Apply a saved theme before first paint, so the page doesn't flash.
   A classic (non-module) script loaded in <head> before the stylesheet: it runs
   synchronously, before anything draws. DESIGN.md has this inline, but the page's CSP
   (script-src 'self' https://esm.sh) blocks inline scripts, so it lives in its own file.
   The key is `theme` (the PSR Kitchen standard). */
try {
  const t = localStorage.getItem('theme');
  if (t === 'light' || t === 'dark') document.documentElement.dataset.theme = t;
} catch (e) { }
