import { server, browser, results, pageErrors, check, text, visible, fresh, paste, page, TZ, setOpMock } from './ui-check.mjs';

try {
  const TZ2 = 'tz1VSUr8wwNhLAzempoch5d6hLRiTh8Cjcjb';
  await fresh();
  await paste(TZ); await paste(TZ2);
  await page.fill('#amount', '10'); await page.dispatchEvent('#amount', 'input');
  await page.click('#sprinkleBtn'); await page.waitForTimeout(600);
  check('L1: the dialog says "Paying on: Tezos Mainnet"', (await text('#payingVal')) === 'Tezos Mainnet', await text('#payingVal'));
  check('L1: no Tezos X lines are shown', !(await visible('#xNote')) && !(await visible('#balRow')));
  await page.click('#connectBtn'); await page.waitForTimeout(800);
  const net = await page.evaluate(() => window.__stub.clients.at(-1).network);
  check('L1: the wallet is asked for mainnet, exactly as before', net.type === 'mainnet', JSON.stringify(net));
  check('L1: send is enabled once connected', !(await page.$eval('#confirmBtn', b => b.disabled)));
  setOpMock({ kind: 'l1', pot: '10', addrs: [{ kind: 'tz', addr: TZ }, { kind: 'tz', addr: TZ2 }] });
  await page.click('#confirmBtn');
  await page.waitForSelector('#successPane', { state: 'visible', timeout: 10000 });
  const sent = await page.evaluate(() => window.__stub.sent);
  const ops = sent[0].operationDetails;
  check('L1: ONE request with one plain transfer per recipient (the old batch)', sent.length === 1 && ops.length === 2 && ops.every(o => o.kind === 'transaction' && !o.parameters), JSON.stringify(ops.map(o => [o.destination.slice(0, 6), o.amount])));
  check('L1: the amounts add up to the pot', ops.reduce((s, o) => s + BigInt(o.amount), 0n) === 10_000_000n);
  check('L1: no contract call, and no balance read on Tezos X', ops.every(o => o.destination.startsWith('tz1')));
  check('L1: the success link goes to the mainnet explorer', /^https:\/\/tzkt\.io\//.test(await page.getAttribute('#txLink', 'href')), await page.getAttribute('#txLink', 'href'));
  check('L1: the card is drawn (canvas has content)', await page.evaluate(() => { const c = document.getElementById('gardenCanvas'); const d = c.getContext('2d').getImageData(0, 0, 40, 40).data; return d.some(v => v !== 0); }));

  // the table is the plan (js/plan.js): each row is the exact amount the wallet is asked for (14 Dec 2026)
  const TZ3 = 'tz1hkhDoYWckAWhNyvjkvVojZ2w4fwvdeeyi';
  const openWith = async pot => {
    await page.fill('#amount', pot); await page.dispatchEvent('#amount', 'input');
    await page.click('#sprinkleBtn'); await page.waitForTimeout(600);
    if (await visible('#connectBtn')) { await page.click('#connectBtn'); await page.waitForTimeout(800); }
  };
  const closeDialog = async () => { await page.click('#ovClose'); await page.waitForTimeout(200); };
  const btnOff = () => page.$eval('#confirmBtn', b => b.disabled);
  await fresh();
  await paste(TZ); await paste(TZ2); await paste(TZ3);

  await openWith('0.000002');
  check('L1 plan: a pot too small to give everyone 1 mutez blocks sending and says why', (await btnOff()) && /too small/.test((await text('#confirmNote')) || ''), await text('#confirmNote'));
  await closeDialog();
  await openWith('1e2');
  check('L1 plan: a pot that is not a plain number is refused, not rounded', (await btnOff()) && /plain number/.test((await text('#confirmNote')) || '') && (await text('#rcptAmt')) === '—', await text('#confirmNote'));
  await closeDialog();

  await openWith('1');
  const shown = await page.$$eval('#confirmTable tr td:last-child', tds => tds.map(t => t.textContent.trim()));
  check('L1 plan: the table shows exact amounts, up to 6 decimals', shown.length === 3 && shown.every(a => /^\d+(\.\d{1,6})? XTZ$/.test(a)), shown.join(' + '));
  check('L1 plan: the shown amounts add up to the pot exactly', shown.reduce((s, a) => s + BigInt(Math.round(parseFloat(a) * 1e6)), 0n) === 1_000_000n, shown.join(' + '));
  check('L1 plan: pot and button read "1 XTZ"', (await text('#rcptAmt')) === '1 XTZ' && (await text('#confirmBtn')) === 'sprinkle 1 XTZ', await text('#confirmBtn'));

  // the garden changes under the open dialog (the pot field, without an input event): nothing is sent
  const before = (await page.evaluate(() => window.__stub.sent)).length;
  await page.evaluate(() => { document.getElementById('amount').value = '2'; });
  await page.click('#confirmBtn', { force: true }); await page.waitForTimeout(600);
  check('L1 plan: a garden changed under the dialog sends nothing', (await page.evaluate(() => window.__stub.sent)).length === before);
  check('L1 plan: ...and says so', /garden changed/.test((await text('#sprinkleErr')) || ''), await text('#sprinkleErr'));
  await closeDialog();

  await openWith('1');
  const shownAgain = await page.$$eval('#confirmTable tr td:last-child', tds => tds.map(t => t.textContent.trim()));
  setOpMock({ kind: 'l1', pot: '1', addrs: [{ kind: 'tz', addr: TZ }, { kind: 'tz', addr: TZ2 }, { kind: 'tz', addr: TZ3 }] });
  await page.click('#confirmBtn');
  await page.waitForSelector('#successPane', { state: 'visible', timeout: 10000 });
  const ops3 = (await page.evaluate(() => window.__stub.sent)).at(-1).operationDetails;
  check('L1 plan: the wallet is asked for exactly the amounts the table showed', ops3.length === 3 && ops3.every((o, i) => BigInt(o.amount) === BigInt(Math.round(parseFloat(shownAgain[i]) * 1e6))), JSON.stringify([ops3.map(o => o.amount), shownAgain]));
  check('L1 plan: the success line names the exact pot', /^1 XTZ, sprinkled across/.test((await text('#successLead')) || ''), await text('#successLead'));

  console.log('\npage errors:', pageErrors.length ? [...new Set(pageErrors)] : 'none');
  console.log(results.every(Boolean) && !pageErrors.length ? `\nall ${results.length} checks passed` : `\n${results.filter(x => !x).length} FAILED of ${results.length}`);
} catch (e) { console.log('SCRIPT ERROR:', e.message.slice(0, 300)); results.push(false); }
await browser.close(); server.close();
process.exit(results.every(Boolean) && !pageErrors.length ? 0 : 1);
