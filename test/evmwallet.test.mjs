import test from 'node:test';
import assert from 'node:assert/strict';
import { discoverWallets, safeIcon, chainParams, onChain, ensureChain, connectEvm, getActiveEvm, manualChainText, authorizeAccount, badIconChars, walletName } from '../js/evmwallet.js';
import { NETS } from '../js/config.js';

const NET = NETS.previewnet;
const TX = '0x1f440';
const ADDR = '0xcDf628FFB461d6b3daa1E6fE9AA898f7C7a32cBA';

/* a fake EIP-1193 wallet. `knows`: whether it already has the Tezos X chain. `lies`: resolves a
   switch without switching. `reject`: methods the person declines (code 4001). `perChain`: like MetaMask, eth_accounts
   answers only on a network the site was granted, and eth_requestAccounts grants the current one. */
function wallet({ chain = '0x1', knows = false, lies = false, reject = [], accounts = [ADDR], switchError = null, nestedUnknown = false, addError = null, perChain = false, noPermissions = false } = {}) {
  const calls = [], grants = new Set();
  const w = {
    chain,
    calls,
    async request({ method, params }) {
      calls.push(method);
      if (reject.includes(method)) throw Object.assign(new Error('User rejected'), { code: 4001 });
      switch (method) {
        case 'eth_chainId': return w.chain;
        case 'eth_accounts': return !perChain || grants.has(w.chain) ? accounts : [];
        case 'eth_requestAccounts': grants.add(w.chain); w.requests = (w.requests || 0) + 1; return accounts;
        case 'wallet_requestPermissions': if (noPermissions) throw Object.assign(new Error('Method not found'), { code: -32601 }); grants.add(w.chain); return [{ parentCapability: 'eth_accounts' }];
        case 'wallet_switchEthereumChain':
          if (switchError) throw switchError;
          if (!knows) throw nestedUnknown
            ? Object.assign(new Error('Internal'), { code: -32603, data: { originalError: { code: 4902 } } })
            : Object.assign(new Error('Unrecognized chain ID'), { code: 4902 });
          if (!lies) w.chain = params[0].chainId;
          return null;
        case 'wallet_addEthereumChain': if (addError) throw addError; w.added = params[0]; knows = true; w.chain = params[0].chainId; return null;
        default: throw new Error('unexpected ' + method);
      }
    },
  };
  return w;
}

/* a fake window: wallets announce themselves when the page asks */
function page(announcers = [], ethereum) {
  const win = new EventTarget();
  win.ethereum = ethereum;
  win.addEventListener('eip6963:requestProvider', () => {
    for (const detail of announcers) win.dispatchEvent(new CustomEvent('eip6963:announceProvider', { detail }));
  });
  return win;
}
const info = (uuid, name, icon = 'data:image/svg+xml;base64,PHN2Zz4=') => ({ uuid, name, icon, rdns: 'io.example' });

test('discovery lists every wallet that answers, once each, in order', async () => {
  const a = wallet(), b = wallet();
  const list = await discoverWallets({ win: page([{ info: info('u1', 'Alpha'), provider: a }, { info: info('u2', 'Beta'), provider: b }, { info: info('u1', 'Alpha again'), provider: a }]), waitMs: 20 });
  assert.deepEqual(list.map(w => w.name), ['Alpha', 'Beta']);
  assert.equal(list[0].provider, a);
});

test('the same provider announced under two ids is listed once', async () => {
  const a = wallet();
  const list = await discoverWallets({ win: page([{ info: info('u1', 'Alpha'), provider: a }, { info: info('u2', 'Alpha'), provider: a }]), waitMs: 20 });
  assert.equal(list.length, 1);
});

test('broken announcements are ignored', async () => {
  const list = await discoverWallets({ win: page([{ info: info('u1', 'NoRequest'), provider: {} }, { provider: wallet() }, { info: { name: 'no uuid' }, provider: wallet() }, null]), waitMs: 20 });
  assert.equal(list.length, 0);
});

