import { server, browser, results, pageErrors, check, text, visible, page } from './ui-check.mjs';
import { open, openAndConnect } from './ui-b.mjs';

/* the two errors you pasted, as the wallets threw them (shapes only; the app reads message/errorType) */
const TEMPLE = { name: 'IntercomError', message: 'Failed to send operations', errors: [{ errors: [{ kind: 'temporary', id: 'proto.025-PsUshuai.tezosx_internal.transfer.gateway_error', error_message: 'Gateway problem: Cross-runtime call failed with status 400 Bad Request: ' }], errorDetails: 'Error occurred during estimation' }] };
const KUKAI = { errorType: 'PARAMETERS_INVALID_ERROR', name: 'ParametersInvalidBeaconError', message: '[PARAMETERS_INVALID_ERROR]:Some of the parameters you provided are invalid' };

try {
  for (const [name, err] of [['Temple refusing a recipient', TEMPLE], ['Kukai refusing a recipient', KUKAI]]) {
    await open();
    await page.evaluate(e => { window.__stubError = e; }, err);
    await openAndConnect();
    await page.click('#confirmBtn');
    await page.waitForTimeout(900);
    const msg = (await text('#sprinkleErr')) || '';
    console.log(`\n${name}\n  the dialog says: "${msg}"`);
    check(`${name}: nothing was reported as sent or paid`, !(await visible('#successPane')));
    check(`${name}: send is available again (nothing was sent)`, !(await page.$eval('#confirmBtn', b => b.disabled)));
    check(`${name}: the message does not tell the user to fix their account or fund it`, !/account is on|has test XTZ|get test|faucet|fund/i.test(msg), msg);
  }
} catch (e) { console.log('SCRIPT ERROR:', e.message.slice(0, 300)); results.push(false); }
console.log(results.every(Boolean) ? '\nall passed' : `\n${results.filter(x => !x).length} FAILED of ${results.length}`);
await browser.close(); server.close();
process.exit(0);
