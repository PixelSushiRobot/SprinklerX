/* A TTCrowd campaign or KT1 that cannot go through Tezos X is stopped under the garden:
   sprinkle it stays off, the reason is on the page, and the confirm dialog does not open. */
import { server, browser, results, pageErrors, check, text, visible, fresh, paste, page, TZ, GOOD } from './ui-check.mjs';

const CAMP_ADDR = 'tz1VSUr8wwNhLAzempoch5d6hLRiTh8Cjcjb';
const KT1 = 'KT18oDJJKXMKhfE1bSuAPGp92pYcwVDiqsPw';
const cors = { 'access-control-allow-origin': '*' };

const XTZ_0X = '0x2fabcc0c96a0a12dd64e1a16d2dbafbed8866c46';
await page.route('https://crowd.thetezos.com/api/public/campaigns', r => r.fulfill({
  status: 200, contentType: 'application/json', headers: cors,
  body: JSON.stringify([
    { slug: 'the-wall-today', title: 'THE WALL Today', status: 'active', tezos_l1_recipient: CAMP_ADDR, not_taking: false, percent: 12 },
    { slug: 'ttc', title: 'TTCrowd Campaign', status: 'active', tezos_l1_recipient: CAMP_ADDR, not_taking: false, percent: 40 },
  ]),
}));
await page.route('https://crowd.thetezos.com/api/public/c/*/summary', r => {
  const slug = r.request().url().split('/c/')[1].split('/')[0];
  const etherlink = slug === 'ttc';
  return r.fulfill({
    status: 200, contentType: 'application/json', headers: cors,
    body: JSON.stringify({
      recipient_address: CAMP_ADDR,
      recipient_wallets: [{ address: CAMP_ADDR, chain: 'tezos_l1' }].concat(etherlink ? [{ address: XTZ_0X, chain: 'etherlink_l2' }] : []),
      donation_targets: [
        { chain: 'tezos_l1', asset: 'XTZ', standard: 'native', recipient: CAMP_ADDR },
        ...(etherlink ? [{ chain: 'etherlink_l2', asset: 'XTZ', standard: 'native', recipient: XTZ_0X }] : []),
      ],
    }),
  });
});

const garden = async () => ({
  foot: await text('#splitfoot'),
  disabled: await page.$eval('#sprinkleBtn', b => b.disabled),
  overlay: await visible('#overlay'),
});

try {
  await fresh('?to=the-wall-today,' + TZ);
  await page.waitForTimeout(800);
  let g = await garden();
  check('an all-Tezos campaign garden can still open sprinkle', !g.disabled && !/Tezos L1/.test(g.foot || ''), JSON.stringify(g));
  await page.click('#sprinkleBtn'); await page.waitForTimeout(600);
  check('...and the dialog pays on Tezos Mainnet', (await text('#payingVal')) === 'Tezos Mainnet' && (await page.locator('#confirmTable tr').count()) === 2, await text('#payingVal'));
  await page.click('#ovClose');

  await fresh('?to=the-wall-today,' + TZ + ',' + GOOD);
  await page.waitForTimeout(1200);
  g = await garden();
  check('campaign + 0x stops sprinkle under the garden', g.disabled && !g.overlay && /THE WALL Today only takes XTZ on Tezos L1/.test(g.foot || '') && /0x address/.test(g.foot || ''), JSON.stringify(g));
  await page.$eval('#sprinkleBtn', b => { b.disabled = false; b.click(); });
  await page.waitForTimeout(300);
  check('...and a forced click still does not open the dialog', !(await visible('#overlay')), await text('#splitfoot'));

  await page.locator('#grid .tile').nth(2).locator('.x').click();
  await page.waitForTimeout(400);
  g = await garden();
  check('removing the 0x lets the campaign garden sprinkle again', !g.disabled && !/Tezos L1/.test(g.foot || ''), JSON.stringify(g));
  await page.click('#sprinkleBtn'); await page.waitForTimeout(600);
  check('...and the dialog pays on Tezos Mainnet', (await text('#payingVal')) === 'Tezos Mainnet' && (await page.locator('#confirmTable tr').count()) === 2, await text('#payingVal'));

  await fresh('?to=ttc,' + TZ);
  await page.waitForTimeout(1000);
  check('a campaign with an Etherlink wallet stays Tezos in an all-Tezos garden', (await page.locator('#grid .tile').first().locator('.kind').textContent()) === 'Tezos', await page.locator('#grid .tile').first().innerText());

  await fresh('?to=ttc,' + TZ + ',' + GOOD);
  await page.waitForTimeout(1400);
  g = await garden();
  const campKind = await page.locator('#grid .tile').first().locator('.kind').textContent();
  check('adding a 0x switches that campaign to EVM and leaves sprinkle on', !g.disabled && campKind === 'EVM' && !/Tezos L1/.test(g.foot || ''), JSON.stringify({ ...g, campKind }));
  await page.click('#sprinkleBtn'); await page.waitForTimeout(800);
  const paid = await text('#confirmTable');
  check('...and the dialog pays the campaign on Tezos X at its Etherlink 0x', (await text('#payingVal')) === 'Tezos X Mainnet' && /0x2fab/i.test(paid || '') && /EVM/.test(paid || ''), (await text('#payingVal')) + ' ' + paid);
  await page.click('#ovClose');
  await page.locator('#grid .tile').nth(2).locator('.x').click();
  await page.waitForTimeout(500);
  check('removing the 0x switches the campaign back to Tezos', (await page.locator('#grid .tile').first().locator('.kind').textContent()) === 'Tezos', await page.locator('#grid .tile').first().innerText());

  await fresh();
  await paste(TZ); await paste(GOOD); await paste(KT1);
  await page.waitForTimeout(600);
  g = await garden();
  check('KT1 + 0x stops sprinkle under the garden', g.disabled && !g.overlay && /KT1/.test(g.foot || ''), JSON.stringify(g));

  console.log('\npage errors:', pageErrors.length ? [...new Set(pageErrors)] : 'none');
  console.log(results.every(Boolean) && !pageErrors.length ? `\nall ${results.length} checks passed` : `\n${results.filter(x => !x).length} FAILED of ${results.length}`);
} catch (e) { console.log('SCRIPT ERROR:', e.message.slice(0, 300)); results.push(false); }
await browser.close(); server.close();
process.exit(results.every(Boolean) && !pageErrors.length ? 0 : 1);
