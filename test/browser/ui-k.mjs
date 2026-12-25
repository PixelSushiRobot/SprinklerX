import { server, browser, results, pageErrors, check, text, fresh, paste, page, TZ } from './ui-check.mjs';
import { openAndConnect } from './ui-b.mjs';

const VB = '0xd8dA6BF26964aF9D7eEd9e03E53415D37aA96045';
const OTHER = '0x118e01134830Ec6DaeE9d492a41a02fC590719D8';
const EVIL = '0x77c37a6d7AB2F1385E8D2312fd3035026e7d337f';
const entry = (addr, name, avatar) => [{ address: addr.toLowerCase(), identity: name, platform: 'ens', displayName: name, avatar }];

let mode = 'ok';
const cors = { 'access-control-allow-origin': '*' };
const profile = (addr, name, platform, avatar) => ({ address: addr.toLowerCase(), identity: name, platform, displayName: name, avatar });
await page.route('https://api.web3.bio/domain/**', r => {
  const name = decodeURIComponent(r.request().url().split('/domain/')[1]).toLowerCase();
  if (mode === 'down') return r.fulfill({ status: 503, headers: cors, body: 'down' });
  if (name === 'vitalik.eth') return r.fulfill({ contentType: 'application/json', headers: cors, body: JSON.stringify({ identity: 'vitalik.eth', platform: 'ens', resolvedAddress: VB.toLowerCase() }) });
  if (name === 'jesse.base.eth') return r.fulfill({ contentType: 'application/json', headers: cors, body: JSON.stringify({ identity: 'jesse.base.eth', platform: 'basenames', resolvedAddress: '0x2211d1d0020daea8039e46cf1367962070d77da9' }) });
  return r.fulfill({ status: 404, headers: cors, body: '{}' });
});
await page.route('https://api.web3.bio/ns/**', r => {
  const a = decodeURIComponent(r.request().url().split('/ns/')[1]).toLowerCase();
  if (mode === 'down') return r.fulfill({ status: 503, headers: cors, body: 'down' });
  if (a === VB.toLowerCase()) return r.fulfill({ contentType: 'application/json', headers: cors, body: JSON.stringify(entry(VB, 'vitalik.eth', 'https://euc.li/vitalik.eth')) });
  if (a === EVIL.toLowerCase()) return r.fulfill({ contentType: 'application/json', headers: cors, body: JSON.stringify(entry(EVIL, '<img src=x onerror=window.__pwned=1>\u202Eevil.eth', 'javascript:window.__pwned=2')) });
  // another account that merely links to OTHER: a different address, so it must not be used
  if (a === OTHER.toLowerCase()) return r.fulfill({ contentType: 'application/json', headers: cors, body: JSON.stringify(entry('0x' + '9'.repeat(40), 'someone-else.eth', null)) });
  if (a === 'ens/vitalik.eth') return r.fulfill({ contentType: 'application/json', headers: cors, body: JSON.stringify(profile(VB, 'vitalik.eth', 'ens', 'https://euc.li/vitalik.eth')) });
  if (a === 'basenames/jesse.base.eth') return r.fulfill({ contentType: 'application/json', headers: cors, body: JSON.stringify(profile('0x2211d1d0020daea8039e46cf1367962070d77da9', 'jesse.base.eth', 'basenames', null)) });
  if (a === 'lens/vitalik.lens') return r.fulfill({ contentType: 'application/json', headers: cors, body: JSON.stringify(profile(VB, 'vitalik.lens', 'lens', null)) });
  if (a === 'farcaster/dwr') return r.fulfill({ contentType: 'application/json', headers: cors, body: JSON.stringify(profile('0x6ce09ed5526de4afe4a981ad86d17b2f5c92fea5', 'dwr', 'farcaster', null)) });
  // a look-alike: the platform answers, but the identity is not the typed name
  if (a === 'ens/lookalike.eth') return r.fulfill({ contentType: 'application/json', headers: cors, body: JSON.stringify(profile(VB, 'other.eth', 'ens', null)) });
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
  await page.fill('#search', 'vitalik.eth');
  await page.waitForSelector('#results .ritem[data-addr]', { timeout: 8000 });
  const ethRow = await text('#results .ritem[data-addr]');
  check('typing vitalik.eth shows the resolved 0x before add', /vitalik\.eth/.test(ethRow) && /0xd8dA6B…6045/.test(ethRow) && /ens/.test(ethRow), ethRow);
  await page.click('#results .ritem[data-addr]');
  await settle();
  const added = await page.evaluate(async () => (await import('/js/state.js')).creators.map(c => ({ kind: c.kind, addr: c.addr, name: c.name, pinned: c._pinnedAddr })));
  check('...and adding it pins that address', added.length === 1 && added[0].kind === 'evm' && added[0].addr === VB && added[0].pinned === VB && added[0].name === 'vitalik.eth', JSON.stringify(added));

  await fresh();
  await page.fill('#search', 'vitalik');
  await page.waitForTimeout(900);
  check('a prefix like vitalik does not resolve an EVM name', (await page.locator('#results .ritem[data-addr]').count()) === 0, await text('#results'));

  await fresh();
  await page.fill('#search', 'lookalike.eth');
  await page.waitForTimeout(900);
  check('a name whose profile identity does not match is not offered', (await page.locator('#results .ritem[data-addr]').count()) === 0, await text('#results'));

  await fresh();
  await page.fill('#search', 'nobody.eth');
  await page.waitForFunction(() => /no matches/.test(document.querySelector('#results')?.textContent || ''), null, { timeout: 8000 });
  check('empty search copy mentions 0x', /0x/.test(await text('#results')), await text('#results'));

  await fresh();
  await page.fill('#search', 'jesse.base.eth');
  await page.waitForSelector('#results .ritem[data-addr]', { timeout: 8000 });
  check('an exact .base.eth name resolves', /jesse\.base\.eth/.test(await text('#results .ritem[data-addr]')), await text('#results'));
  await page.fill('#search', 'vitalik.lens');
  await page.waitForSelector('#results .ritem[data-addr]', { timeout: 8000 });
  check('an exact Lens name resolves', /vitalik\.lens/.test(await text('#results .ritem[data-addr]')) && /lens/.test(await text('#results .ritem[data-addr]')), await text('#results'));
  await page.fill('#search', 'dwr.farcaster');
  await page.waitForSelector('#results .ritem[data-addr]', { timeout: 8000 });
  check('an exact Farcaster name resolves', /dwr\.farcaster/.test(await text('#results .ritem[data-addr]')) && /farcaster/.test(await text('#results .ritem[data-addr]')), await text('#results'));

  await fresh();
  await page.evaluate(async () => { const m = await import('/js/search.js'); await m.addMany('vitalik.eth'); });
  await settle();
  const pasted = await page.evaluate(async () => (await import('/js/state.js')).creators.map(c => c.addr));
  check('pasting an exact EVM name adds the resolved address', pasted.length === 1 && pasted[0] === VB, JSON.stringify(pasted));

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