test('names are cleaned and icons must be https or a data: image', async () => {
  const list = await discoverWallets({ win: page([
    { info: info('u1', 'Evil\u202Egnp.exe\u200B   wallet', 'javascript:alert(1)'), provider: wallet() },
    { info: info('u2', '', 'https://example.com/i.png'), provider: wallet() },
  ]), waitMs: 20 });
  assert.equal(list[0].name, 'Evilgnp.exe wallet');
  assert.equal(list[0].icon, null);
  assert.equal(list[1].name, 'EVM wallet');
  assert.equal(list[1].icon, 'https://example.com/i.png');
  for (const bad of ['http://x/i.png', 'data:text/html;base64,PHA+', 'https://x/"onerror=', 'data:image/png,notbase64', 'data:image/svg+xml,', 'javascript:alert(1)', 1, null]) assert.equal(safeIcon(bad), null, String(bad));
  // an SVG as plain or percent-encoded text is shown (only ever through img.src, where it can't run scripts)
  for (const ok of ['data:image/svg+xml,<svg xmlns="http://www.w3.org/2000/svg"><rect width="1" height="1"/></svg>', 'data:image/svg+xml;charset=utf-8,%3Csvg%3E%3C/svg%3E']) assert.equal(safeIcon(ok), ok, ok);
  // a base64 icon with line breaks or spaces in it (as Phantom may send) is accepted, with the whitespace removed
  assert.equal(safeIcon('data:image/png;base64,iVBO\nRw0K GgoA\r\n'), 'data:image/png;base64,iVBORw0KGgoA');
  assert.equal(safeIcon('data:image/png;base64,iVBO<RS'), null);
  // percent-encoded base64 ("%3D" for "=", "%2B" for "+") is decoded, as a browser does
  assert.equal(safeIcon('data:image/png;base64,iVBO%2BRw0K%3D%3D'), 'data:image/png;base64,iVBO+Rw0K==');
  assert.equal(safeIcon('data:image/png;base64,iVBO%3Csvg'), null);   // decodes to "<": still refused
  assert.equal(safeIcon('data:image/png;base64,iVBO%ZZ'), null);      // broken escape: left as is, refused
  // the console names the refused characters
  assert.equal(badIconChars('data:image/png;base64,ab_c-d_'), 'U+005F "_", U+002D "-"');
  assert.equal(badIconChars('data:image/png;base64,abcd'), 'none');
  assert.match(badIconChars('https://x/i.png'), /^not a base64 image, starts with U\+0068 "h", U\+0074 "t"/);
  // Phantom (owner's log, 16 Dec 2026): a line break before "data:" is trimmed, as a browser does
  assert.equal(safeIcon('\ndata:image/png;base64,iVBORw0KGgoA\n'), 'data:image/png;base64,iVBORw0KGgoA');
  assert.equal(safeIcon('\uFEFF  data:image/png;base64,iVBORw0KGgoA'), 'data:image/png;base64,iVBORw0KGgoA');
  assert.equal(safeIcon('\njavascript:alert(1)'), null);
  assert.equal(badIconChars('\ndata:image/png;base64,abcd'), 'none');
});

test('walletName drops a trailing browser word, but never empties the name (owner, 17 Dec 2026)', () => {
  assert.equal(walletName('Temple Wallet Chrome'), 'Temple Wallet');
  assert.equal(walletName('Rabby (Chrome extension)'), 'Rabby');
  assert.equal(walletName('Chrome'), 'Chrome');
  assert.equal(walletName('Rainbow'), 'Rainbow');
  assert.equal(walletName('Evil\u202Egnp.exe'), 'Evilgnp.exe');
});

test('with no answers, a lone window.ethereum is offered; with none, the list is empty', async () => {
  const injected = wallet();
  const list = await discoverWallets({ win: page([], injected), waitMs: 20 });
  assert.equal(list.length, 1); assert.equal(list[0].provider, injected); assert.equal(list[0].name, 'EVM wallet');
  assert.deepEqual(await discoverWallets({ win: page([]), waitMs: 20 }), []);
  const both = await discoverWallets({ win: page([{ info: info('u1', 'Alpha'), provider: wallet() }], injected), waitMs: 20 });
  assert.equal(both.length, 1); assert.equal(both[0].name, 'Alpha');
});

