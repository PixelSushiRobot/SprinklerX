import test from 'node:test';
import assert from 'node:assert/strict';
import { toWeiHex, estimateRequest, classifyEstimate, checkEvmRecipient, checkEvmRecipients, _clearCache } from '../js/evmcheck.js';

const RPC = 'https://evm.previewnet.tezosx.nomadic-labs.com';
const PLAIN = '0xcDf628FFB461d6b3daa1E6fE9AA898f7C7a32cBA';     // ordinary account
const WXTZ = '0x1044A5bE914BFDcbEc905223E7dE4063b663A1F3';      // contract with receive()
const REFUSER = '0x2306c83638bECFf7F567d5b330602D0dDb5780af';   // contract without one

/* Reply shapes from Previewnet, 2 Dec 2026 (docs/HANDOFF.md step 1). The real refusal, recorded 14 Dec 2026 from the
   live site (owner, browser Network tab), is REVERT_PREVIEWNET: code -32005. The other two are what other nodes use,
   kept so a node change of code alone still refuses. */
const OK = { jsonrpc: '2.0', id: 1, result: '0x98496' };
const REVERT3 = { jsonrpc: '2.0', id: 1, error: { code: 3, message: 'execution reverted', data: '0x' } };
const REVERT32000 = { jsonrpc: '2.0', id: 1, error: { code: -32000, message: 'execution reverted' } };
const REVERT_PREVIEWNET = { jsonrpc: '2.0', error: { code: -32005, message: 'execution reverted', data: '0x' }, id: 1 };

const reply = (body, status = 200) => ({ ok: status >= 200 && status < 300, status, json: async () => body });
const node = map => async (url, opts) => {
  const to = JSON.parse(opts.body).params[0].to;
  const v = map[to];
  if (v instanceof Error) throw v;
  return typeof v === 'function' ? v() : reply(v);
};

test('wei is mutez x 10^12, in hex', () => {
  assert.equal(toWeiHex(1n), '0x' + (10n ** 12n).toString(16));
  assert.equal(toWeiHex(10_000n), '0x' + (10_000n * 10n ** 12n).toString(16));
  assert.equal(BigInt(toWeiHex(123_456_789n)), 123_456_789n * 10n ** 12n);
});

test('the request is one eth_estimateGas with to and value, and no from', () => {
  const r = estimateRequest(REFUSER, 5000n, 7);
  assert.equal(r.method, 'eth_estimateGas');
  assert.equal(r.id, 7);
  assert.deepEqual(Object.keys(r.params[0]).sort(), ['to', 'value']);
  assert.equal(r.params[0].to, REFUSER.toLowerCase());
  assert.equal(BigInt(r.params[0].value), 5000n * 10n ** 12n);
});

test('classify: a gas number is ok, execution reverted refuses, anything else is unknown', () => {
  assert.equal(classifyEstimate(OK), 'ok');
  assert.equal(classifyEstimate(REVERT3), 'refuses');
  assert.equal(classifyEstimate(REVERT32000), 'refuses');
  assert.equal(classifyEstimate(REVERT_PREVIEWNET), 'refuses');
  assert.equal(classifyEstimate({ error: { code: 3, message: 'Execution reverted: no receive' } }), 'refuses');
  for (const other of [
    { error: { code: -32000, message: 'insufficient funds for gas * price + value' } },
    { error: { code: -32000, message: 'out of gas' } },
    { error: { code: -32603, message: 'internal error' } },
    { error: { code: -32005, message: 'limit exceeded' } },   // the same code is a rate limit on many nodes: never a refusal
    { error: { message: 'missing revert data' } },
    { error: 'execution reverted' },
    { result: 'not hex' }, { result: 12 }, { result: '0x1', error: { message: 'execution reverted' } },
    {}, [], null, undefined, 'execution reverted',
  ]) assert.equal(classifyEstimate(other), 'unknown', JSON.stringify(other));
});

test('posts to the node, and returns ok / refuses for the recorded addresses', async () => {
  _clearCache(); const seen = [];
  const f = async (url, opts) => { seen.push([url, opts.method, opts.headers['content-type']]); return node({ [PLAIN.toLowerCase()]: OK, [WXTZ.toLowerCase()]: OK, [REFUSER.toLowerCase()]: REVERT3 })(url, opts); };
  assert.equal(await checkEvmRecipient(PLAIN, 1000n, { rpc: RPC, fetchFn: f }), 'ok');
  assert.equal(await checkEvmRecipient(WXTZ, 1000n, { rpc: RPC, fetchFn: f }), 'ok');
  assert.equal(await checkEvmRecipient(REFUSER, 1000n, { rpc: RPC, fetchFn: f }), 'refuses');
  assert.deepEqual(seen[0], [RPC, 'POST', 'application/json']);
});

