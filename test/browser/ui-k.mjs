import { server, browser, results, pageErrors, check, text, fresh, paste, page, TZ } from './ui-check.mjs';
import { openAndConnect } from './ui-b.mjs';

const VB = '0xd8dA6BF26964aF9D7eEd9e03E53415D37aA96045';
const OTHER = '0x118e01134830Ec6DaeE9d492a41a02fC590719D8';
const EVIL = '0x77c37a6d7AB2F1385E8D2312fd3035026e7d337f';
const entry = (addr, name, avatar) => [{ address: addr.toLowerCase(), identity: name, platform: 'ens', displayName: name, avatar }];

let mode = 'ok';
await page.route('https://api.web3.bio/ns/**', r => {
  const a = decodeURIComponent(r.request().url().split('/ns/')[1]).toLowerCase();
  const cors = { 'access-control-allow-origin': '*' };
  if (mode === 'down') return r.fulfill({ status: 503, headers: cors, body: 'down' });
  if (a === VB.toLowerCase()) return r.fulfill({ contentType: 'application/json', headers: cors, body: JSON.stringify(entry(VB, 'vitalik.eth', 'https://euc.li/vitalik.eth')) });
  if (a === EVIL.toLowerCase()) return r.fulfill({ contentType: 'application/json', headers: cors, body: JSON.stringify(entry(EVIL, '<img src=x onerror=window.__pwned=1>\u202Eevil.eth', 'javascript:window.__pwned=2')) });
  // another account that merely links to OTHER: a different address, so it must not be used
  if (a === OTHER.toLowerCase()) return r.fulfill({ contentType: 'application/json', headers: cors, body: JSON.stringify(entry('0x' + '9'.repeat(40), 'someone-else.eth', null)) });
  return r.fulfill({ contentType: 'application/json', headers: cors, body: '[]' });
});
const names = () => page.evaluate(async () => (await import('/js/state.js')).creators.map(c => ({ name: c.name, avatar: c.avatar, src: c._profileSource || null, loading: c._loading })));
const settle = () => page.waitForFunction(async () => (await import('/js/state.js')).creators.every(c => !c._loading), null, { timeout: 15000 });

try {
  await fresh();
  await paste(VB);
  await settle();
  let n = await names();
  check('a name that resolves to the same address is shown', n[0].name === 'vitalik.eth' && n[0].src === 'ens', JSON.stringify(n));
  check('...with its avatar', n[0].avatar === 'https://euc.li/vitalik.eth');
  check('...and the tile shows the name', (await text('#grid .tile .nm')) === 'vitalik.eth', await text('#grid .tile .nm'));
  check('...and the tile still says EVM once the name has resolved', (await text('#grid .tile .kind')) === 'EVM', await text('#grid .tile .kind'));

  await fresh();
  await paste(OTHER);
  await settle();
  n = await names();
  check('a profile of a DIFFERENT address is ignored: the short address stays', n[0].name === '0x118e…19D8' && n[0].src === null, JSON.stringify(n));

  await fresh();
  await paste(EVIL);
  await settle();
  n = await names();
  check('a hostile name is cleaned of the direction override, and the bad avatar is dropped', !n[0].name.includes('\u202e') && n[0].avatar === null, JSON.stringify(n));
  check('...and runs no script, in the tile or in the dialog', (await page.evaluate(() => window.__pwned)) === undefined);
  await paste(TZ);
  await page.fill('#amount', '1'); await page.dispatchEvent('#amount', 'input');
  await page.click('#sprinkleBtn'); await page.waitForTimeout(600);
  check('...the dialog shows it as plain text', /<img src=x/.test((await text('#confirmTable')) || '') && (await page.locator('#confirmTable img[src="x"]').count()) === 0 && (await page.evaluate(() => window.__pwned)) === undefined);
  await page.click('#ovClose');

  // a recipient removed while its lookup is still in flight must not get a profile applied afterwards
  await page.unroute('https://api.web3.bio/ns/**');
  await page.route('https://api.web3.bio/ns/**', async r => {
    await new Promise(res => setTimeout(res, 900));            // slow answer
    r.fulfill({ contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(entry(VB, 'vitalik.eth', 'https://euc.li/vitalik.eth')) });
  });
  await fresh();
  await paste(VB);
  const removed = await page.evaluate(async () => {
    const m = await import('/js/state.js');
    const c = m.creators[0];
    m.creators.splice(0, 1);                                    // the user removes it while the lookup is pending
    return !!c;
  });
  await page.waitForTimeout(1800);
  const leaked = await page.evaluate(async () => (await import('/js/state.js')).creators.length);
  check('a recipient removed while its name is loading stays removed, and nothing is applied to it', removed && leaked === 0);
  const orphan = await page.evaluate(async () => { const m = await import('/js/api.js'); const s = await import('/js/state.js'); const c = s.makeCreator('0xd8dA6BF26964aF9D7eEd9e03E53415D37aA96045'); await m.enrichCreator(c); return { name: c.name, src: c._profileSource || null }; });
  check('...a recipient that is not in the garden is never given a name', orphan.name === '0xd8dA…6045' && orphan.src === null, JSON.stringify(orphan));
  await page.unroute('https://api.web3.bio/ns/**');
  await page.route('https://api.web3.bio/ns/**', r => r.fulfill({ status: 503, headers: { 'access-control-allow-origin': '*' }, body: 'down' }));

  mode = 'down';
  await fresh();
  await paste(VB);
  await settle();
  n = await names();
  check('with the lookup down the address is still added, resolved, and sendable', n.length === 1 && n[0].name === '0xd8dA…6045' && n[0].loading === false, JSON.stringify(n));
  await page.fill('#amount', '1'); await page.dispatchEvent('#amount', 'input');
  await page.click('#sprinkleBtn'); await page.waitForTimeout(500);
  await page.click('#connectBtn'); await page.waitForTimeout(1200);
  check('...and the Tezos X dialog still lets it send', !(await page.$eval('#confirmBtn', b => b.disabled)));
  mode = 'ok';

  console.log('\npage errors:', pageErrors.length ? [...new Set(pageErrors)] : 'none');
  console.log(results.every(Boolean) && !pageErrors.length ? `\nall ${results.length} checks passed` : `\n${results.filter(x => !x).length} FAILED of ${results.length}`);
} catch (e) { console.log('SCRIPT ERROR:', e.message.slice(0, 300)); results.push(false); }
await browser.close(); server.close();
process.exit(results.every(Boolean) && !pageErrors.length ? 0 : 1);
