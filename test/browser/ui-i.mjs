import { server, browser, results, pageErrors, check, text, visible, page } from './ui-check.mjs';
import { open, openAndConnect } from './ui-b.mjs';

try {
  // the wallet signs and returns something that is not an operation hash
  for (const weird of ['../../account/tz1evil', 'javascript:alert(1)']) {
    await open();
    await page.evaluate(w => { window.__stubHash = w; }, weird);
    await openAndConnect();
    await page.click('#confirmBtn');
    await page.waitForTimeout(1200);
    const msg = (await text('#sprinkleErr')) || '';
    check(`a non-hash result (${weird}) says it may have been sent and not to send again`, /may have been sent/.test(msg) && /Do not send it again/.test(msg), msg);
    check('...and offers no second send', await page.$eval('#confirmBtn', b => b.disabled));
    check('...and does not show success', !(await visible('#successPane')));
    const links = await page.$$eval('#overlay a[href]', as => as.map(a => a.href));
    check('...and puts the odd value in no link on the page', !links.some(l => l.includes('evil') || l.startsWith('javascript:')), JSON.stringify(links));
  }
  console.log('\npage errors:', pageErrors.length ? [...new Set(pageErrors)] : 'none');
  console.log(results.every(Boolean) && !pageErrors.length ? `\nall ${results.length} checks passed` : `\n${results.filter(x => !x).length} FAILED of ${results.length}`);
} catch (e) { console.log('SCRIPT ERROR:', e.message.slice(0, 300)); results.push(false); }
await browser.close(); server.close();
process.exit(results.every(Boolean) && !pageErrors.length ? 0 : 1);
