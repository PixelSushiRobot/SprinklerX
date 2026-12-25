/* The hidden Tezos X network toggle (owner, 22 Dec 2026): a garden with a 0x is paid on Tezos X Previewnet by default;
   pressing "t" shows a "Tezos X" row that can pick Etherlink Shadownet Testnet instead, and back. */
import { server, browser, results, pageErrors, check, text, visible, fresh, paste, page, GOOD, TZ, setEvm, evmAskedList } from './ui-check.mjs';

try {
  await fresh();
  await paste(TZ); await paste(GOOD);
  await page.fill('#amount', '1'); await page.dispatchEvent('#amount', 'input');
  await page.click('#sprinkleBtn'); await page.waitForTimeout(800);
  check('default: a 0x garden is paid on Tezos X Previewnet', (await text('#payingVal')) === 'Tezos X Previewnet', await text('#payingVal'));
  check('default: the Tezos X row is hidden', !(await visible('#txRow')));

  await page.click('#ovClose');
  await page.keyboard.press('t');
  setEvm();
  await page.click('#sprinkleBtn'); await page.waitForTimeout(800);
  check('pressing t reveals the Tezos X row', await visible('#txRow'));
  check('...and not the L1 payout Network row, which this garden does not use', !(await visible('#netRow')));
  check('...with Previewnet on the trigger', await page.$eval('#txTogLabel', el => el.textContent === 'Tezos X Previewnet'));

  setEvm();
  await page.click('#txTogTrigger'); await page.waitForTimeout(200);
  await page.click('#txTogMenu .xnet-option[data-tx="etherlink-shadownet"]'); await page.waitForTimeout(1000);
  check('choosing Etherlink Shadownet changes "Paying on"', (await text('#payingVal')) === 'Etherlink Shadownet', await text('#payingVal'));
  check('...and updates the trigger label', await page.$eval('#txTogLabel', el => el.textContent === 'Etherlink Shadownet'));
  check('...the destination note names it', /on Etherlink Shadownet, not on Tezos L1/.test((await text('#xNote')) || ''), await text('#xNote'));
  // the dialog's own text, without the toggle row (its "Previewnet" button is meant to be there)
  const paneText = await page.evaluate(() => { const c = document.querySelector('#confirmPane').cloneNode(true); c.querySelector('#txRow').remove(); return c.textContent.replace(/\s+/g, ' '); });
  check('...no "Previewnet" is left in the dialog', !/Previewnet/.test(paneText), paneText.slice(0, 300));
  check('...and the 0x pre-check asked again for the new network', evmAskedList().length > 0, JSON.stringify(evmAskedList()));

  await page.click('#txTogTrigger'); await page.waitForTimeout(200);
  await page.click('#txTogMenu .xnet-option[data-tx="previewnet"]'); await page.waitForTimeout(800);
  check('switching back says Tezos X Previewnet again', (await text('#payingVal')) === 'Tezos X Previewnet', await text('#payingVal'));
  check('the payout Network row is unaffected', (await page.locator('#netTog button.on').count()) === 1);

  console.log('\npage errors:', pageErrors.length ? [...new Set(pageErrors)] : 'none');
  console.log(results.every(Boolean) && !pageErrors.length ? `\nall ${results.length} checks passed` : `\n${results.filter(x => !x).length} FAILED of ${results.length}`);
} catch (e) { console.log('SCRIPT ERROR:', e.message.slice(0, 300)); results.push(false); }
await browser.close(); server.close();
process.exit(results.every(Boolean) && !pageErrors.length ? 0 : 1);
