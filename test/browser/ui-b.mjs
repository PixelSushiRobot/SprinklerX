import { check, text, visible, fresh, paste, page, GOOD, TZ } from './ui-check.mjs';

export const open = async (pot = '1') => {
  await fresh();
  await paste(TZ); await paste(GOOD);
  await page.fill('#amount', pot); await page.dispatchEvent('#amount', 'input');
};
export const openAndConnect = async () => { await page.click('#sprinkleBtn'); await page.waitForTimeout(500); await page.click('#connectBtn'); await page.waitForTimeout(1000); };

export async function dialogAndSend() {
  await open();
  const kinds = await page.$$eval('#grid .tile .kind', els => els.map(e => e.textContent.trim()));
  check('mixed tiles say Tezos or EVM even after a name resolves', kinds.includes('Tezos') && kinds.includes('EVM'), kinds.join(', '));
  await page.click('#sprinkleBtn');
  await page.waitForTimeout(800);
  check('a garden with a 0x says "Paying on: Tezos X Mainnet"', (await text('#payingVal')) === 'Tezos X Mainnet', await text('#payingVal'));
  check('the footer follows the garden onto Tezos X Mainnet', (await text('#netLabel')) === 'live on Tezos X Mainnet', await text('#netLabel'));
  check('the table has both creators and an EVM tag', (await page.locator('#confirmTable tr').count()) === 2 && (await page.locator('#confirmTable .rcpt-addr').allTextContents()).includes('EVM'));
  const amounts = await page.$$eval('#confirmTable tr td:last-child', tds => tds.map(t => t.textContent.trim()));
  check('the amounts are exact tez', amounts.length === 2 && amounts.every(a => /^\d+(\.\d+)? XTZ$/.test(a)), amounts.join(' + '));
  check('the destination note is shown', (await text('#xNote')) === 'The Tezos creator will receive this XTZ in their account on Tezos X Mainnet.', await text('#xNote'));
  check('send is disabled until a wallet is connected', await page.$eval('#confirmBtn', b => b.disabled));
  // wording rule (owner, 11 Dec 2026): brands only in a list of wallets to pick from, never in the dialog's own text
  const outsidePicker = await page.$eval('#overlay', o => { const c = o.cloneNode(true); c.querySelectorAll('.wpick').forEach(p => p.remove()); return c.textContent; });
  check('the dialog names wallet brands only in the wallet list', !/metamask|temple|kukai|umami/i.test(outsidePicker), outsidePicker.match(/metamask|temple|kukai|umami/i));

  await page.click('#connectBtn');
  await page.waitForTimeout(800);
  const client = await page.evaluate(() => window.__stub.clients.at(-1).network);
  check('the wallet is asked for Etherlink Michelson', client.type === 'custom' && client.name === 'etherlink-mainnet' && /michelson\.etherlink\.mainnet/.test(client.rpcUrl), JSON.stringify(client));
  check('the balance is shown and send is enabled when it is enough', (await text('#balVal')) === '5 XTZ' && !(await page.$eval('#confirmBtn', b => b.disabled)), await text('#balVal'));

  await page.click('#confirmBtn');
  await page.waitForSelector('#successPane', { state: 'visible', timeout: 10000 });
  const sent = await page.evaluate(() => window.__stub.sent);
  check('exactly one operation reached the wallet', sent.length === 1 && sent[0].operationDetails.length === 1);
  const op = sent[0].operationDetails[0];
  check('it is one transaction to SprinklerTz carrying the whole pot', op.kind === 'transaction' && op.destination === 'KT1AEod8NZNXunVHFniau1V6kWXZsgeDMdST' && op.amount === '1000000' && op.parameters.entrypoint === 'split');
  check('the parameter pays the tz as Left and the 0x as Right', op.parameters.value.map(v => v.args[0].prim).join() === 'Left,Right');
  const total = op.parameters.value.reduce((s, v) => s + BigInt(v.args[1].int), 0n);
  check('the shares in the signed operation sum to the pot', total === 1000000n, String(total));
  check('the success screen does not name a test network', !/Previewnet|Shadownet|test/i.test((await text('#successLead')) || ''), await text('#successLead'));
  check('the transaction link goes to the Etherlink explorer', /etherlink\.tzkt\.io/.test(await page.getAttribute('#txLink', 'href')), await page.getAttribute('#txLink', 'href'));
  check('a Tezos wallet send still says view on tzkt', (await text('#txLink')) === 'view on tzkt ↗', await text('#txLink'));
}

export async function links() {
  await fresh();
  await paste(TZ); await paste(GOOD);
  const link = await page.evaluate(async () => (await import('/js/grid.js')).shareURL());
  check('before a sprinkle the share link still uses ?to= with the 0x', link.includes('?to=') && link.includes(encodeURIComponent(GOOD)), link);
  await fresh('?op=ooZbr31yfEfXrejpDUMbsy9qQGXqX82G7Hrhu2FQSGYx1x9Y7Yy');
  await page.waitForTimeout(1200);
  check('?op= loads both recipients from the mocked operation', (await text('#count')) === '2 / 80', await text('#count'));
  check('?op= selects equal split and leaves the pot blank', (await page.$eval('#amount', el => el.value)) === '' && (await page.evaluate(async () => (await import('/js/state.js')).method)) === 'equal', await text('#amount'));
  await fresh('?to=' + encodeURIComponent(TZ + ',' + GOOD));
  await page.waitForTimeout(800);
  check('?to= with a 0x loads it back into the garden', (await text('#count')) === '2 / 80', await text('#count'));
  await fresh('?to=' + encodeURIComponent(TZ + ',' + GOOD.replace('d8dA', 'D8dA')));
  await page.waitForTimeout(800);
  check('?to= with a wrong-checksum 0x drops it and says so', (await text('#count')) === '1 / 80' && /0x refused/.test((await text('#addErr')) || ''), await text('#addErr'));
}
