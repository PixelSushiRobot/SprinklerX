import { server, browser, results, pageErrors, check, text, visible, fresh, paste, page, GOOD, TZ, setOpMock } from './ui-check.mjs';
import { open, openAndConnect } from './ui-b.mjs';

const TZ2 = 'tz1VSUr8wwNhLAzempoch5d6hLRiTh8Cjcjb';
const recordCard = () => page.evaluate(() => {
  window.__card = [];
  const real = CanvasRenderingContext2D.prototype.fillText;
  CanvasRenderingContext2D.prototype.fillText = function (t, ...r) { if (this.canvas && this.canvas.id === 'gardenCanvas') window.__card.push(String(t)); return real.call(this, t, ...r); };
});
const l1 = async (hash, { waitSuccess = true } = {}) => {
  await fresh();
  await paste(TZ); await paste(TZ2);
  await page.fill('#amount', '10'); await page.dispatchEvent('#amount', 'input');
  if (hash) await page.evaluate(h => { window.__stubHash = h; }, hash);
  else await page.evaluate(() => { delete window.__stubHash; });
  await page.click('#sprinkleBtn'); await page.waitForTimeout(500);
  await page.click('#connectBtn'); await page.waitForTimeout(800);
  setOpMock({ kind: 'l1', pot: '10', addrs: [{ kind: 'tz', addr: TZ }, { kind: 'tz', addr: TZ2 }] });
  await page.click('#confirmBtn');
  if (waitSuccess) await page.waitForSelector('#successPane', { state: 'visible', timeout: 10000 });
  else await page.waitForTimeout(1200);
};

try {
  // old route, normal hash: link to the mainnet explorer, as before
  await l1();
  check('L1, real hash: the link is shown and goes to the mainnet explorer', (await visible('#txLink')) && /^https:\/\/tzkt\.io\/oo/.test(await page.getAttribute('#txLink', 'href')), await page.getAttribute('#txLink', 'href'));
  check('L1: the post is the original wording', /creators\. 1 pot\. zero spreadsheets/.test(decodeURIComponent(await page.getAttribute('#shareX', 'href'))));

  // old route, odd hash: still a success screen (the wallet signed), but nothing is linked
  for (const weird of ['../../account/tz1evil', 'javascript:alert(1)']) {
    await l1(weird, { waitSuccess: false });
    check(`L1, odd hash (${weird}): the page won't link it and warns it may have sent`, !(await visible('#successPane')) && /doesn't recognise/.test((await text('#sprinkleErr')) || ''), await text('#sprinkleErr'));
    check('...and there is no explorer link', !(await visible('#txLink')) && (await page.getAttribute('#txLink', 'href')) === null);
    const links = await page.$$eval('#overlay a[href]', as => as.map(a => a.href));
    check('...and the odd value is in no link', !links.some(l => l.includes('evil') || l.startsWith('javascript:')), JSON.stringify(links));
  }

  // Tezos X (default Etherlink Mainnet): card and post do not name a test network
  await open('1.5');
  await recordCard();
  await openAndConnect();
  setOpMock({ pot: '1.5' });
  await page.click('#confirmBtn');
  await page.waitForSelector('#successPane', { state: 'visible', timeout: 10000 });
  await page.waitForTimeout(1500);
  const card = await page.evaluate(() => window.__card);
  check('Tezos X card says the pot, without a test-network banner', card.includes('WATERED WITH 1.5 XTZ') && !/PREVIEWNET|SHADOWNET/.test(card), card.filter(s => /WATERED/.test(s)).join(' | '));
  const post = decodeURIComponent(await page.getAttribute('#shareX', 'href'));
  check('Tezos X post says creators and EVM, without naming the network', /2 creators, Tezos and EVM, one pot\. 🌱/.test(post) && !/recipient/.test(post.split('?op=')[0]), post.slice(0, 140));
  check('Tezos X: the link is shown and goes to the Etherlink explorer', (await visible('#txLink')) && /etherlink\.tzkt\.io/.test(await page.getAttribute('#txLink', 'href')));

  // and the next L1 card must NOT inherit the network note
  await page.click('#ovClose');
  await fresh();
  await paste(TZ); await paste(TZ2);
  await page.fill('#amount', '10'); await page.dispatchEvent('#amount', 'input');
  await recordCard();
  await page.click('#sprinkleBtn'); await page.waitForTimeout(500);
  await page.click('#connectBtn'); await page.waitForTimeout(800);
  setOpMock({ kind: 'l1', pot: '10', addrs: [{ kind: 'tz', addr: TZ }, { kind: 'tz', addr: TZ2 }] });
  await page.click('#confirmBtn');
  await page.waitForSelector('#successPane', { state: 'visible', timeout: 10000 });
  await page.waitForTimeout(1200);
  const l1card = await page.evaluate(() => window.__card.filter(s => /WATERED/.test(s)));
  check('a later old-route card does not carry the network note', l1card.length > 0 && l1card.every(s => s === 'WATERED WITH 10 XTZ'), l1card.join(' | '));
  console.log('\npage errors:', pageErrors.length ? [...new Set(pageErrors)] : 'none');
  console.log(results.every(Boolean) && !pageErrors.length ? `\nall ${results.length} checks passed` : `\n${results.filter(x => !x).length} FAILED of ${results.length}`);
} catch (e) { console.log('SCRIPT ERROR:', e.message.slice(0, 300)); results.push(false); }
await browser.close(); server.close();
process.exit(results.every(Boolean) && !pageErrors.length ? 0 : 1);
