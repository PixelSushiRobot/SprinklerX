import test from 'node:test';
import assert from 'node:assert/strict';
import { lookupEvmProfile, _clearCache } from '../js/evmprofile.js';

const VB = '0xd8da6bf26964af9d7eed9e03e53415d37aa96045';
const ENTRY = addr => [{ address: addr, identity: 'vitalik.eth', platform: 'ens', displayName: 'vitalik.eth', avatar: 'https://euc.li/vitalik.eth' }];
const ok = body => ({ ok: true, status: 200, json: async () => body });
const status = s => ({ ok: false, status: s, json: async () => ({}) });

test('asks the right URL with the lowercase address, and returns the match', async () => {
  _clearCache(); let url;
  const p = await lookupEvmProfile('0xD8DA6BF26964AF9D7EED9E03E53415D37AA96045', { fetchFn: async u => { url = u; return ok(ENTRY(VB)); } });
  assert.equal(url, 'https://api.web3.bio/ns/' + VB);
  assert.equal(p.name, 'vitalik.eth');
});

test('a profile that belongs to another address is not returned', async () => {
  _clearCache();
  assert.equal(await lookupEvmProfile(VB, { fetchFn: async () => ok(ENTRY('0x' + 'a'.repeat(40))) }), null);
});

test('caches a hit and a miss, so a pasted list is not re-asked', async () => {
  _clearCache(); let n = 0;
  const f = async () => { n++; return ok([]); };
  assert.equal(await lookupEvmProfile('0x' + '1'.repeat(40), { fetchFn: f }), null);
  assert.equal(await lookupEvmProfile('0x' + '1'.repeat(40).toUpperCase(), { fetchFn: f }), null);
  assert.equal(n, 1);
});

test('a failure or a rate limit gives null and is NOT cached, so it can recover', async () => {
  _clearCache(); let n = 0;
  const addr = '0x' + '2'.repeat(40);
  assert.equal(await lookupEvmProfile(addr, { fetchFn: async () => { n++; throw new Error('offline'); } }), null);
  assert.equal(await lookupEvmProfile(addr, { fetchFn: async () => { n++; return status(429); } }), null);
  assert.equal(await lookupEvmProfile(addr, { fetchFn: async () => { n++; return status(503); } }), null);
  assert.equal(n, 3);
  assert.equal((await lookupEvmProfile(addr, { fetchFn: async () => ok(ENTRY(addr)) })).name, 'vitalik.eth');
});

test('a hung request is abandoned at the timeout', async () => {
  _clearCache();
  const t0 = Date.now();
  const r = await lookupEvmProfile('0x' + '3'.repeat(40), { timeoutMs: 80, fetchFn: (u, o) => new Promise((_, rej) => o.signal.addEventListener('abort', () => rej(new Error('aborted')))) });
  assert.equal(r, null);
  assert.ok(Date.now() - t0 < 1500);
});

test('a 404 is cached as no profile, and bad JSON gives null', async () => {
  _clearCache(); let n = 0;
  const a = '0x' + '4'.repeat(40);
  assert.equal(await lookupEvmProfile(a, { fetchFn: async () => { n++; return status(404); } }), null);
  assert.equal(await lookupEvmProfile(a, { fetchFn: async () => { n++; return status(404); } }), null);
  assert.equal(n, 1);
  assert.equal(await lookupEvmProfile('0x' + '5'.repeat(40), { fetchFn: async () => ({ ok: true, status: 200, json: async () => { throw new Error('bad json'); } }) }), null);
});
