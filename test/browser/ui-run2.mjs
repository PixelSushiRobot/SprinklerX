import { server, browser, results, pageErrors } from './ui-check.mjs';
import { draftAndLists } from './ui-d.mjs';
import { card, l1UnchangedAfter } from './ui-e.mjs';

try {
  await draftAndLists();
  await card();
  await l1UnchangedAfter();
  console.log('\npage errors:', pageErrors.length ? [...new Set(pageErrors)] : 'none');
  console.log(results.every(Boolean) && !pageErrors.length ? `\nall ${results.length} checks passed` : `\n${results.filter(x => !x).length} FAILED of ${results.length}`);
} catch (e) { console.log('SCRIPT ERROR:', e.message.slice(0, 400)); results.push(false); }
await browser.close(); server.close();
process.exit(results.every(Boolean) && !pageErrors.length ? 0 : 1);
