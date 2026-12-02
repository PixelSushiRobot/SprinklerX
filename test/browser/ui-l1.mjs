import { server, browser, results, pageErrors, check, text, visible, fresh, paste, page, TZ } from './ui-check.mjs';

try {
  const TZ2 = 'tz1VSUr8wwNhLAzempoch5d6hLRiTh8Cjcjb';
  await fresh();
  await paste(TZ); await paste(TZ2);
  await page.fill('#amount', '10'); await page.dispatchEvent('#amount', 'input');
  await page.click('#sprinkleBtn'); await page.waitForTimeout(600);
  check('L1: the dialog says "Paying on: Tezos"', (await text('#payingVal')) === 'Tezos mainnet', await text('#payingVal'));
  check('L1: no Tezos X lines are shown', !(await visible('#xNote')) && !(await visible('#balRow')));
  await page.click('#connectBtn'); await page.waitForTimeout(800);
  const net = await page.evaluate(() => window.__stub.clients.at(-1).network);
  check('L1: the wallet is asked for mainnet, exactly as before', net.type === 'mainnet', JSON.stringify(net));
  check('L1: send is enabled once connected', !(await page.$eval('#confirmBtn', b => b.disabled)));
  await page.click('#confirmBtn');
  await page.waitForSelector('#successPane', { state: 'visible', timeout: 10000 });
  const sent = await page.evaluate(() => window.__stub.sent);
  const ops = sent[0].operationDetails;
  check('L1: ONE request with one plain transfer per recipient (the old batch)', sent.length === 1 && ops.length === 2 && ops.every(o => o.kind === 'transaction' && !o.parameters), JSON.stringify(ops.map(o => [o.destination.slice(0, 6), o.amount])));
  check('L1: the amounts add up to the pot', ops.reduce((s, o) => s + BigInt(o.amount), 0n) === 10_000_000n);
  check('L1: no contract call, and no balance read on Tezos X', ops.every(o => o.destination.startsWith('tz1')));
  check('L1: the success link goes to the mainnet explorer', /^https:\/\/tzkt\.io\//.test(await page.getAttribute('#txLink', 'href')), await page.getAttribute('#txLink', 'href'));
  check('L1: the card is drawn (canvas has content)', await page.evaluate(() => { const c = document.getElementById('gardenCanvas'); const d = c.getContext('2d').getImageData(0, 0, 40, 40).data; return d.some(v => v !== 0); }));

  console.log('\npage errors:', pageErrors.length ? [...new Set(pageErrors)] : 'none');
  console.log(results.every(Boolean) && !pageErrors.length ? `\nall ${results.length} checks passed` : `\n${results.filter(x => !x).length} FAILED of ${results.length}`);
} catch (e) { console.log('SCRIPT ERROR:', e.message.slice(0, 300)); results.push(false); }
await browser.close(); server.close();
process.exit(results.every(Boolean) && !pageErrors.length ? 0 : 1);
