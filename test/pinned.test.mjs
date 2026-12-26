import './install-dom.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { creatorFromPinned, addrsEqual, driftLabel } from '../js/pinned.js';
import { enrichCreator } from '../js/api.js';
import { creators, clearCreators } from '../js/state.js';

const GOOD = '0xd8dA6BF26964aF9D7eEd9e03E53415D37aA96045';
const TZ = 'tz1burnburnburnburnburnburnburjAYjjX';

test('SX-03: creatorFromPinned pays the stored address, not a re-parsed bad token', () => {
  const badTok = GOOD.replace('d8dA', 'D8dA');
  const c = creatorFromPinned({ input: badTok, address: GOOD, name: 'vitalik' });
  assert.ok(c);
  assert.equal(c.kind, 'evm');
  assert.equal(c.addr, GOOD);
  assert.equal(c._pinnedAddr, GOOD);
  assert.equal(c.name, 'vitalik');
});

test('a saved campaign keeps its Tezos L1 pin and looks up the Etherlink wallet again', () => {
  const c = creatorFromPinned({ input: 'ttc', address: TZ, name: 'TTCrowd Campaign' });
  assert.ok(c);
  assert.equal(c._slug, 'ttc');
  assert.equal(c._l1Addr, TZ);
  assert.equal(c._pinnedAddr, TZ);
  assert.equal(c._xPending, true);
});

test('SX-03: a pinned tz1 whose token looks like a slug is not treated as TTCrowd', () => {
  const c = creatorFromPinned({ input: TZ, address: TZ, name: 'burn' });
  assert.ok(c);
  assert.equal(c.addr, TZ);
  assert.ok(!c._slug);
});

test('SX-03: a .tez token with a pinned tz1 keeps the pin', () => {
  const c = creatorFromPinned({ input: 'alice.tez', address: TZ, name: 'alice.tez' });
  assert.ok(c);
  assert.equal(c.addr, TZ);
  assert.equal(c._pinnedAddr, TZ);
  assert.equal(c._input, 'alice.tez');
});

test('addrsEqual and driftLabel', () => {
  assert.equal(addrsEqual(GOOD, GOOD.toLowerCase(), 'evm'), true);
  assert.equal(addrsEqual(TZ, TZ + 'x', 'tz'), false);
  const c = { addr: TZ, _resolverDrift: 'tz1VSUr8wwNhLAzempoch5d6hLRiTh8Cjcjb' };
  assert.match(driftLabel(c, a => a), /paying.*saved address/);
});

test('enrichment restores a pinned address and marks when the name now resolves elsewhere', async () => {
  const LIVE = 'tz1VSUr8wwNhLAzempoch5d6hLRiTh8Cjcjb';
  const prev = globalThis.fetch;
  globalThis.fetch = async url => {
    if (String(url).includes('/domains?name=')) {
      return { ok: true, json: async () => ([{ address: { address: LIVE } }]) };
    }
    return { ok: false, status: 404, json: async () => ({}) };
  };
  try {
    clearCreators();
    const c = creatorFromPinned({ input: 'alice.tez', address: TZ, name: 'alice.tez' });
    c.addr = LIVE;   // something moved the live address; payment must stay on the pin
    creators.push(c);
    await enrichCreator(c);
    await new Promise(r => setTimeout(r, 20));   // enrich queues a re-render
    assert.equal(c.addr, TZ);
    assert.equal(c._pinnedAddr, TZ);
    assert.equal(c._resolverDrift, LIVE);
  } finally {
    globalThis.fetch = prev;
    clearCreators();
  }
});