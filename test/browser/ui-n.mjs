/* EVM wallet route in the page: the header wallet button, the shared picker, connecting an EVM wallet
   (EIP-6963, stubbed below), the remembered choice, and an EVM wallet paying a garden through Tezos X.
   The Tezos X EVM node is stubbed here too (this suite's route wins over ui-check.mjs's). Not here: a
   receipt that never comes (the 2-minute wait is unit-tested in test/evmsend.test.mjs). */
import { server, browser, results, pageErrors, check, text, visible, fresh, paste, page, TZ, GOOD } from './ui-check.mjs';

const TZ2 = 'tz1VSUr8wwNhLAzempoch5d6hLRiTh8Cjcjb';
const FROM = '0xcDf628FFB461d6b3daa1E6fE9AA898f7C7a32cBA';
const GATEWAY = '0xff00000000000000000000000000000000000007';
const cors = { 'access-control-allow-origin': '*' };

/* a fake EVM wallet that announces itself the EIP-6963 way. `rainbow`: refuses an unknown chain in its own words, not 4902.
   `addFails`: refuses to add a chain. `authorized` survives a reload
   (sessionStorage), like a real wallet that remembers the site. */
await page.addInitScript(() => {
  const st = window.__evm = { chain: '0xa729', knows: true, sent: [], calls: [], reject: [], addr: '0xcDf628FFB461d6b3daa1E6fE9AA898f7C7a32cBA', hash: '0x' + 'ab'.repeat(32) };
  const authorized = v => { if (v === undefined) return sessionStorage.getItem('evm-auth') === '1'; sessionStorage.setItem('evm-auth', v ? '1' : '0'); };
  const provider = {
    async request({ method, params }) {
      st.calls.push(method);
      if (st.reject.includes(method)) throw Object.assign(new Error('User rejected the request.'), { code: 4001 });
      switch (method) {
        case 'eth_accounts': return authorized() ? [st.addr] : [];
        case 'eth_requestAccounts': authorized(true); return [st.addr];
        case 'eth_chainId': return st.chain;
        case 'wallet_switchEthereumChain':
          if (!st.knows) throw st.rainbow ? Object.assign(new Error('Chain Id not supported'), { code: -32603 }) : Object.assign(new Error('Unrecognized chain ID'), { code: 4902 });
          st.chain = params[0].chainId; return null;
        case 'wallet_addEthereumChain': if (st.addFails) throw Object.assign(new Error('Chain Id not supported'), { code: -32603 }); st.added = params[0]; st.knows = true; st.chain = params[0].chainId; return null;
        case 'eth_sendTransaction': st.sent.push(params[0]); return st.hash;
        case 'wallet_revokePermissions': authorized(false); return null;
        default: throw new Error('unsupported ' + method);
      }
    },
    on() { }, removeListener() { },
  };
  const info = { uuid: 'test-wallet-1', name: 'Testwallet', icon: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=', rdns: 'io.test.wallet' };
  window.addEventListener('eip6963:requestProvider', () => window.dispatchEvent(new CustomEvent('eip6963:announceProvider', { detail: Object.freeze({ info, provider }) })));
});

/* the Tezos X EVM node */
const node = { balanceWei: 5n * 10n ** 18n, receipt: '0x1', asked: [] };
const TXHASH = '0x' + 'ab'.repeat(32);
await page.route('https://node.mainnet.etherlink.com/**', async r => {
  let body = {};
  try { body = JSON.parse(r.request().postData() || '{}'); } catch (e) { /* not JSON-RPC */ }
  node.asked.push(body.method);
  const sentTx = await page.evaluate(() => {
    const st = window.__evm;
    const t = st && st.sent && st.sent.at(-1);
    return t ? { hash: st.hash, from: t.from, to: t.to, value: t.value, input: t.data } : null;
  });
  const reply = body.method === 'eth_getBalance' ? { result: '0x' + node.balanceWei.toString(16) }
    : body.method === 'eth_estimateGas' ? { result: '0x2625a0' }
      : body.method === 'eth_gasPrice' ? { result: '0x3b9aca00' }
        : body.method === 'eth_getTransactionReceipt' ? {
          result: node.receipt && sentTx ? {
            status: node.receipt, gasUsed: '0x1', transactionHash: sentTx.hash,
            from: sentTx.from, to: sentTx.to,
          } : null,
        }
          : body.method === 'eth_getTransactionByHash' ? { result: sentTx }
            : { result: '0x0' };
  return r.fulfill({ contentType: 'application/json', headers: cors, body: JSON.stringify({ jsonrpc: '2.0', id: body.id || 1, ...reply }) });
});

const evm = () => page.evaluate(() => window.__evm);
const setEvm = o => page.evaluate(o => Object.assign(window.__evm, o), o);
const btnOff = () => page.$eval('#confirmBtn', b => b.disabled);
const setPot = async v => { await page.fill('#amount', v); await page.dispatchEvent('#amount', 'input'); };
const openMenu = async () => { await page.click('#hdrWallet'); await page.waitForTimeout(900); };   // wallet discovery waits 400 ms

try {
  // 1. the header: not connected, then the picker lists the Tezos option and the EVM wallet by its own name
  await fresh();
  await page.evaluate(() => sessionStorage.clear());
  await fresh();
  check('header: a "connect wallet" button next to the theme toggle', /connect wallet/i.test(await text('#hdrWallet')) && (await visible('#themeToggle')), await text('#hdrWallet'));
  const hb = await page.$eval('#hdrWallet', b => b.getBoundingClientRect().height), tb = await page.$eval('#themeToggle', b => b.getBoundingClientRect().height);
  check('header: the wallet button is as tall as the theme toggle (its outer box)', Math.abs(hb - tb) < 0.5, hb + ' vs ' + tb);
  await openMenu();
  check('header menu: a Tezos wallet option', await visible('#hdrTezos'));
  check('header menu: the EVM wallet is listed by its own name', (await text('#hdrEvm0')).includes('Testwallet'), await text('#hdrEvm0'));
  await page.waitForTimeout(300);   // a broken icon is removed on load error, so let it load first
  check('header menu: with its icon', (await page.$$('#hdrEvm0 img.wpick-icon')).length === 1);
  check('header menu: section headings are generic', (await page.$$eval('#walletMenu .wpick-h', hs => hs.map(h => h.textContent))).join('|') === 'Tezos wallet|EVM wallet');
  check('header menu: the Tezos option reads "Connect Tezos Wallet" with no note', (await text('#hdrTezos')) === 'Connect Tezos Wallet', await text('#hdrTezos'));
  // narrow screen: the open menu stays inside the viewport (owner, 15 Dec 2026)
  await page.setViewportSize({ width: 360, height: 800 });
  await page.waitForTimeout(200);
  const mr = await page.$eval('#walletMenu', m => { const r = m.getBoundingClientRect(); return [r.left, r.right, innerWidth]; });
  check('header menu at 360px: inside the screen on both sides', mr[0] >= 0 && mr[1] <= mr[2], mr.join(' / '));
  await page.setViewportSize({ width: 1200, height: 1000 });
  await page.waitForTimeout(200);

  // 2. connecting an EVM wallet that has never seen Tezos X: added, switched, and shown by name
  await setEvm({ knows: false, chain: '0x1' });
  await page.click('#hdrEvm0'); await page.waitForTimeout(800);
  const w1 = await evm();
  check('connect: Etherlink Mainnet was added to the wallet', !!w1.added && w1.added.chainId === '0xa729' && w1.added.chainName === 'Etherlink Mainnet', JSON.stringify(w1.added));
  check('connect: the wallet is on Etherlink afterwards', w1.chain === '0xa729');
  check('header: shows the wallet name and short address', (await text('#hdrWallet')).includes('Testwallet · 0xcDf6…2cBA'), await text('#hdrWallet'));
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('sprinklerx-wallet')));
  check('the choice is remembered (kind and wallet, no address)', saved && saved.kind === 'evm' && saved.evm === 'io.test.wallet' && !JSON.stringify(saved).includes('0x'), JSON.stringify(saved));

  // 3. an EVM wallet pays an all-tz garden through Tezos X, in one transaction to the gateway
  await paste(TZ); await paste(TZ2); await setPot('1');
  await page.click('#sprinkleBtn'); await page.waitForTimeout(1200);
  check('dialog: an EVM wallet pays on Tezos X, even for an all-tz garden', (await text('#payingVal')) === 'Tezos X Mainnet', await text('#payingVal'));
  check('footer: an EVM wallet garden says live on Tezos X Mainnet', (await text('#netLabel')) === 'live on Tezos X Mainnet', await text('#netLabel'));
  check('dialog: "From" shows the wallet name', (await text('#walletVal')).includes('Testwallet'), await text('#walletVal'));
  check('dialog: the balance is read from the EVM node', (await text('#balVal')).startsWith('5 XTZ'), await text('#balVal'));
  check('dialog: send is enabled', !(await btnOff()), await text('#confirmNote'));
  check('dialog: mainnet leaves the ready note empty', (await text('#confirmNote')) === '', await text('#confirmNote'));
  await page.click('#confirmBtn');
  await page.waitForSelector('#successPane', { state: 'visible', timeout: 10000 });
  const tx = (await evm()).sent;
  check('send: the wallet was asked once', tx.length === 1);
  check('send: to the gateway, from the connected account', tx[0].to.toLowerCase() === GATEWAY && tx[0].from === FROM, JSON.stringify([tx[0].to, tx[0].from]));
  check('send: the pot in wei', BigInt(tx[0].value) === 10n ** 18n, tx[0].value);
  check('send: callMichelson call data, with gas set', /^0x[0-9a-f]{8}/.test(tx[0].data) && BigInt(tx[0].gas) === 3_000_000n, tx[0].gas);
  check('success: the link goes to the Etherlink explorer', (await page.getAttribute('#txLink', 'href')) === 'https://explorer.etherlink.com/tx/0x' + 'ab'.repeat(32), await page.getAttribute('#txLink', 'href'));
  check('success: an EVM send says view on Blockscout', (await text('#txLink')) === 'view on Blockscout ↗', await text('#txLink'));
  await page.click('#ovClose');

  // 4. a reload keeps the remembered wallet connected, without a prompt
  await page.reload(); await page.waitForTimeout(1200);
  check('reload: the EVM wallet is picked up again', (await text('#hdrWallet')).includes('Testwallet'), await text('#hdrWallet'));
  check('reload: without asking for accounts again', !(await evm()).calls.includes('eth_requestAccounts'), JSON.stringify((await evm()).calls));

  // 5. a wallet that moved to another chain: named, with a switch button; then it can send
  await setEvm({ chain: '0x1', sent: [] });
  await paste(TZ); await paste(GOOD); await setPot('1');
  await page.click('#sprinkleBtn'); await page.waitForTimeout(1500);
  check('wrong chain: the dialog says so, and send is off', /isn't on Tezos X Mainnet/.test(await text('#confirmNote')) && (await btnOff()), await text('#confirmNote'));
  await page.click('#switchChainBtn'); await page.waitForTimeout(1200);
  check('wrong chain: "switch network" moves the wallet to Etherlink', (await evm()).chain === '0xa729');
  check('wrong chain: then send is allowed', !(await btnOff()), await text('#confirmNote'));

  // 5b. a wallet that refuses an unknown chain in its own words (Rainbow: "Chain Id not supported"): still added
  await page.click('#ovClose');
  await setEvm({ chain: '0x1', knows: false, rainbow: true, added: null });
  await page.click('#sprinkleBtn'); await page.waitForTimeout(1500);
  await page.click('#switchChainBtn'); await page.waitForTimeout(1200);
  const w5 = await evm();
  check('"Chain Id not supported": the chain is still added and switched', !!w5.added && w5.chain === '0xa729', JSON.stringify([w5.added && w5.added.chainId, w5.chain]));

  // 5c. a wallet that won't add it either: the dialog gives the details to add it by hand
  await page.click('#ovClose');
  await setEvm({ chain: '0x1', knows: false, addFails: true });
  await page.click('#sprinkleBtn'); await page.waitForTimeout(1500);
  await page.click('#switchChainBtn'); await page.waitForTimeout(1200);
  const addErr = await text('#sprinkleErr');
  check('add refused: the dialog gives the network details to add by hand', /couldn't add Tezos X Mainnet/.test(addErr) && addErr.includes('Network: Etherlink Mainnet') && addErr.includes('https://node.mainnet.etherlink.com') && addErr.includes('42793'), addErr);
  await setEvm({ knows: true, rainbow: false, addFails: false });
  await page.click('#switchChainBtn'); await page.waitForTimeout(1200);
  check('add refused: once the network is there, switching works and send is allowed', (await evm()).chain === '0xa729' && !(await btnOff()), await text('#confirmNote'));

  // 6. declining in the wallet sends nothing and says so
  await setEvm({ reject: ['eth_sendTransaction'] });
  await page.click('#confirmBtn'); await page.waitForTimeout(1200);
  check('decline: nothing was sent', (await evm()).sent.length === 0);
  check('decline: the dialog says it was cancelled', /cancelled/.test(await text('#sprinkleErr')), await text('#sprinkleErr'));
  await setEvm({ reject: [] });
  await page.click('#ovClose');

  // 7. not enough on the EVM side: send is off, and the faucet is offered
  node.balanceWei = 10n ** 17n;
  await page.click('#sprinkleBtn'); await page.waitForTimeout(1500);
  check('low funds: send is off', await btnOff(), await text('#confirmNote'));
  check('low funds: the note says what the send needs', /^This send needs about /.test(await text('#confirmNote')), await text('#confirmNote'));
  check('low funds: one faucet link, in the note and not on the Balance row', (await page.$$('#confirmNote a')).length === 1 && (await page.$$('#balVal a')).length === 0);
  node.balanceWei = 5n * 10n ** 18n;
  await page.click('#ovClose');

  // 8. disconnect from the header; the dialog then offers the picker, with the EVM wallet first
  await openMenu();
  await page.click('#hdrDisconnect'); await page.waitForTimeout(500);
  check('disconnect: the header is back to "connect wallet"', /connect wallet/i.test(await text('#hdrWallet')), await text('#hdrWallet'));
  await page.click('#sprinkleBtn'); await page.waitForTimeout(1200);
  check('dialog: not connected shows the picker, with the Tezos option kept as #connectBtn', (await visible('#connectBtn')) && (await visible('#dlgEvm0')));
  check('dialog: the remembered kind (EVM) is listed first', await page.$eval('#walletVal .wpick', p => p.firstElementChild.textContent.startsWith('EVM wallet')));
  check('dialog: the remembered wallet is tagged "last used"', (await text('#dlgEvm0')).includes('last used'), await text('#dlgEvm0'));
  await page.click('#ovClose');

  // 9. a Tezos wallet from the header connects on the network the garden needs (Tezos X here: it has a 0x)
  await openMenu();
  await page.click('#hdrTezos'); await page.waitForTimeout(1000);
  const net = await page.evaluate(() => window.__stub.clients.at(-1).network);
  check('header Tezos connect: on Etherlink for a garden with a 0x', net.name === 'etherlink-mainnet', JSON.stringify(net));
  check('header: shows the Tezos wallet', /^Tezos wallet · tz1hkh/.test(await text('#hdrWallet')), await text('#hdrWallet'));
  check('the remembered kind is now Tezos', (await page.evaluate(() => JSON.parse(localStorage.getItem('sprinklerx-wallet')).kind)) === 'tezos');

  console.log('\npage errors:', pageErrors.length ? [...new Set(pageErrors)] : 'none');
  console.log(results.every(Boolean) && !pageErrors.length ? `\nall ${results.length} checks passed` : `\n${results.filter(x => !x).length} FAILED of ${results.length}`);
} catch (e) { console.log('SCRIPT ERROR:', e.message.slice(0, 300)); results.push(false); }
await browser.close(); server.close();
process.exit(results.every(Boolean) && !pageErrors.length ? 0 : 1);
