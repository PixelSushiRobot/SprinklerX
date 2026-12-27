/* Confirm-dialog warnings: one line for unnamed and unchecksummed creators, one line per warning. */
import { server, browser, results, pageErrors, check, text, visible, fresh, paste, page, GOOD, TZ } from './ui-check.mjs';

const TZ2 = 'tz1VSUr8wwNhLAzempoch5d6hLRiTh8Cjcjb';
const LOW = GOOD.toLowerCase();
const LOW2 = '0x' + 'ab'.repeat(20);
const short = a => a.slice(0, 6) + '…' + a.slice(-4);

async function openWith(addrs, pot) {
  await fresh();
  for (const a of addrs) await paste(a);
  await page.fill('#amount', pot); await page.dispatchEvent('#amount', 'input');
  await page.click('#sprinkleBtn'); await page.waitForTimeout(800);
}
/* Each warning's text, and whether every warning after the first starts on a new rendered line. */
const warnLines = () => page.$eval('#confirmWarn', el => {
  const node = el.firstChild;
  if (!node) return { lines: [], separate: true };
  const lines = node.textContent.split('\n');
  let at = 0, prevBottom = -Infinity, separate = true;
  for (const line of lines) {
    const r = document.createRange();
    r.setStart(node, at); r.setEnd(node, at + line.length);
    const box = r.getBoundingClientRect();
    if (box.top < prevBottom - 1) separate = false;
    prevBottom = box.bottom;
    at += line.length + 1;
  }
  return { lines, separate };
});

try {
  await openWith([TZ, TZ2, LOW, LOW2], '0.2');
  let w = await warnLines();
  check('mixed: one merged warning for unnamed and unchecksummed creators', w.lines[0] === "[!] No name was found for 4 creators. Check their addresses. 2 of them are EVM addresses where a typo can't be detected.", JSON.stringify(w.lines));
  check('mixed: the smallest-share warning is on its own line', w.lines.length === 2 && /^\[!\] Smallest share/.test(w.lines[1]) && w.separate, JSON.stringify(w));
  check('mixed: the destination note is plural for two tz creators', (await text('#xNote')) === 'Tezos creators will receive this XTZ in their accounts on Tezos X Mainnet.', await text('#xNote'));

  await openWith([LOW, LOW2], '10');
  w = await warnLines();
  check('all-0x: one warning when every creator is unnamed and unchecksummed', w.lines.length === 1 && w.lines[0] === "[!] No name was found for 2 creators, and typos in their EVM addresses can't be detected. Check each address.", JSON.stringify(w.lines));
  check('all-0x: no destination note', !(await visible('#xNote')));

  await openWith([TZ, TZ2], '0.1');
  w = await warnLines();
  check('L1: the unnamed warning uses the same wording', w.lines[0] === '[!] No name was found for 2 creators. Check their addresses.', JSON.stringify(w.lines));
  check('L1: the smallest-share warning is on its own line', w.lines.length === 2 && /^\[!\] Smallest share/.test(w.lines[1]) && w.separate, JSON.stringify(w));

  await openWith([TZ], '10');
  w = await warnLines();
  check('L1: a single unnamed creator is named by its short address', w.lines.length === 1 && w.lines[0] === `[!] Check ${short(TZ)}: no name was found.`, JSON.stringify(w.lines));

  console.log('\npage errors:', pageErrors.length ? [...new Set(pageErrors)] : 'none');
  console.log(results.every(Boolean) && !pageErrors.length ? `\nall ${results.length} checks passed` : `\n${results.filter(x => !x).length} FAILED of ${results.length}`);
} catch (e) { console.log('SCRIPT ERROR:', e.message.slice(0, 300)); results.push(false); }
await browser.close(); server.close();
process.exit(results.every(Boolean) && !pageErrors.length ? 0 : 1);
