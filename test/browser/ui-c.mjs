import { check, text, visible, fresh, paste, page, GOOD, setBalance, setOp, pickTezosX } from './ui-check.mjs';
import { open, openAndConnect } from './ui-b.mjs';

export async function refusals() {
  setBalance('1000');
  await open();
  await page.keyboard.press('t');
  await page.click('#sprinkleBtn'); await page.waitForTimeout(500);
  await pickTezosX('previewnet');
  await page.click('#connectBtn'); await page.waitForTimeout(1000);
  check('short balance: send is disabled', await page.$eval('#confirmBtn', b => b.disabled));
  check('...the row shows just the balance, and the note under the button says what it needs, with a faucet link', (await text('#balVal')) === '0.001 XTZ' && /^This send needs about \d/.test((await text('#confirmNote')) || '') && /faucet\.previewnet/.test((await page.getAttribute('#confirmNote a', 'href')) || ''), (await text('#balVal')) + ' / ' + (await text('#confirmNote')));
  check('...and nothing was sent', (await page.evaluate(() => window.__stub.sent.length)) === 0);
  setBalance('5000000');

  await open();
  await page.evaluate(() => { window.__stubReject = true; });
  await openAndConnect();
  await page.click('#confirmBtn'); await page.waitForTimeout(800);
  check('a rejection says so, and the dialog stays on the confirm screen', /cancelled/.test((await text('#sprinkleErr')) || '') && await visible('#confirmPane') && !(await visible('#successPane')), await text('#sprinkleErr'));
  check('...and send is available again', !(await page.$eval('#confirmBtn', b => b.disabled)));

  await open();
  await page.evaluate(() => { window.__stubNet = { type: 'mainnet' }; });
  await openAndConnect();
  check('an account on mainnet is refused for Tezos X, with an explanation', /different network/.test((await text('#sprinkleErr')) || '') && (await visible('#connectBtn')), await text('#sprinkleErr'));
  check('...and nothing is sent', (await page.evaluate(() => window.__stub.sent.length)) === 0 && await page.$eval('#confirmBtn', b => b.disabled));

  setOp('failed');
  await open(); await openAndConnect();
  await page.click('#confirmBtn');
  await page.waitForFunction(() => /failed on Tezos X/.test(document.getElementById('sprinkleErr').textContent), null, { timeout: 15000 });
  check('a failed transaction is reported as failed, not as success', !(await visible('#successPane')) && /no one was paid/.test((await text('#sprinkleErr')) || ''), await text('#sprinkleErr'));
  check('...and there is no second send button to press', await page.$eval('#confirmBtn', b => b.disabled));
  setOp('applied');

  await fresh();
  await paste('KT18oDJJKXMKhfE1bSuAPGp92pYcwVDiqsPw'); await paste(GOOD);
  await page.click('#sprinkleBtn'); await page.waitForTimeout(500);
  check('a KT1 mixed with a 0x is refused in the dialog, naming the problem', /KT1/.test((await text('#confirmNote')) || '') && await page.$eval('#confirmBtn', b => b.disabled), await text('#confirmNote'));
}