test('a failure is unknown and NOT cached; ok and refuses are cached', async () => {
  _clearCache(); let n = 0;
  const a = '0x' + '6'.repeat(40);
  const opts = f => ({ rpc: RPC, fetchFn: async (...x) => { n++; return f(...x); } });
  assert.equal(await checkEvmRecipient(a, 1n, opts(async () => { throw new Error('offline'); })), 'unknown');
  assert.equal(await checkEvmRecipient(a, 1n, opts(async () => reply({}, 503))), 'unknown');
  assert.equal(await checkEvmRecipient(a, 1n, opts(async () => reply({}, 429))), 'unknown');
  assert.equal(await checkEvmRecipient(a, 1n, opts(async () => ({ ok: true, status: 200, json: async () => { throw new Error('bad json'); } }))), 'unknown');
  assert.equal(n, 4);
  assert.equal(await checkEvmRecipient(a, 1n, opts(async () => reply(REVERT3))), 'refuses');
  assert.equal(await checkEvmRecipient(a.toUpperCase().replace('0X', '0x'), 1n, opts(async () => reply(OK))), 'refuses');   // cached
  assert.equal(n, 5);
  assert.equal(await checkEvmRecipient(a, 2n, opts(async () => reply(OK))), 'ok');   // a different amount is asked again
  assert.equal(n, 6);
});

test('a hung request is abandoned at the timeout as unknown', async () => {
  _clearCache();
  const t0 = Date.now();
  const r = await checkEvmRecipient('0x' + '7'.repeat(40), 1n, { rpc: RPC, timeoutMs: 80, fetchFn: (u, o) => new Promise((_, rej) => o.signal.addEventListener('abort', () => rej(new Error('aborted')))) });
  assert.equal(r, 'unknown');
  assert.ok(Date.now() - t0 < 1500);
});

test('no node URL means unknown, without a request', async () => {
  _clearCache(); let n = 0;
  assert.equal(await checkEvmRecipient(PLAIN, 1n, { fetchFn: async () => { n++; return reply(OK); } }), 'unknown');
  assert.equal(n, 0);
});

test('a garden: only 0x recipients are checked, results in garden order, a few at a time', async () => {
  _clearCache();
  const evm = Array.from({ length: 8 }, (_, i) => '0x' + String(i + 1).repeat(40).slice(0, 40));
  const recipients = [
    { kind: 'tz', addr: 'tz1hkhDoYWckAWhNyvjkvVojZ2w4fwvdeeyi', mutez: 10n },
    ...evm.map((addr, i) => ({ kind: 'evm', addr, mutez: BigInt(i + 1) })),
    { kind: 'evm', addr: REFUSER, mutez: 99n },
  ];
  let live = 0, peak = 0; const asked = [];
  const f = async (url, opts) => {
    const to = JSON.parse(opts.body).params[0].to; asked.push(to);
    live++; peak = Math.max(peak, live);
    await new Promise(r => setTimeout(r, 15));
    live--;
    if (to === evm[2]) throw new Error('503 burst');
    return reply(to === REFUSER.toLowerCase() ? REVERT32000 : OK);
  };
  const out = await checkEvmRecipients(recipients, { rpc: RPC, fetchFn: f, concurrency: 3 });
  assert.equal(asked.length, 9);
  assert.ok(!asked.some(a => a.startsWith('tz')));
  assert.ok(peak <= 3, 'peak ' + peak);
  assert.deepEqual(out.refusing, [REFUSER]);
  assert.deepEqual(out.unknown, [evm[2]]);
  assert.equal(out.results.get(REFUSER.toLowerCase()), 'refuses');
  assert.equal(out.results.get(evm[0]), 'ok');
});

test('a garden with no 0x recipients asks nothing', async () => {
  _clearCache(); let n = 0;
  const out = await checkEvmRecipients([{ kind: 'tz', addr: 'tz1x', mutez: 1n }], { rpc: RPC, fetchFn: async () => { n++; return reply(OK); } });
  assert.equal(n, 0);
  assert.deepEqual(out.refusing, []);
  assert.deepEqual(out.unknown, []);
});

test('a check made on one network is not reused on another (Previewnet vs Etherlink Shadownet, 22 Dec 2026)', async () => {
  _clearCache();
  const a = '0x' + '7'.repeat(40);
  assert.equal(await checkEvmRecipient(a, 1n, { rpc: 'https://one.example', fetchFn: async () => reply(REVERT3) }), 'refuses');
  assert.equal(await checkEvmRecipient(a, 1n, { rpc: 'https://two.example', fetchFn: async () => reply(OK) }), 'ok');
});
