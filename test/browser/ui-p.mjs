/* SX-01 (security review, 24 Dec 2026): a send whose outcome is unknown pauses the dialog until it is known.
   The wallet stub (ui-check.mjs) throws window.__stubError from requestOperation, after the page has asked it to sign. */
import { server, browser, results, pageErrors, check, text, visible, fresh, paste, page, TZ } from './ui-check.mjs';
import { open, openAndConnect } from './ui-b.mjs';

const OPHASH = 'ooZbr31yfEfXrejpDUMbsy9qQGXqX82G7Hrhu2FQSGYx1x9Y7Yy';
const TZ2 = 'tz1VSUr8wwNhLAzempoch5d6hLRiTh8Cjcjb';
const btnOff = () => page.$eval('#confirmBtn', b => b.disabled);
const stored = () => page.evaluate(() => localStorage.getItem('sprinklerx-pending'));
const sends = () => page.evaluate(() => window.__stub.sent.length);

try {
  // 1. Tezos X, a lost response after the wallet was asked
  await open();
  await openAndConnect();
  await page.evaluate(() => { window.__stubError = { message: 'Failed to fetch' }; });
  await page.click('#confirmBtn'); await page.waitForTimeout(1200);
  const msg = (await text('#sprinkleErr')) || '';
  check('Tezos X, lost response: says it may have been sent, not "nothing was sent"', /may have been/.test(msg) && /Don't send it again/.test(msg) && !/nothing was sent/i.test(msg), msg);
  check('...send is off', await btnOff());
  check('...the note says sending is paused, and offers the override', /sending is paused/.test((await text('#confirmNote')) || '') && await visible('#pendingClear'), await text('#confirmNote'));
  check('...and the send is recorded in local storage', !!(await stored()));
  check('...no success screen', !(await visible('#successPane')));

  // closing and reopening does not clear it
  await page.evaluate(() => { window.__stubError = null; });
  await page.click('#ovClose');
  await page.click('#sprinkleBtn'); await page.waitForTimeout(800);
  check('closed and reopened: still paused', await btnOff() && /sending is paused/.test((await text('#confirmNote')) || ''), await text('#confirmNote'));
  const before = await sends();
  await page.$eval('#confirmBtn', b => { b.disabled = false; b.click(); });   // even a forced click sends nothing
  await page.waitForTimeout(600);
  check('...a forced click on send asks the wallet for nothing', (await sends()) === before);

  // a reload does not clear it either
  await page.reload(); await page.waitForSelector('#methodbar .opt'); await page.waitForTimeout(1500);
  const n = await page.evaluate(async () => (await import('/js/state.js')).creators.length);
  if (!n) { await paste(TZ); await paste('0xd8dA6BF26964aF9D7eEd9e03E53415D37aA96045'); await page.fill('#amount', '1'); await page.dispatchEvent('#amount', 'input'); }
  await page.click('#sprinkleBtn'); await page.waitForTimeout(800);
  check('reloaded: still paused', await btnOff() && /sending is paused/.test((await text('#confirmNote')) || ''), await text('#confirmNote'));

  // the override ends it
  await page.click('#pendingClear'); await page.waitForTimeout(400);
  check('"I\'ve checked: it wasn\'t sent" ends the pause', !(await stored()) && !/sending is paused/.test((await text('#confirmNote')) || ''), await text('#confirmNote'));

  // 2. a wallet refusal before sending: nothing was sent, nothing is recorded, send is available again
  await open();
  await openAndConnect();
  await page.evaluate(() => { window.__stubError = { errorType: 'TRANSACTION_INVALID_ERROR', message: 'simulation failed' }; });
  await page.click('#confirmBtn'); await page.waitForTimeout(1200);
  check('a refusal before sending is not paused', !(await stored()) && !(await btnOff()), (await text('#sprinkleErr')) + ' / ' + (await text('#confirmNote')));

  // 3. a recorded hash that the network confirms: the pause ends on its own when the dialog opens
  await open();
  await page.evaluate(h => localStorage.setItem('sprinklerx-pending', JSON.stringify({ v: 1, route: 'tezosx', net: 'previewnet', payer: '', key: '', pot: '1', n: 2, at: Date.now(), hash: h })), OPHASH);
  await page.click('#sprinkleBtn'); await page.waitForTimeout(2000);
  check('a recorded hash the network applied: unpaused, and the user is told', !(await stored()) && /went through/.test((await text('#sprinkleErr')) || ''), await text('#sprinkleErr'));

  // 4. the old all-tz route: a lost response is paused too; a cancel is not
  await fresh();
  await paste(TZ); await paste(TZ2);
  await page.fill('#amount', '10'); await page.dispatchEvent('#amount', 'input');
  await page.click('#sprinkleBtn'); await page.waitForTimeout(500);
  await page.click('#connectBtn'); await page.waitForTimeout(800);
  await page.evaluate(() => { window.__stubReject = true; });
  await page.click('#confirmBtn'); await page.waitForTimeout(800);
  check('L1, cancelled in the wallet: not paused', !(await stored()) && !(await btnOff()) && /cancelled/.test((await text('#sprinkleErr')) || ''), await text('#sprinkleErr'));
  await page.evaluate(() => { window.__stubReject = false; window.__stubError = { message: 'Failed to fetch' }; });
  await page.click('#confirmBtn'); await page.waitForTimeout(800);
  check('L1, lost response: may have been sent, paused', !!(await stored()) && await btnOff() && /may have been/.test((await text('#sprinkleErr')) || ''), await text('#sprinkleErr'));
  check('...and no success screen', !(await visible('#successPane')));

  console.log('\npage errors:', pageErrors.length ? [...new Set(pageErrors)] : 'none');
  console.log(results.every(Boolean) && !pageErrors.length ? `\nall ${results.length} checks passed` : `\n${results.filter(x => !x).length} FAILED of ${results.length}`);
} catch (e) { console.log('SCRIPT ERROR:', e.message.slice(0, 300)); results.push(false); }
await browser.close(); server.close();
process.exit(results.every(Boolean) && !pageErrors.length ? 0 : 1);
