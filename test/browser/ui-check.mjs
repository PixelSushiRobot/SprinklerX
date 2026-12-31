import { chromium } from 'playwright-core';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';

import { fileURLToPath } from 'node:url';
import { buildPlan } from '../../js/plan.js';
import { splitOperation } from '../../js/micheline.js';
import { NETS } from '../../js/config.js';
import { tzktDomains, objktHolders } from '../lookup-stubs.mjs';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');   // the repo root, wherever it was cloned
const OPHASH = 'ooZbr31yfEfXrejpDUMbsy9qQGXqX82G7Hrhu2FQSGYx1x9Y7Yy';
const STUB_PAYER = 'tz1hkhDoYWckAWhNyvjkvVojZ2w4fwvdeeyi';
const TZ_STUB = 'tz1burnburnburnburnburnburnburjAYjjX';
const EVM_STUB = '0xd8dA6BF26964aF9D7eEd9e03E53415D37aA96045';
const defaultOpMock = () => ({ kind: 'tezosx', pot: '1', addrs: [{ kind: 'tz', addr: TZ_STUB }, { kind: 'evm', addr: EVM_STUB }] });
let opMock = defaultOpMock();
const setOpMock = patch => { opMock = { ...opMock, ...patch }; };
const resetOpMock = () => { opMock = defaultOpMock(); };
function planFromOpMock() {
  const n = opMock.addrs.length;
  const shares = Array(n).fill(100 / n);
  return buildPlan(opMock.addrs.map((a, i) => ({
    kind: a.kind, addr: a.addr, name: String(i), _loading: false, _err: null, id: String(i),
  })), shares, opMock.pot).plan;
}
function tzktOpMock(status) {
  if (opMock.kind === 'l1') {
    const plan = planFromOpMock();
    return plan.recipients.map(r => ({
      type: 'transaction', status,
      sender: { address: STUB_PAYER },
      target: { address: r.addr },
      amount: String(r.mutez),
    }));
  }
  const plan = planFromOpMock();
  const KT = NETS.etherlink.contract;
  const op = splitOperation(plan, KT);
  return [{
    type: 'transaction', status,
    sender: { address: STUB_PAYER },
    target: { address: KT },
    amount: String(plan.potMutez),
    parameter: { entrypoint: 'split', value: op.parameters.value },
    errors: status === 'applied' ? undefined : [{ type: 'SUM_MISMATCH' }],
  }];
}
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.svg': 'image/svg+xml', '.webmanifest': 'application/manifest+json' };
const server = http.createServer((req, res) => {
  const p = path.join(ROOT, decodeURIComponent(req.url.split('?')[0]).replace(/^\/$/, '/index.html'));
  if (!p.startsWith(ROOT) || !fs.existsSync(p) || fs.statSync(p).isDirectory()) { res.writeHead(404); return res.end(); }
  res.writeHead(200, { 'content-type': TYPES[path.extname(p)] || 'application/octet-stream' });
  fs.createReadStream(p).pipe(res);
}).listen(8768, '127.0.0.1');

/* Which browser to drive. Set CHROME_PATH to a Chrome/Chromium binary to use your own. Otherwise this uses the
   first Chromium that `npx playwright-core install chromium` put in Playwright's cache, or a system Chrome. */
function findBrowser() {
  if (process.env.CHROME_PATH) return process.env.CHROME_PATH;
  const home = process.env.HOME || '';
  const cache = [`${home}/Library/Caches/ms-playwright`, `${home}/.cache/ms-playwright`];
  for (const root of cache) {
    if (!fs.existsSync(root)) continue;
    for (const d of fs.readdirSync(root).filter(x => x.startsWith('chromium-')).sort().reverse()) {
      for (const rel of ['chrome-mac/Chromium.app/Contents/MacOS/Chromium', 'chrome-mac-arm64/Chromium.app/Contents/MacOS/Chromium', 'chrome-linux/chrome', 'chrome-win/chrome.exe']) {
        if (fs.existsSync(`${root}/${d}/${rel}`)) return `${root}/${d}/${rel}`;
      }
    }
  }
  for (const p of ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome', '/usr/bin/chromium']) if (fs.existsSync(p)) return p;
  throw new Error('No Chrome/Chromium found. Run `npx playwright-core install chromium`, or set CHROME_PATH.');
}
const browser = await chromium.launch({ executablePath: findBrowser(), headless: true });
const page = await browser.newPage({ viewport: { width: 1200, height: 1000 } });
const pageErrors = [];
page.on('pageerror', e => pageErrors.push(e.message.slice(0, 200)));

/* the wallet SDK is replaced with a stub, so nothing real is connected or signed. It records what
   it was asked to send and reports the network and balance the test wants. */
await page.route('https://esm.sh/**', route => route.fulfill({
  contentType: 'text/javascript',
  body: `
    export class DAppClient {
      constructor(o) { this.o = o; window.__stub = window.__stub || { sent: [], clients: [] }; window.__stub.clients.push(o); this.acc = null; this.cb = null; }
      subscribeToEvent(e, cb) { this.cb = cb; }
      async getActiveAccount() { return this.acc; }
      async requestPermissions() { this.acc = { address: window.__stubAddr || 'tz1hkhDoYWckAWhNyvjkvVojZ2w4fwvdeeyi', network: window.__stubNet || this.o.network }; this.cb && this.cb(this.acc); }
      async clearActiveAccount() { this.acc = null; }
      async requestOperation(r) { window.__stub.sent.push(r); if (window.__stubError) { throw window.__stubError; } if (window.__stubReject) { const e = new Error('rejected'); e.errorType = 'ABORTED_ERROR'; throw e; } return { transactionHash: window.__stubHash || 'ooZbr31yfEfXrejpDUMbsy9qQGXqX82G7Hrhu2FQSGYx1x9Y7Yy' }; }
    }`,
}));
/* balance and operation status come from the network: serve what each scenario needs */
let balance = '5000000', opStatus = 'applied';
await page.route('**/chains/main/blocks/head/context/contracts/**/balance', r => r.fulfill({ contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(balance) }));
for (const h of ['https://data.objkt.com/**', 'https://api.tzkt.io/**', 'https://api.previewnet.tezosx.tzkt.io/**', 'https://api.etherlink.tzkt.io/**', 'https://api.shadownet.etherlink.tzkt.io/**', 'https://api.shadownet.tzkt.io/**', 'https://shadownet.tzkt.io/**', 'https://etherlink.tzkt.io/**', 'https://crowd.thetezos.com/**', 'https://www.teztree.com/**', 'https://hacktez.com/**', 'https://avatar.objkt.com/**', 'https://api.web3.bio/**'])
  await page.route(h, r => r.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: r.request().url().includes('graphql') ? '{"data":{"holder":[]}}' : '[]' }));