test('the chain parameters are Tezos X Previewnet, chain 128064, XTZ with 18 decimals', () => {
  assert.deepEqual(chainParams(NET), { chainId: TX, chainName: 'Tezos X Previewnet', nativeCurrency: { name: 'XTZ', symbol: 'XTZ', decimals: 18 }, rpcUrls: [NET.evmRpc], blockExplorerUrls: ['https://blockscout.previewnet.tezosx.nomadic-labs.com'] });
});

test('already on the chain: nothing is asked', async () => {
  const w = wallet({ chain: TX });
  await ensureChain(w, NET);
  assert.deepEqual(w.calls, ['eth_chainId']);
});

test('a wallet that knows the chain is switched', async () => {
  const w = wallet({ knows: true });
  await ensureChain(w, NET);
  assert.equal(w.chain, TX);
  assert.ok(!w.calls.includes('wallet_addEthereumChain'));
});

test('a wallet that does not know the chain gets it added, also when 4902 is nested', async () => {
  for (const nestedUnknown of [false, true]) {
    const w = wallet({ nestedUnknown });
    await ensureChain(w, NET);
    assert.equal(w.chain, TX);
    assert.deepEqual(w.added, chainParams(NET));
  }
});

test('a wallet that says it switched but did not is caught', async () => {
  await assert.rejects(() => ensureChain(wallet({ knows: true, lies: true }), NET), e => e.code === 'WRONG_NETWORK');
});

test('declining the switch or the add is REJECTED, and nothing else is asked after', async () => {
  const w = wallet({ knows: true, reject: ['wallet_switchEthereumChain'] });
  await assert.rejects(() => ensureChain(w, NET), e => e.code === 'REJECTED');
  assert.ok(!w.calls.includes('wallet_addEthereumChain'));
  await assert.rejects(() => ensureChain(wallet({ reject: ['wallet_addEthereumChain'] }), NET), e => e.code === 'REJECTED');
});

test('a busy wallet (-32002, also nested) is WALLET_ERROR, not an add', async () => {
  const w = wallet({ knows: true, switchError: Object.assign(new Error('busy'), { code: -32002 }) });
  await assert.rejects(() => ensureChain(w, NET), e => e.code === 'WALLET_ERROR');
  assert.ok(!w.calls.includes('wallet_addEthereumChain'));
  const n = wallet({ knows: true, switchError: Object.assign(new Error('Internal'), { code: -32603, data: { originalError: { code: -32002 } } }) });
  await assert.rejects(() => ensureChain(n, NET), e => e.code === 'WALLET_ERROR');
  assert.ok(!n.calls.includes('wallet_addEthereumChain'));
});

test('a switch refused in other words (Rainbow: "Chain Id not supported") still gets the chain added', async () => {
  const w = wallet({ switchError: Object.assign(new Error('Chain Id not supported'), { code: -32603 }) });
  await ensureChain(w, NET);
  assert.equal(w.chain, TX);
  assert.deepEqual(w.added, chainParams(NET));
});

test('a wallet that cannot add the chain is ADD_FAILED; declining the add stays REJECTED', async () => {
  const addError = Object.assign(new Error('Chain Id not supported'), { code: -32603 });
  const w = wallet({ switchError: addError, addError });
  await assert.rejects(() => ensureChain(w, NET), e => e.code === 'ADD_FAILED' && e.cause === addError);
  const declined = Object.assign(new Error('User rejected'), { code: 4001 });
  await assert.rejects(() => ensureChain(wallet({ switchError: addError, addError: declined }), NET), e => e.code === 'REJECTED');
});

test('the details for adding the network by hand', () => {
  const t = manualChainText(NET);
  for (const part of ['Tezos X Previewnet', NET.evmRpc, '128064', 'XTZ', NET.evmExplorer]) assert.ok(t.includes(part), part);
  assert.ok(!manualChainText({ ...NET, evmExplorer: undefined }).includes('Explorer'));
});

test('connect returns the EIP-55 address and leaves the wallet on the chain', async () => {
  const w = wallet({ accounts: [ADDR.toLowerCase()] });
  assert.equal(await connectEvm(w, NET), ADDR);
  assert.equal(w.chain, TX);
  assert.equal(w.calls[0], 'eth_requestAccounts');
});

