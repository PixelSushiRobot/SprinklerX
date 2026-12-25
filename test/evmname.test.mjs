import test from 'node:test';
import assert from 'node:assert/strict';
import { parseEvmName, pickExactProfile, lookupEvmName, _clearCache } from '../js/evmprofile.js';

const VB = '0xd8dA6BF26964aF9D7eEd9e03E53415D37aA96045';
const FC = '0x96b6bb2bd2eba3b4fbefd7dbac448ad7b6cbf279';
const BASE = '0x2211d1d0020daea8039e46cf1367962070d77da9';
const LENS = '0xd8dA6BF26964aF9D7eEd9e03E53415D37aA96045';

const ok = body => ({ ok: true, status: 200, json: async () => body });
const status = s => ({ ok: false, status: s, json: async () => ({}) });

test('parseEvmName accepts exact platform identities and rejects prefixes and bare words', () => {
  assert.deepEqual(parseEvmName('Vitalik.eth'), { name: 'vitalik.eth', platform: 'ens', query: 'vitalik.eth', domain: true });
  assert.equal(parseEvmName('jesse.base.eth').platform, 'basenames');
  assert.equal(parseEvmName('vitalik.lens').platform, 'lens');
  assert.deepEqual(parseEvmName('dwr.farcaster'), { name: 'dwr.farcaster', platform: 'farcaster', query: 'dwr', domain: false });
  assert.equal(parseEvmName('vitalik.eth.farcaster').query, 'vitalik.eth');
  for (const bad of ['vitalik', 'vitalik.et', 'vitalik.ethx', 'alice.tez', 'tz1burnburnburnburnburnburnburjAYjjX', VB, '', 'a b.eth', '.eth']) {
    assert.equal(parseEvmName(bad), null, bad);
  }
});

test('pickExactProfile keeps only the matching identity and platform', () => {
  const parsed = parseEvmName('vitalik.eth');
  const mixed = [
    { address: VB, identity: 'vitalik.eth', platform: 'ens' },
    { address: FC, identity: 'vitalik.eth', platform: 'farcaster' },
    { address: VB, identity: 'vitalik.lens', platform: 'lens' },
  ];
  assert.equal(pickExactProfile(mixed, parsed).address, VB);
  assert.equal(pickExactProfile({ address: VB, identity: 'vitalik.eth', platform: 'ens' }, parsed).address, VB);
  assert.equal(pickExactProfile({ address: FC, identity: 'vitalik.eth', platform: 'farcaster' }, parsed), null);
  assert.equal(pickExactProfile({ address: VB, identity: 'other.eth', platform: 'ens' }, parsed), null);
});

test('lookupEvmName pays the ENS resolved address only when profile and domain agree', async () => {
  _clearCache();
  const fetchFn = async url => {
    if (url === 'https://api.web3.bio/ns/ens/vitalik.eth') return ok({ address: VB, identity: 'vitalik.eth', platform: 'ens', avatar: 'https://euc.li/vitalik.eth' });
    if (url === 'https://api.web3.bio/domain/vitalik.eth') return ok({ identity: 'vitalik.eth', platform: 'ens', resolvedAddress: VB.toLowerCase(), ownerAddress: '0x220866b1a2219f40e72f5c628b65d54268ca3a9d' });
    throw new Error('unexpected ' + url);
  };
  const hit = await lookupEvmName('vitalik.eth', { fetchFn });
  assert.equal(hit.address, VB);
  assert.equal(hit.name, 'vitalik.eth');
  assert.equal(hit.platform, 'ens');
});

test('a Basename needs its own platform and a resolved address', async () => {
  _clearCache();
  const fetchFn = async url => {
    if (url.includes('/ns/basenames/')) return ok({ address: BASE, identity: 'jesse.base.eth', platform: 'basenames', avatar: null });
    if (url.includes('/domain/')) return ok({ identity: 'jesse.base.eth', platform: 'basenames', resolvedAddress: BASE });
    throw new Error('unexpected ' + url);
  };
  assert.equal((await lookupEvmName('jesse.base.eth', { fetchFn })).address.toLowerCase(), BASE.toLowerCase());
  _clearCache();
  const unresolved = async url => {
    if (url.includes('/ns/')) return ok({ address: BASE, identity: 'jesse.base.eth', platform: 'basenames' });
    return ok({ identity: 'jesse.base.eth', platform: 'basenames', resolvedAddress: null, ownerAddress: BASE });
  };
  assert.equal(await lookupEvmName('jesse.base.eth', { fetchFn: unresolved }), null);
});

test('Lens and Farcaster exact names resolve from the platform profile', async () => {
  _clearCache();
  const fetchFn = async url => {
    if (url === 'https://api.web3.bio/ns/lens/vitalik.lens') return ok({ address: LENS, identity: 'vitalik.lens', platform: 'lens', avatar: null });
    if (url === 'https://api.web3.bio/ns/farcaster/dwr') return ok({ address: '0x6ce09ed5526de4afe4a981ad86d17b2f5c92fea5', identity: 'dwr', platform: 'farcaster', avatar: null });
    throw new Error('unexpected ' + url);
  };
  assert.equal((await lookupEvmName('vitalik.lens', { fetchFn })).platform, 'lens');
  assert.equal((await lookupEvmName('dwr.farcaster', { fetchFn })).name, 'dwr.farcaster');
});

test('a Farcaster profile named vitalik.eth is not used for the ENS name', async () => {
  _clearCache();
  const fetchFn = async url => {
    if (url.includes('/ns/ens/')) return ok({ address: FC, identity: 'vitalik.eth', platform: 'farcaster' });
    if (url.includes('/domain/')) return ok({ identity: 'vitalik.eth', platform: 'ens', resolvedAddress: VB });
    return status(404);
  };
  assert.equal(await lookupEvmName('vitalik.eth', { fetchFn }), null);
});

test('prefix queries are not looked up, and a rate limit is not cached', async () => {
  _clearCache(); let n = 0;
  assert.equal(await lookupEvmName('vitalik', { fetchFn: async () => { n++; return ok({}); } }), null);
  assert.equal(n, 0);
  const fetchFn = async () => { n++; return status(429); };
  assert.equal(await lookupEvmName('vitalik.eth', { fetchFn }), null);
  assert.equal(await lookupEvmName('vitalik.eth', { fetchFn }), null);
  assert.equal(n, 2);
});
