/* Hidden Tezos X network dropdown: default Tezos X Mainnet; `t` picks testnets for dev. */
import { server, browser, results, pageErrors, check, text, visible, fresh, paste, page, GOOD, TZ, setEvm, evmAskedList, pickTezosX } from './ui-check.mjs';

try {
  await fresh();
  await paste(TZ); await paste(GOOD);
  await page.fill('#amount', '1'); await page.dispatchEvent('#amount', 'input');
  await page.click('#sprinkleBtn'); await page.waitForTimeout(800);
  check('default: a 0x garden is paid on Tezos X Mainnet', (await text('#payingVal')) === 'Tezos X Mainnet', await text('#payingVal'));
  check('default: the Network row is hidden', !(await visible('#netRow')));

  await page.click('#ovClose');
  await page.keyboard.press('t');
  setEvm();
  await page.click('#sprinkleBtn'); await page.waitForTimeout(800);
  check('pressing t reveals the Network row', await visible('#netRow'));
  check('...with the Tezos X dropdown, not the L1 toggle', await visible('#txSwitcher') && !(await visible('#netTog')));
  check('...the hidden row is labeled Network', (await text('#netRowLabel')) === 'Network', await text('#netRowLabel'));
  check('...with Tezos X Mainnet on the trigger', await page.$eval('#txTogLabel', el => el.textContent === 'Tezos X Mainnet'));

  setEvm();
  await pickTezosX('etherlink-shadownet');
  await page.waitForTimeout(600);
  check('choosing Tezos X Shadownet changes "Paying on"', (await text('#payingVal')) === 'Tezos X Shadownet', await text('#payingVal'));
  check('...and updates the trigger label', await page.$eval('#txTogLabel', el => el.textContent === 'Tezos X Shadownet'));
  check('...the destination note names it', (await text('#xNote')) === 'The Tezos creator will receive this XTZ in their account on Tezos X Shadownet, not Tezos Mainnet.', await text('#xNote'));
  check('...and the footer follows', (await text('#netLabel')) === 'try it: real search · test payouts on Tezos X Shadownet', await text('#netLabel'));
  check('...and the 0x pre-check asked again for the new network', evmAskedList().length > 0, JSON.stringify(evmAskedList()));

  setEvm();
  await pickTezosX('previewnet');
  await page.waitForTimeout(800);
  check('switching to Previewnet says Tezos X Previewnet', (await text('#payingVal')) === 'Tezos X Previewnet', await text('#payingVal'));
  const paneText = await page.evaluate(() => { const c = document.querySelector('#confirmPane').cloneNode(true); c.querySelector('#netRow').remove(); return c.textContent.replace(/\s+/g, ' '); });
  check('...no "Etherlink" is left in the dialog', !/Etherlink/.test(paneText), paneText.slice(0, 300));
  check('the payout Network row is unaffected', (await page.locator('#netTog button.on').count()) === 1);

  console.log('\npage errors:', pageErrors.length ? [...new Set(pageErrors)] : 'none');
  console.log(results.every(Boolean) && !pageErrors.length ? `\nall ${results.length} checks passed` : `\n${results.filter(x => !x).length} FAILED of ${results.length}`);
} catch (e) { console.log('SCRIPT ERROR:', e.message.slice(0, 300)); results.push(false); }
await browser.close(); server.close();
process.exit(results.every(Boolean) && !pageErrors.length ? 0 : 1);