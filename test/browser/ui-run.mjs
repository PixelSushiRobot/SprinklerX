import { server, browser, results, pageErrors } from './ui-check.mjs';
import { pasting, oldRoute } from './ui-a.mjs';
import { dialogAndSend, links } from './ui-b.mjs';
import { refusals } from './ui-c.mjs';

try {
  await pasting();
  await oldRoute();
  await dialogAndSend();
  await refusals();
  await links();
  console.log('\npage errors:', pageErrors.length ? [...new Set(pageErrors)] : 'none');
  console.log(results.every(Boolean) && !pageErrors.length ? `\nall ${results.length} checks passed` : `\n${results.filter(x => !x).length} FAILED of ${results.length}`);
} catch (e) { console.log('SCRIPT ERROR:', e.message.slice(0, 300)); results.push(false); }
await browser.close(); server.close();
process.exit(results.every(Boolean) && !pageErrors.length ? 0 : 1);
