/* The 0x pre-check in the confirm dialog (js/evmcheck.js + recipientCheckView in js/tezosx.js).
   The EVM node is stubbed in ui-check.mjs; setEvm() picks what it answers. */
import { server, browser, results, pageErrors, check, text, fresh, paste, page, TZ, GOOD, setEvm, evmAskedList } from './ui-check.mjs';
import { openAndConnect } from './ui-b.mjs';

const REFUSER = '0x2306c83638bECFf7F567d5b330602D0dDb5780af';
const btnOff = () => page.evaluate(() => document.getElementById('confirmBtn').disabled);
const setPot = async () => { await page.fill('#amount', '1'); await page.dispatchEvent('#amount', 'input'); };   // the stub wallet holds 5 XTZ; the default pot is 90
const sent = () => page.evaluate(() => (window.__stub && window.__stub.sent.length) || 0);

try {
  // 1. a refusing 0x: named in the note and on its row, and the send stays off
  setEvm({ refusing: [REFUSER] });
  await fresh();
  await paste(TZ); await paste(GOOD); await paste(REFUSER);
  await setPot();
  await openAndConnect();
  await page.waitForTimeout(800);
  const note = await text('#confirmNote');
  check('a refusing 0x is named before signing', /can't receive tez/.test(note) && note.includes('0x2306') && note.includes('80af'), note);
  check('...and the send button is off', await btnOff());
  check('...and its row is marked', (await page.evaluate(() => document.querySelectorAll('#confirmTable .rcpt-refuses').length)) === 1);
  check('...and only that row', await page.evaluate(a => !!document.querySelector(`#confirmTable tr[data-evm="${a}"] .rcpt-refuses`), REFUSER.toLowerCase()));
  check('only the 0x recipients were asked, not the tz one', evmAskedList().length === 2 && !evmAskedList().some(a => a.startsWith('tz')), JSON.stringify(evmAskedList()));
  await page.evaluate(() => { const b = document.getElementById('confirmBtn'); b.disabled = false; b.click(); });
  await page.waitForTimeout(300);
  check('forcing a click still sends nothing', (await sent()) === 0);

  // 2. the node is down: only a warning, the send is allowed
  setEvm({ mode: 'down' });
  await fresh();
  await paste(TZ); await paste(GOOD);
  await setPot();
  await openAndConnect();
  await page.waitForTimeout(800);
  check('a node that is down does not block the send', !(await btnOff()), await text('#confirmNote'));
  check('...but says it could not check', /Couldn't check whether 1 0x recipient/.test(await text('#confirmWarn') || ''), await text('#confirmWarn'));

  // 3. the node never answers: off while checking, then allowed after the timeout
  setEvm({ mode: 'hang' });
  await fresh();
  await paste(TZ); await paste(GOOD);
  await setPot();
  await openAndConnect();
  check('while checking, the send is off', await btnOff());
  check('...and the note says it is checking', /Checking that each 0x recipient/.test(await text('#confirmNote')), await text('#confirmNote'));
  await page.waitForTimeout(7000);
  check('after the timeout the send is allowed', !(await btnOff()), await text('#confirmNote'));

  // 4. all fine: no extra lines, and the send goes through
  setEvm();
  await fresh();
  await paste(TZ); await paste(GOOD);
  await setPot();
  await openAndConnect();
  await page.waitForTimeout(800);
  check('when every 0x can receive, the send is allowed', !(await btnOff()), await text('#confirmNote'));
  check('...with no pre-check warning', !/receive tez/.test(await text('#confirmWarn') || ''));
  await page.click('#confirmBtn');
  await page.waitForTimeout(1500);
  check('...and the wallet is asked to sign once', (await sent()) === 1);

  console.log(results.every(Boolean) && !pageErrors.length ? `\nall ${results.length} checks passed` : `\n${results.filter(x => !x).length} FAILED of ${results.length}`);
} catch (e) { console.log('SCRIPT ERROR:', e.message.slice(0, 300)); results.push(false); }
await browser.close(); server.close();
process.exit(results.every(Boolean) && !pageErrors.length ? 0 : 1);