test('MetaMask-style per-network grant: connect asks again on Tezos X, so the site can use the account there', async () => {
  const w = wallet({ perChain: true });
  assert.equal(await connectEvm(w, NET), ADDR);
  assert.equal(w.chain, TX);
  assert.equal(w.requests, 2);
  assert.deepEqual(await w.request({ method: 'eth_accounts' }), [ADDR]);
});

test('connect fails NO_ACCOUNT when the wallet will not allow the account on Tezos X', async () => {
  const w = wallet({ perChain: true });
  const inner = w.request;
  let n = 0;
  w.request = async args => (args.method === 'eth_requestAccounts' && n++ > 0 ? (w.calls.push(args.method), []) : inner(args));
  await assert.rejects(() => connectEvm(w, NET), e => e.code === 'NO_ACCOUNT');
  const declined = wallet({ perChain: true });
  const inner2 = declined.request;
  let m = 0;
  declined.request = async args => {
    if (args.method === 'eth_requestAccounts' && m++ > 0) throw Object.assign(new Error('User rejected'), { code: 4001 });
    return inner2(args);
  };
  await assert.rejects(() => connectEvm(declined, NET), e => e.code === 'REJECTED');
});

test('a wallet that already grants every network is asked once', async () => {
  const w = wallet();
  await connectEvm(w, NET);
  assert.equal(w.calls.filter(m => m === 'eth_requestAccounts').length, 1);
});

test('authorizeAccount: ok, other, cancelled; ask: true asks for a fresh connection, or falls back', async () => {
  assert.equal(await authorizeAccount(wallet(), ADDR.toLowerCase()), 'ok');
  assert.equal(await authorizeAccount(wallet({ accounts: ['0x0000000000000000000000000000000000000001'] }), ADDR), 'other');
  assert.equal(await authorizeAccount(wallet({ perChain: true, reject: ['eth_requestAccounts'] }), ADDR), 'cancelled');
  const w = wallet();
  await authorizeAccount(w, ADDR, { ask: true });
  assert.deepEqual(w.calls, ['wallet_requestPermissions', 'eth_accounts']);
  const old = wallet({ noPermissions: true });
  assert.equal(await authorizeAccount(old, ADDR, { ask: true }), 'ok');
  assert.deepEqual(old.calls, ['wallet_requestPermissions', 'eth_requestAccounts']);
  assert.equal(await authorizeAccount(wallet({ reject: ['wallet_requestPermissions'] }), ADDR, { ask: true }), 'cancelled');
});

test('connect refuses an empty, malformed or zero account, and a declined request', async () => {
  for (const accounts of [[], null, ['not an address'], ['0x' + '0'.repeat(40)], [ADDR.slice(0, -1) + 'b']]) {
    const w = wallet({ accounts });
    await assert.rejects(() => connectEvm(w, NET), e => e.code === 'NO_ACCOUNT', JSON.stringify(accounts));
    assert.ok(!w.calls.includes('wallet_switchEthereumChain') && !w.calls.includes('wallet_addEthereumChain'), 'no network change without a usable account');
  }
  await assert.rejects(() => connectEvm(wallet({ reject: ['eth_requestAccounts'] }), NET), e => e.code === 'REJECTED');
});

test('getActiveEvm never prompts, and is null off the chain or on error', async () => {
  const on = wallet({ chain: TX });
  assert.equal(await getActiveEvm(on, NET), ADDR);
  assert.ok(!on.calls.includes('eth_requestAccounts'));
  assert.equal(await getActiveEvm(wallet({ chain: '0x1' }), NET), null);
  assert.equal(await getActiveEvm(wallet({ chain: TX, accounts: [] }), NET), null);
  assert.equal(await getActiveEvm({ request: async () => { throw new Error('locked'); } }, NET), null);
});

test('onChain compares numerically, so leading zeros or case do not matter', async () => {
  for (const chain of [TX, '0x1F440', '0x01f440']) assert.equal(await onChain(wallet({ chain }), NET), true, chain);
  assert.equal(await onChain(wallet({ chain: '0x1f441' }), NET), false);
});
