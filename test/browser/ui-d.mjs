import { check, text, visible, fresh, paste, page, GOOD, TZ } from './ui-check.mjs';

const creatorsNow = () => page.evaluate(async () => (await import('/js/state.js')).creators.map(c => ({ kind: c.kind, addr: c.addr, id: c.id, checksummed: c.checksummed, err: c._err })));
const reload = async () => { await page.reload(); await page.waitForSelector('#methodbar .opt'); await page.waitForTimeout(1200); };

export async function draftAndLists() {
  // ── the draft survives a reload with the 0x intact
  await fresh();
  await paste(TZ); await paste(GOOD);
  await page.fill('#amount', '7'); await page.dispatchEvent('#amount', 'input');
  await page.waitForTimeout(800);   // autosave is debounced by 400 ms
  const draft = await page.evaluate(() => JSON.parse(localStorage.getItem('sprinklerx-draft')));
  check('the draft stores the 0x as its EIP-55 token', draft && draft.recipients.some(r => r.input === GOOD), JSON.stringify(draft && draft.recipients.map(r => r.input)));
  await reload();
  const after = await creatorsNow();
  check('after a reload the garden has both recipients, the 0x as kind evm', after.length === 2 && after.some(c => c.kind === 'evm' && c.addr === GOOD), JSON.stringify(after.map(c => c.kind)));
  check('...and the pot came back', (await page.inputValue('#amount')) === '7');

  // ── a tampered draft cannot smuggle in a bad 0x: only the token is trusted, and it is re-checked
  await page.evaluate(({ GOOD, TZ }) => localStorage.setItem('sprinklerx-draft', JSON.stringify({
    v: 1, pot: '3', method: 'equal', yolo: 'wild', list: null,
    recipients: [{ input: GOOD.replace('d8dA', 'D8dA'), address: GOOD, name: 'x' }, { input: TZ, address: TZ, name: 'y' }],
  })), { GOOD, TZ });
  await reload();
  const t = await creatorsNow();
  check('a draft holding a wrong-checksum 0x drops it on restore (the stored address field is ignored)', t.length === 1 && t[0].kind === 'tz', JSON.stringify(t.map(c => c.kind)));

  // a draft with a lowercase 0x loads, as an unchecksummed address
  await page.evaluate(({ GOOD }) => localStorage.setItem('sprinklerx-draft', JSON.stringify({ v: 1, pot: '3', method: 'equal', yolo: 'wild', list: null, recipients: [{ input: GOOD.toLowerCase() }] })), { GOOD });
  await reload();
  const lo = await creatorsNow();
  check('a lowercase 0x in a draft loads as unchecksummed (so the dialog warns)', lo.length === 1 && lo[0].addr === GOOD && lo[0].checksummed === false, JSON.stringify(lo));

  // ── a saved list carries the 0x
  await fresh();
  await paste(TZ); await paste(GOOD);
  await page.click('#saveListBtn');
  await page.fill('#listName', 'mixed garden');
  await page.click('#saveNameOk');
  await page.waitForTimeout(400);
  const lists = await page.evaluate(() => JSON.parse(localStorage.getItem('sprinklerx-lists')));
  check('the saved list stores the 0x token', lists && lists[0].recipients.some(r => r.input === GOOD), JSON.stringify(lists && lists[0].recipients.map(r => r.input)));
  await page.click('#clearBtn'); await page.click('#clearBtn');
  await page.waitForTimeout(300);
  check('clearing empties the garden', (await text('#count')) === '0 / 100');
  await page.focus('#search');
  await page.waitForTimeout(600);
  await page.click('#results .ritem[data-list]');
  await page.waitForTimeout(1200);
  const back = await creatorsNow();
  check('loading the saved list brings the 0x back as kind evm', back.length === 2 && back.some(c => c.kind === 'evm' && c.addr === GOOD), JSON.stringify(back.map(c => c.kind)));

  // a list edited in storage to hold a bad 0x loses it on load
  await page.evaluate(({ GOOD }) => {
    const l = JSON.parse(localStorage.getItem('sprinklerx-lists'));
    l[0].recipients = [{ input: GOOD.replace('d8dA', 'D8dA'), address: GOOD }];
    localStorage.setItem('sprinklerx-lists', JSON.stringify(l));
  }, { GOOD });
  await page.click('#clearBtn'); await page.click('#clearBtn');
  await page.focus('#search'); await page.waitForTimeout(600);
  await page.click('#results .ritem[data-list]');
  await page.waitForTimeout(1200);
  const bad = await creatorsNow();
  check('a saved list holding a wrong-checksum 0x loads nothing for it', bad.length === 0, JSON.stringify(bad));
  check('...and says why', /0x refused/.test((await text('#addErr')) || ''), await text('#addErr'));
}
