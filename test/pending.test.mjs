import test from 'node:test';
import assert from 'node:assert/strict';

/* a stand-in for the browser's localStorage, so the record can be checked as it is really kept */
const mem = new Map();
globalThis.localStorage = {
  getItem: k => (mem.has(k) ? mem.get(k) : null),
  setItem: (k, v) => { mem.set(k, String(v)); },
  removeItem: k => { mem.delete(k); },
};
const { pendingSend, beginSend, noteSentHash, settleSend, endsPending } = await import('../js/pending.js');

const OPHASH = 'ooZbr31yfEfXrejpDUMbsy9qQGXqX82G7Hrhu2FQSGYx1x9Y7Yy';
const TXHASH = '0x' + 'ab'.repeat(32);
const base = { route: 'tezosx', net: 'previewnet', payer: 'tz1hkhDoYWckAWhNyvjkvVojZ2w4fwvdeeyi', key: '["1000000",[]]', pot: '1', n: 2, now: 1000 };

test('SX-01: a send is recorded before signing, kept in storage, and only a definite outcome ends it', () => {
  settleSend();
  assert.equal(pendingSend(), null);
  beginSend(base);
  const p = pendingSend();
  assert.equal(p.route, 'tezosx'); assert.equal(p.net, 'previewnet'); assert.equal(p.pot, '1'); assert.equal(p.n, 2); assert.equal(p.hash, null);
  assert.ok(mem.get('sprinklerx-pending'), 'written to local storage, so a reload keeps it');
  noteSentHash(OPHASH);
  assert.equal(pendingSend().hash, OPHASH);
  settleSend();
  assert.equal(pendingSend(), null);
  assert.equal(mem.get('sprinklerx-pending'), undefined);
});

test('SX-01: which outcomes end the pause, and which keep it', () => {
  for (const s of ['applied', 'failed', 'cancelled', 'error', 'refused', 'changed', 'network', 'funds', 'account']) assert.equal(endsPending(s), true, s);
  for (const s of ['unknown', 'unknown-hash', 'timeout', 'something new', undefined]) assert.equal(endsPending(s), false, String(s));
});

test('SX-01: a hash of the wrong shape for its route is never stored', () => {
  const raw = () => JSON.parse(mem.get('sprinklerx-pending')).hash;   // what is written, not just what reads back
  beginSend(base);
  noteSentHash('../../account/tz1evil');
  assert.equal(pendingSend().hash, null);
  assert.equal(raw(), null);
  noteSentHash(TXHASH);                       // an EVM hash on a Tezos route
  assert.equal(pendingSend().hash, null);
  assert.equal(raw(), null);
  beginSend({ ...base, route: 'evm' });
  noteSentHash(TXHASH);
  assert.equal(pendingSend().hash, TXHASH);
  assert.equal(raw(), TXHASH);
  settleSend();
});

test('SX-01: a malformed record read back is ignored, never trusted', () => {
  for (const bad of ['not json', JSON.stringify({ v: 2 }), JSON.stringify({ v: 1, route: 'x', net: 'previewnet', at: 1, hash: null }),
    JSON.stringify({ v: 1, route: 'l1', net: '__proto__', at: 1, hash: null }), JSON.stringify({ v: 1, route: 'l1', net: 'mainnet', at: 'soon', hash: null })]) {
    settleSend();
    mem.set('sprinklerx-pending', bad);
    assert.equal(pendingSend(), null, bad);
  }
  // a stored hash of the wrong shape reads back as no hash, and an odd pot as none (they go into a link and the note)
  mem.set('sprinklerx-pending', JSON.stringify({ v: 1, route: 'l1', net: 'mainnet', at: 1, hash: 'javascript:alert(1)', pot: '<b>1</b>', n: 3 }));
  const p = pendingSend();
  assert.equal(p.hash, null); assert.equal(p.pot, ''); assert.equal(p.n, 3);
  settleSend();
});

test('SX-01: with storage unavailable (private mode) the record is still kept for the page', () => {
  const saved = globalThis.localStorage;
  globalThis.localStorage = { getItem: () => { throw new Error('denied'); }, setItem: () => { throw new Error('denied'); }, removeItem: () => {} };
  try {
    beginSend(base);
    assert.ok(pendingSend(), 'paused even without storage');
    settleSend();
    assert.equal(pendingSend(), null);
  } finally { globalThis.localStorage = saved; }
});
