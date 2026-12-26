import { check, text, visible, fresh, paste, page, GOOD, TZ } from './ui-check.mjs';

export async function pasting() {
  await fresh();
  await paste(GOOD.toLowerCase());
  check('a lowercase 0x is added to the garden', (await text('#count')) === '1 / 80', await text('#count'));
  check('the tile shows the short 0x', (await text('#grid .tile .nm')) === '0xd8dA…6045', await text('#grid .tile .nm'));

  // a refused single address is explained in the dropdown (Enter has nothing to pick, as for any
  // input that matches nothing); the garden stays empty
  for (const [label, input, why] of [
    ['a 0x with a wrong checksum', GOOD.replace('d8dA', 'D8dA'), /checksum/],
    ['a 0x with no prefix', GOOD.slice(2), /0x prefix/],
    ['the zero address', '0x' + '0'.repeat(40), /zero address/],
  ]) {
    await fresh();
    await paste(input);
    const dd = (await text('#results')) || '';
    check(`${label} is NOT added`, (await text('#count')) === '0 / 80');
    check(`...and the dropdown says why`, why.test(dd) && !(await visible('#results .ritem[data-manual]')), dd);
  }

  await fresh();
  await page.fill('#search', GOOD.replace('d8dA', 'D8dA'));
  await page.waitForTimeout(400);
  check('typing a bad 0x shows why in the dropdown, with nothing to click', /checksum/.test((await text('#results')) || '') && !(await visible('#results .ritem[data-manual]')), await text('#results'));

  // a whole list goes through addMany (the multi-token paste path and ?to=)
  const addMany = t => page.evaluate(async s => (await import('/js/search.js')).addMany(s), t);
  await fresh();
  await addMany(`${GOOD}, ${TZ}, ${GOOD.replace('d8dA', 'D8dA')}`);
  const isErr = await page.evaluate(() => document.getElementById('addErr').classList.contains('is-error'));
  check('a pasted list adds the good ones and reports the refused 0x as an error', (await text('#count')) === '2 / 80' && /1 0x refused/.test((await text('#addErr')) || '') && isErr, await text('#addErr'));

  await fresh();
  await addMany(`${GOOD}, ${GOOD.toLowerCase()}, 0x${GOOD.slice(2).toUpperCase()}`);
  check('the same 0x in three cases is one creator and two duplicates', (await text('#count')) === '1 / 80' && /2 already in/.test((await text('#addErr')) || ''), await text('#addErr'));
}

export async function oldRoute() {
  await fresh();
  await paste(TZ);
  await page.click('#sprinkleBtn');
  await page.waitForTimeout(500);
  check('an all-tz tile says Tezos', (await text('#grid .tile .kind')) === 'Tezos', await text('#grid .tile .kind'));
  check('an all-tz garden says "Paying on: Tezos Mainnet"', (await text('#payingVal')) === 'Tezos Mainnet', await text('#payingVal'));
  check('...and the footer stays on Tezos Mainnet', (await text('#netLabel')) === 'live on Tezos Mainnet', await text('#netLabel'));
  check('...and shows no Tezos X lines', !(await visible('#xNote')) && !(await visible('#balRow')));
  check('...and the old network toggle row is still hidden by default', !(await visible('#netRow')));
  await page.click('#ovClose');
}
