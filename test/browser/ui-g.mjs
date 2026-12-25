import { server, browser, results, pageErrors, check, text, visible, fresh, paste, page, TZ, setOpMock } from './ui-check.mjs';

try {
  const TZ2 = 'tz1VSUr8wwNhLAzempoch5d6hLRiTh8Cjcjb';
  await fresh();
  await paste(TZ); await paste(TZ2);
  await page.fill('#amount', '10'); await page.dispatchEvent('#amount', 'input');
  await page.click('#sprinkleBtn'); await page.waitForTimeout(500);
  check('default: "Paying on: Tezos Mainnet"', (await text('#payingVal')) === 'Tezos Mainnet', await text('#payingVal'));
  check('default: the network row is hidden', !(await visible('#netRow')));

  // the existing hidden setting: press t outside a field to reveal the toggle
  await page.click('#ovClose');
  await page.keyboard.press('t');
  await page.click('#sprinkleBtn'); await page.waitForTimeout(500);
  check('pressing t reveals the Network toggle', await visible('#netRow'));
  check('...with the L1 toggle, not the Tezos X dropdown', await visible('#netTog') && !(await visible('#txSwitcher')));
  check('...the L1 buttons use the full network names', (await page.$$eval('#netTog button', bs => bs.map(b => b.textContent.trim()).join(' / '))) === 'Tezos Shadownet / Tezos Mainnet');
  await page.click('#netTog button[data-net="shadownet"]');
  await page.waitForTimeout(600);
  check('choosing Tezos Shadownet changes the line to Tezos Shadownet', (await text('#payingVal')) === 'Tezos Shadownet', await text('#payingVal'));
  check('...and the footer label follows', /Tezos Shadownet/.test((await text('#netLabel')) || ''), await text('#netLabel'));

  await page.click('#connectBtn'); await page.waitForTimeout(800);
  const net = await page.evaluate(() => window.__stub.clients.at(-1).network);
  check('the wallet is asked for Shadownet, not mainnet', net.name === 'Shadownet' && /shadownet/.test(net.rpcUrl), JSON.stringify(net));
  setOpMock({ kind: 'l1', pot: '10', addrs: [{ kind: 'tz', addr: TZ }, { kind: 'tz', addr: TZ2 }] });
  await page.click('#confirmBtn');
  await page.waitForSelector('#successPane', { state: 'visible', timeout: 10000 });
  const link = await page.getAttribute('#txLink', 'href');
  check('the explorer link goes to the Shadownet explorer, not mainnet', /^https:\/\/shadownet\.tzkt\.io\//.test(link), link);

  // and back
  await page.click('#ovClose');
  await page.click('#sprinkleBtn'); await page.waitForTimeout(400);
  await page.click('#netTog button[data-net="mainnet"]');
  await page.waitForTimeout(500);
  check('switching back says Tezos Mainnet again', (await text('#payingVal')) === 'Tezos Mainnet', await text('#payingVal'));

  console.log('\npage errors:', pageErrors.length ? [...new Set(pageErrors)] : 'none');
  console.log(results.every(Boolean) && !pageErrors.length ? `\nall ${results.length} checks passed` : `\n${results.filter(x => !x).length} FAILED of ${results.length}`);
} catch (e) { console.log('SCRIPT ERROR:', e.message.slice(0, 300)); results.push(false); }
await browser.close(); server.close();
process.exit(results.every(Boolean) && !pageErrors.length ? 0 : 1);
