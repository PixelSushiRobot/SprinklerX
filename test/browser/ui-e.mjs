import { check, text, visible, fresh, paste, page, GOOD, TZ, setOpMock } from './ui-check.mjs';
import { open, openAndConnect } from './ui-b.mjs';

/* record every string the garden card draws, so the card can be checked without reading pixels */
const recordCard = () => page.evaluate(() => {
  window.__card = [];
  const real = CanvasRenderingContext2D.prototype.fillText;
  CanvasRenderingContext2D.prototype.fillText = function (t, ...r) { if (this.canvas && this.canvas.id === 'gardenCanvas') window.__card.push(String(t)); return real.call(this, t, ...r); };
});

export async function card() {
  await open('1.5');
  await recordCard();
  await openAndConnect();
  setOpMock({ pot: '1.5' });
  await page.click('#confirmBtn');
  await page.waitForSelector('#successPane', { state: 'visible', timeout: 10000 });
  await page.waitForTimeout(1500);   // the card redraws once avatars load
  const strings = await page.evaluate(() => window.__card);
  check('the card says the exact pot that was sent (1.5), not the field value', strings.includes('WATERED WITH 1.5 XTZ') && !/PREVIEWNET|SHADOWNET/.test(strings), strings.filter(s => /WATERED/.test(s)).join(' | '));
  check('the card shows the 0x recipient by its short form', strings.includes('0xd8dA…6045'), strings.filter(s => /^0x/.test(s)).join(' | '));
  check('the card shows the transaction hash', strings.some(s => /^TX ooZbr31yfEfX/.test(s)), strings.filter(s => /^TX/.test(s)).join(' | '));
  check('the card footer still says MADE WITH SPRINKLER X', strings.includes('MADE WITH SPRINKLER X'));
  const shareHref = await page.getAttribute('#shareX', 'href');
  const decoded = decodeURIComponent(shareHref);
  check('the X share post carries a ?op= link for the sprinkle hash', decoded.includes('?op=') && decoded.includes('ooZbr31yfEfX'), decoded.slice(0, 220));
  check('the success screen still offers copy list link and save as list', await visible('#copyListAfter') && await visible('#saveAfterBtn'));
}

export async function l1UnchangedAfter() {
  // after a Tezos X send, an all-tz garden must go back to the old route with no leftovers
  await fresh();
  await paste(TZ);
  await page.click('#sprinkleBtn'); await page.waitForTimeout(500);
  check('an all-tz garden still says "Paying on: Tezos Mainnet" afterwards', (await text('#payingVal')) === 'Tezos Mainnet', await text('#payingVal'));
  check('...with no Tezos X lines', !(await visible('#xNote')) && !(await visible('#balRow')));
}