/* .tez domains and objkt holders for profile lookup. Empty unless a suite calls setLookup(). */
let lookup = { domains: [], holders: [] };
const setLookup = ({ domains = [], holders = [] } = {}) => { lookup = { domains, holders }; };
const json = (r, body) => r.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(body) });
await page.route('https://api.tzkt.io/v1/domains?**', r => json(r, tzktDomains(lookup.domains, r.request().url())));
await page.route('https://data.objkt.com/**', r => json(r, objktHolders(lookup.holders, r.request().postData() || '{}')));
const PIXEL = '<svg xmlns="http://www.w3.org/2000/svg" width="8" height="8"><rect width="8" height="8" fill="#888"/></svg>';
await page.route('https://ipfs.filebase.io/**', r => r.fulfill({ status: 200, contentType: 'image/svg+xml', headers: { 'access-control-allow-origin': '*' }, body: PIXEL }));
/* LIFO: register after the generic TzKT catch-all so on-chain verification gets a real operation group */
await page.route(`**/operations/${OPHASH}`, r => r.fulfill({ contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(tzktOpMock(opStatus)) }));

const GOOD = '0xd8dA6BF26964aF9D7eEd9e03E53415D37aA96045';
const TZ = 'tz1burnburnburnburnburnburnburjAYjjX';
const results = [];
const check = (name, ok, detail = '') => { results.push(ok); console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  ->  ' + detail : ''}`); };
const text = sel => page.evaluate(s => { const e = document.querySelector(s); return e ? e.textContent.trim().replace(/\s+/g, ' ') : null; }, sel);
const visible = sel => page.evaluate(s => { const e = document.querySelector(s); return !!e && getComputedStyle(e).display !== 'none' && e.offsetParent !== null; }, sel);

async function fresh(query = '') {
  resetOpMock();
  await page.goto(`http://127.0.0.1:8768/index.html${query}`);
  await page.evaluate(() => localStorage.clear());
  await page.goto(`http://127.0.0.1:8768/index.html${query}`);
  await page.waitForSelector('#methodbar .opt');
  await page.waitForTimeout(300);
}
const paste = async s => { await page.fill('#search', s); await page.press('#search', 'Enter'); await page.waitForTimeout(500); };

/* Hidden Network row (`t`): pick Previewnet, Shadownet, or Etherlink Mainnet. */
async function pickTezosX(key) {
  if (!(await visible('#txSwitcher'))) {
    await page.keyboard.press('t');
    await page.waitForTimeout(150);
  }
  await page.click('#txTogTrigger');
  await page.waitForTimeout(150);
  await page.click(`#txTogMenu .xnet-option[data-tx="${key}"]`);
  await page.waitForTimeout(400);
}

const setBalance = b => { balance = b; };
/* the Tezos X EVM node, used only for the 0x pre-check (js/evmcheck.js): every 0x can receive unless
   a suite says otherwise. evmMode: 'ok' | 'down' (503) | 'hang' (no answer); evmRefusing: lowercase
   addresses that answer "execution reverted". */
let evmMode = 'ok', evmRefusing = new Set(), evmAsked = [];
const evmNode = r => {
  const cors = { 'access-control-allow-origin': '*' };
  let to = '';
  try { to = JSON.parse(r.request().postData() || '{}').params[0].to; } catch (e) { /* not ours */ }
  evmAsked.push(to);
  if (evmMode === 'hang') return;   // never answered: the page must give up on its own
  if (evmMode === 'down') return r.fulfill({ status: 503, headers: cors, body: 'down' });
  const body = evmRefusing.has(to)
    ? { jsonrpc: '2.0', id: 1, error: { code: 3, message: 'execution reverted', data: '0x' } }
    : { jsonrpc: '2.0', id: 1, result: '0x98496' };
  return r.fulfill({ contentType: 'application/json', headers: cors, body: JSON.stringify(body) });
};
// the same stub for every Tezos X network's EVM node (Etherlink Shadownet added 22 Dec 2026), so nothing reaches a real one
for (const host of ['https://evm.previewnet.tezosx.nomadic-labs.com/**', 'https://node.shadownet.etherlink.com/**', 'https://node.mainnet.etherlink.com/**']) await page.route(host, evmNode);
const setEvm = ({ mode = 'ok', refusing = [] } = {}) => { evmMode = mode; evmRefusing = new Set(refusing.map(a => a.toLowerCase())); evmAsked = []; };
const evmAskedList = () => [...evmAsked];
const setOp = s => { opStatus = s; };
export { page, server, browser, results, check, text, visible, fresh, paste, pickTezosX, GOOD, TZ, pageErrors, setBalance, setOp, setOpMock, setEvm, evmAskedList, setLookup };
