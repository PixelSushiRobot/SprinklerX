/* Runs every browser suite in this folder, one at a time, and prints a one-line verdict for each.

     cd test && npm install && npm run browser

   Each suite loads the real page from this checkout in a headless Chrome, with the wallet SDK and every
   outside API (objkt, TzKT, Web3.bio, the Previewnet node...) replaced by stubs (see ui-check.mjs). So:
     - nothing is sent anywhere and no wallet or key is needed;
     - a pass proves the PAGE hands the wallet the right operation and shows the right dialog. It does
       NOT prove a real wallet accepts it: that was checked by hand (docs/TEZOSX_SPIKES.md).
   Needs a Chrome/Chromium: `npx playwright-core install chromium`, or set CHROME_PATH. */
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const dir = path.dirname(fileURLToPath(import.meta.url));
// ui-run runs the a/b/c/d helper files; the others are standalone
const SUITES = [
  ['ui-run.mjs', 'pasting 0x, dialog, send, refusals, links'],
  ['ui-run2.mjs', 'draft, saved lists, card'],
  ['ui-l1.mjs', 'the old all-tz route on mainnet'],
  ['ui-g.mjs', 'Shadownet toggle and the "Paying on" line'],
  ['ui-f.mjs', 'refused-send messages (Temple and Kukai shapes)'],
  ['ui-h.mjs', 'the Balance row'],
  ['ui-i.mjs', 'a wallet that returns a non-hash'],
  ['ui-j.mjs', 'old-route hash link, card and post wording'],
  ['ui-k.mjs', 'names and avatars for 0x (Web3.bio, stubbed)'],
  ['ui-m.mjs', '0x pre-check: refusing recipient, node down or slow'],
  ['ui-n.mjs', 'EVM wallet: header, picker, connect, send, remembered'],
  ['ui-o.mjs', 'the hidden Tezos X toggle: default Tezos X Mainnet; Previewnet or Shadownet via `t`'],
  ['ui-p.mjs', 'a send whose outcome is unknown pauses the dialog (SX-01)'],
  ['ui-q.mjs', 'campaign wallets: L1 by default, Etherlink 0x when the garden has a 0x'],
  ['ui-r.mjs', 'confirm-dialog warnings, one per line'],
  ['ui-s.mjs', '.tez expiry, primary names, banned objkt, IPFS'],
];

let failed = 0;
for (const [file, what] of SUITES) {
  const r = spawnSync(process.execPath, [path.join(dir, file)], { encoding: 'utf8', timeout: 300000 });
  const out = (r.stdout || '') + (r.stderr || '');
  const summary = (out.match(/all \d+ checks passed|all passed|\d+ FAILED of \d+|SCRIPT ERROR[^\n]*/g) || ['(no verdict printed)']).pop();
  const ok = r.status === 0 && /all \d+ checks passed|all passed/.test(summary);
  if (!ok) failed++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${file.padEnd(12)} ${what.padEnd(48)} ${summary}`);
  if (!ok) console.log(out.split('\n').filter(l => /FAIL|ERROR|Error/.test(l)).slice(0, 6).map(l => '        ' + l.slice(0, 200)).join('\n'));
}
console.log(failed ? `\n${failed} suite(s) FAILED` : '\nall suites passed');
process.exit(failed ? 1 : 0);
