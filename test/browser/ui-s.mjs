/* Tezos profile lookup: expired .tez names, primary names owned elsewhere, banned objkt holders, IPFS avatars. */
import { server, browser, results, pageErrors, check, text, fresh, paste, page, TZ, setLookup } from './ui-check.mjs';
import { PAST, domain } from '../lookup-stubs.mjs';

const B = 'tz1VSUr8wwNhLAzempoch5d6hLRiTh8Cjcjb';
const C = 'tz1arN3gcvUVjQXv2UG4vWkg9jCJGFjVGevR';
const D = 'tz1hkhDoYWckAWhNyvjkvVojZ2w4fwvdeeyi';
const GATEWAY = 'https://ipfs.filebase.io/ipfs/';
const short = a => a.slice(0, 6) + '…' + a.slice(-4);

const garden = () => page.evaluate(async () => (await import('/js/state.js')).creators.map(c => ({ addr: c.addr, name: c.name, err: c._err, avatar: c.avatar, drift: c._resolverDrift || null })));
const settle = async () => {
  await page.evaluate(async () => { const { creators } = await import('/js/state.js'); for (let i = 0; i < 100 && creators.some(c => c._loading); i++) await new Promise(r => setTimeout(r, 50)); });
  await page.waitForTimeout(300);
};
const pasteList = list => page.evaluate(s => {
  const dt = new DataTransfer(); dt.setData('text', s);
  document.getElementById('search').dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }));
}, list);
const clear = async () => { await page.click('#clearBtn'); await page.click('#clearBtn'); await page.waitForTimeout(300); };
const loadList = async () => { await page.focus('#search'); await page.click('#results .ritem[data-list]'); await page.waitForTimeout(500); await settle(); };
const reload = async () => { await page.waitForTimeout(700); await page.reload(); await page.waitForSelector('#methodbar .opt'); await page.waitForTimeout(600); await settle(); };

const domains = [
  domain('alice.tez', { owner: TZ }),
  domain('gone.tez', { owner: B, reverse: true, expiration: PAST }),
  domain('primary.tez', { owner: D, address: C, reverse: true, data: { 'openid:picture': 'ipfs://QmPrimary' } }),
  domain('dev.hack.tez', { owner: B, address: null, expiration: 'none' }),
];
const holders = [
  ...Array.from({ length: 7 }, (_, i) => ({ address: B, alias: `a${i} artist`, flag: 'banned' })),
  { address: D, alias: 'real artist', flag: 'none', logo: 'ipfs://QmLogo' },
  { address: C, alias: 'null artist', flag: null },
];

