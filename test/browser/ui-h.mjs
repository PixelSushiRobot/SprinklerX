import { server, browser, results, pageErrors, check, text, visible, page, setBalance, pickTezosX } from './ui-check.mjs';
import { open, openAndConnect } from './ui-b.mjs';

const rowOrder = () => page.$$eval('#confirmPane .rcpt .rcpt-row', rows => rows.filter(r => r.offsetParent !== null).map(r => r.querySelector('.k').textContent.trim()));

try {
  await open();
  await page.click('#sprinkleBtn'); await page.waitForTimeout(700);
  check('before a wallet is connected there is no Balance row', !(await visible('#balRow')), JSON.stringify(await rowOrder()));
  check('the old balance paragraph no longer exists', (await page.locator('#xFunds, #xFundsText, #xFundsLink, #xFundsRetry').count()) === 0);

  await page.click('#connectBtn'); await page.waitForTimeout(1200);
  const order = await rowOrder();
  check('the Balance row is directly below the From (wallet) row', order.indexOf('Balance') === order.indexOf('From') + 1 && order.indexOf('From') >= 0, JSON.stringify(order));
  check('the row shows just the balance, "5 XTZ"', (await text('#balVal')) === '5 XTZ', await text('#balVal'));
  check('no description of the balance appears anywhere below the table', !/This needs about|Balance on Tezos X|including fees/.test((await text('#confirmPane')) || ''), await text('#confirmPane'));
  check('send is enabled', !(await page.$eval('#confirmBtn', b => b.disabled)));
  await page.click('#ovClose');

  // not enough: the row shows just the balance, the note under the button says what the send needs and where to get more
  setBalance('1000');
  await open();
  await page.keyboard.press('t');
  await page.click('#sprinkleBtn'); await page.waitForTimeout(500);
  await pickTezosX('previewnet');
  await page.click('#connectBtn'); await page.waitForTimeout(1000);
  const short = (await text('#balVal')) || '';
  check('short: the row shows just the balance (owner, 23 Dec 2026)', short === '0.001 XTZ', short);
  check('short: no link on the Balance row (owner, 23 Dec 2026: it wrapped there)', (await page.$$('#balVal a')).length === 0);
  check('short: the note under the button links to the Previewnet faucet', /faucet\.previewnet/.test((await page.getAttribute('#confirmNote a', 'href')) || ''));
  check('short: the link opens in a new tab safely', (await page.getAttribute('#confirmNote a', 'target')) === '_blank' && /noopener/.test((await page.getAttribute('#confirmNote a', 'rel')) || ''));
  check('short: send is disabled and the note says what the send needs', await page.$eval('#confirmBtn', b => b.disabled) && /^This send needs about \d+(\.\d+)? XTZ\. Get test XTZ from the faucet\.$/.test((await text('#confirmNote')) || ''), await text('#confirmNote'));
  setBalance('5000000');

  // unreadable: the node answers with an error
  await page.route('**/chains/main/blocks/head/context/contracts/**/balance', r => r.fulfill({ status: 503, body: 'down' }));
  await open(); await openAndConnect();
  await page.waitForTimeout(3500);   // getBalanceMutez retries before giving up
  const un = (await text('#balVal')) || '';
  check('unreadable: the row says "unavailable" with a retry, and shows no number', /^unavailable/.test(un) && !/\d/.test(un.replace('check again', '')), un);
  check('unreadable: send is disabled, with a reason', await page.$eval('#confirmBtn', b => b.disabled) && /Couldn't read your balance/.test((await text('#confirmNote')) || ''), await text('#confirmNote'));
  await page.unroute('**/chains/main/blocks/head/context/contracts/**/balance');
  await page.route('**/chains/main/blocks/head/context/contracts/**/balance', r => r.fulfill({ contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify('5000000') }));
  await page.click('#balVal button');
  await page.waitForTimeout(1500);
  check('unreadable: "check again" re-reads and recovers', (await text('#balVal')) === '5 XTZ' && !(await page.$eval('#confirmBtn', b => b.disabled)), await text('#balVal'));

  console.log('\npage errors:', pageErrors.length ? [...new Set(pageErrors)] : 'none');
  console.log(results.every(Boolean) && !pageErrors.length ? `\nall ${results.length} checks passed` : `\n${results.filter(x => !x).length} FAILED of ${results.length}`);
} catch (e) { console.log('SCRIPT ERROR:', e.message.slice(0, 300)); results.push(false); }
await browser.close(); server.close();
process.exit(results.every(Boolean) && !pageErrors.length ? 0 : 1);