try {
  // ── search
  setLookup({ holders });
  await fresh();
  await page.fill('#search', 'artist');
  await page.waitForSelector('#results .ritem[data-addr]');
  await page.waitForTimeout(400);
  const rows = await page.$$eval('#results .ritem[data-addr] .rn', els => els.map(e => e.textContent));
  check('search shows real and null-flag objkt holders and no banned ones', rows.join('|') === 'null artist|real artist', rows.join('|'));
  check('a search avatar loads from the IPFS gateway', await page.$eval(`#results .ritem[data-addr="${D}"] img`, i => i.src) === GATEWAY + 'QmLogo');
  await page.click(`#results .ritem[data-addr="${D}"]`); await settle();
  let g = await garden();
  check('picking the result adds that wallet with its avatar', g.length === 1 && g[0].addr === D && g[0].name === 'real artist' && g[0].avatar === GATEWAY + 'QmLogo', JSON.stringify(g));

  // ── typed names
  setLookup({ domains });
  await fresh();
  await paste('gone.tez'); await settle();
  g = await garden();
  check('a typed expired name is not found', g[0].err === 'not found' && !g[0].addr && /not found/.test(await text('#grid')), JSON.stringify(g));
  await page.click('#sprinkleBtn'); await page.waitForTimeout(500); await page.click('#connectBtn'); await page.waitForTimeout(1000);
  check('...and the confirm dialog refuses to send', /Remove the flagged recipient/.test(await text('#overlay')) && await page.$eval('#confirmBtn', b => b.disabled));

  // ── pasted list
  await fresh();
  await pasteList(`alice.tez, dev.hack.tez, ${C}`); await page.waitForTimeout(400); await settle();
  g = await garden();
  check('a pasted list resolves a live name and a subdomain with no expiration', g[0]?.addr === TZ && g[1]?.addr === B, JSON.stringify(g));
  check('a pasted address shows the primary name another wallet owns', g[2]?.name === 'primary.tez' && (await text('#grid')).includes('primary.tez'), JSON.stringify(g[2]));
  check('...with its picture from the IPFS gateway', await page.$eval('#grid .tile:nth-child(3) img.av', i => i.src === 'https://ipfs.filebase.io/ipfs/QmPrimary' && i.naturalWidth > 0));

  // ── confirm dialog
  await page.click('#sprinkleBtn'); await page.waitForTimeout(700);
  const table = await text('#confirmTable');
  check('the confirm dialog shows the same names', /alice\.tez/.test(table) && /dev\.hack\.tez/.test(table) && /primary\.tez/.test(table), table);
  check('...and no unnamed warning', !/No name|no name/.test(await text('#confirmWarn') || ''), await text('#confirmWarn'));
  await page.click('#ovClose');

  // ── saved list and draft after a name expires
  await page.click('#saveListBtn'); await page.fill('#listName', 'friends'); await page.click('#saveNameOk'); await page.waitForTimeout(400);
  const expired = domains.map(d => d.name === 'alice.tez' ? { ...d, expiration: PAST, address: { address: D } } : d);
  setLookup({ domains: expired });
  await reload();
  g = await garden();
  check('draft: an expired name keeps paying the saved address', g[0].addr === TZ && !g[0].err && !g[0].drift, JSON.stringify(g[0]));
  check('draft: the expired name is no longer shown', g[0].name === short(TZ) && !(await text('#grid')).includes('alice.tez'), g[0].name);
  await clear(); await loadList();
  g = await garden();
  check('saved list: same address, expired name dropped, others kept', g[0].addr === TZ && g[0].name === short(TZ) && g[1].name === 'dev.hack.tez' && g[2].name === 'primary.tez', JSON.stringify(g));
  await page.click('#sprinkleBtn'); await page.waitForTimeout(700);
  check('...and the confirm dialog now warns that it has no name', /no name was found/.test(await text('#confirmWarn') || ''), await text('#confirmWarn'));
  await page.click('#ovClose');

  setLookup({ domains: domains.map(d => d.name === 'alice.tez' ? { ...d, address: { address: D } } : d) });
  await clear(); await loadList();
  g = await garden();
  check('saved list: a live name that moved still shows drift', g[0].addr === TZ && g[0].drift === D && /now points to/.test(await text('#grid')), JSON.stringify(g[0]));

  await page.evaluate(({ C }) => {
    const l = JSON.parse(localStorage.getItem('sprinklerx-lists'));
    l[0].recipients = [{ input: C, address: C, name: 'primary.tez', avatar: 'https://ipfs.io/ipfs/QmOld' }];
    localStorage.setItem('sprinklerx-lists', JSON.stringify(l));
  }, { C });
  await clear(); await page.focus('#search'); await page.waitForSelector('#results .ritem[data-list]');
  check('saved list: an old ipfs.io avatar moves to the new gateway', await page.$eval('#results .stack img', i => i.src) === GATEWAY + 'QmOld');
  await loadList();
  check('...in the garden too', (await garden())[0].avatar === GATEWAY + 'QmOld');

  // ── ?to=
  setLookup({ domains });
  await fresh(`?to=gone.tez,alice.tez,${B}`); await page.waitForTimeout(500); await settle();
  g = await garden();
  check('?to=: the expired name is not found and the live one resolves', g[0].err === 'not found' && g[1].addr === TZ, JSON.stringify(g));
  check('?to=: a wallet shows its live subdomain over an expired primary name', g[2].name === 'dev.hack.tez', JSON.stringify(g[2]));

  console.log('\npage errors:', pageErrors.length ? [...new Set(pageErrors)] : 'none');
  console.log(results.every(Boolean) && !pageErrors.length ? `\nall ${results.length} checks passed` : `\n${results.filter(x => !x).length} FAILED of ${results.length}`);
} catch (e) { console.log('SCRIPT ERROR:', e.message.slice(0, 300)); results.push(false); }
await browser.close(); server.close();
process.exit(results.every(Boolean) && !pageErrors.length ? 0 : 1);
