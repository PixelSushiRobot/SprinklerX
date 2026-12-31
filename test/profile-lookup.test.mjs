import './install-dom.mjs';
import test, { afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { enrichCreator, searchSources, ipfsURL, currentAvatar } from '../js/api.js';
import { creatorFromPinned } from '../js/pinned.js';
import { creators, clearCreators, makeCreator } from '../js/state.js';
import { base58CheckEncode } from '../js/base58check.js';
import { PAST, FUTURE, domain, tzktDomains, objktHolders } from './lookup-stubs.mjs';

const GATEWAY = 'https://ipfs.filebase.io/ipfs/';
const short = a => a.slice(0, 6) + '…' + a.slice(-4);
const realFetch = globalThis.fetch;

// a fresh valid tz1 per call, because api.js caches objkt profiles by address
let seed = 0;
const wallet = () => { const b = new Uint8Array(23); b.set([6, 161, 159]); seed++; b[10] = seed >> 8; b[11] = seed & 255; b[22] = 7; return base58CheckEncode(b); };

let world;
function stub({ domains = [], holders = [], aliases = {}, fail = null } = {}) {
  world = { domains, holders, aliases, fail, calls: [] };
  globalThis.fetch = async (url, opts) => {
    url = String(url);
    world.calls.push(url);
    const ok = body => ({ ok: true, status: 200, json: async () => body });
    if (world.fail && world.fail(url)) return { ok: false, status: 503, json: async () => ({}) };
    if (url.includes('/v1/domains?')) return ok(tzktDomains(world.domains, url));
    if (url.includes('/v1/accounts/')) return ok({ numTransactions: 5, balance: 1e6, alias: world.aliases[url.split('/').pop()] });
    if (url.includes('data.objkt.com')) return ok(objktHolders(world.holders, opts.body));
    if (url.includes('teztree')) return ok({ handles: [] });
    return ok([]);
  };
}
afterEach(async () => { await new Promise(r => setTimeout(r, 5)); globalThis.fetch = realFetch; clearCreators(); });

async function add(input) {
  clearCreators();
  const c = typeof input === 'string' ? makeCreator(input) : creatorFromPinned(input);
  creators.push(c);
  await enrichCreator(c);
  return c;
}

/* ── expired .tez names ── */

test('an expired .tez name does not resolve, with or without a forward address', async () => {
  const a = await wallet();
  stub({ domains: [domain('gone.tez', { owner: a, expiration: PAST }), domain('bare.tez', { owner: a, address: null, expiration: PAST })] });
  for (const name of ['gone.tez', 'GONE.tez', 'bare.tez']) {
    const c = await add(name);
    assert.equal(c.addr, null, name);
    assert.equal(c._err, 'not found', name);
  }
});

test('a name that expires one second ago is expired and one that expires in an hour is live', async () => {
  const a = await wallet();
  stub({ domains: [
    domain('just.tez', { owner: a, expiration: new Date(Date.now() - 1000).toISOString() }),
    domain('soon.tez', { owner: a, expiration: new Date(Date.now() + 3600e3).toISOString() }),
  ] });
  assert.equal((await add('just.tez'))._err, 'not found');
  assert.equal((await add('soon.tez')).addr, a);
});

test('live names, subdomains and names with no expiration still resolve', async () => {
  const [a, b] = [await wallet(), await wallet()];
  stub({ domains: [
    domain('alice.tez', { owner: b, address: a }),
    domain('dev.hack.tez', { owner: a, address: null }),
    domain('forever.hack.tez', { owner: a, address: null, expiration: 'none' }),
    domain('null.hack.tez', { owner: a, expiration: null }),
    domain('buy.domains.tez', { owner: a, expiration: '9999-12-31T00:00:00Z' }),
  ] });
  for (const name of ['alice.tez', 'dev.hack.tez', 'forever.hack.tez', 'null.hack.tez', 'buy.domains.tez']) {
    const c = await add(name);
    assert.equal(c.addr, a, name);
    assert.equal(c._err, null, name);
  }
});

test('an expired domain is never shown as a wallet name or used for its avatar', async () => {
  const [a, b, c3] = [await wallet(), await wallet(), await wallet()];
  stub({
    aliases: { [b]: 'TzKT Name' },
    domains: [
      domain('old.tez', { owner: a, reverse: true, expiration: PAST, data: { 'openid:picture': 'ipfs://old' } }),
      domain('old2.tez', { owner: b, expiration: PAST }),
      domain('x.tez', { owner: c3, expiration: PAST }),
      domain('longer.hack.tez', { owner: c3, expiration: 'none' }),
    ],
  });
  const first = await add(a);
  assert.equal(first.name, short(a));
  assert.equal(first.avatar, 'https://avatar.objkt.com/v1/' + a);
  assert.equal((await add(b)).name, 'TzKT Name');
  assert.equal((await add(c3)).name, 'longer.hack.tez');
});

test('live domains hidden behind a full page of expired ones are still found', async () => {
  const a = await wallet();
  const domains = Array.from({ length: 100 }, (_, i) => domain(`old${i}.tez`, { owner: a, expiration: PAST }));
  domains.push(domain('alive.tez', { owner: a }));
  stub({ domains });
  assert.equal((await add(a)).name, 'alive.tez');
});

/* ── saved lists and drafts ── */

test('a saved recipient whose name expired keeps its address and shows no drift', async () => {
  const [saved, other] = [await wallet(), await wallet()];
  stub({ domains: [domain('moved.tez', { owner: other, expiration: PAST })] });
  const c = await add({ input: 'moved.tez', address: saved, name: 'Alice' });
  assert.equal(c.addr, saved);
  assert.equal(c._err, null);
  assert.equal(c._resolverDrift, undefined);
  assert.equal(c.name, 'Alice');
});

test('drift is still reported for a live name and for one with no expiration', async () => {
  const [saved, other] = [await wallet(), await wallet()];
  stub({ domains: [domain('live.tez', { owner: other }), domain('dev.hack.tez', { owner: other, address: null, expiration: 'none' })] });
  for (const input of ['live.tez', 'dev.hack.tez']) {
    const c = await add({ input, address: saved, name: input });
    assert.equal(c.addr, saved);
    assert.equal(c._resolverDrift, other);
    assert.equal(c.name, input);
  }
});

test('a saved label that is an expired .tez name is looked up again', async () => {
  const [a, b, c3] = [await wallet(), await wallet(), await wallet()];
  stub({
    aliases: { [b]: 'Fresh' },
    domains: [
      domain('gone.tez', { owner: a, expiration: PAST }),
      domain('stale.tez', { owner: b, expiration: PAST }),
      domain('kept.tez', { owner: c3 }),
      domain('k.tez', { owner: c3 }),
    ],
  });
  const typed = await add({ input: 'gone.tez', address: a, name: 'gone.tez' });
  assert.equal(typed.addr, a);
  assert.equal(typed.name, short(a));
  assert.equal((await add({ input: 'gone.tez', address: a })).name, short(a));
  assert.equal((await add({ input: b, address: b, name: 'stale.tez' })).name, 'Fresh');
  assert.equal((await add({ input: c3, address: c3, name: 'kept.tez' })).name, 'kept.tez');
  assert.equal((await add({ input: c3, address: c3, name: 'unknown.tez' })).name, 'unknown.tez');
});

test('an old saved row with no address does not resolve an expired name', async () => {
  const a = await wallet();
  stub({ domains: [domain('gone.tez', { owner: a, expiration: PAST })] });
  const c = await add({ input: 'gone.tez' });
  assert.equal(c.addr, null);
  assert.equal(c._err, 'not found');
});

/* ── primary name ── */

test('the primary name is found when another wallet owns the domain', async () => {
  const [a, owner] = [await wallet(), await wallet()];
  stub({ domains: [domain('a.tez', { owner: a }), domain('primary.tez', { owner, address: a, reverse: true })] });
  assert.equal((await add(a)).name, 'primary.tez');
});

test('the wallet\'s own primary name beats a domain it owns that is primary for someone else', async () => {
  const [a, b] = [await wallet(), await wallet()];
  stub({ domains: [domain('theirs.tez', { owner: a, address: b, reverse: true }), domain('mine.tez', { owner: b, address: a, reverse: true })] });
  assert.equal((await add(a)).name, 'mine.tez');
});

test('an expired primary name owned elsewhere is ignored, and a failed primary lookup keeps owned names', async () => {
  const [a, owner] = [await wallet(), await wallet()];
  const domains = [domain('primary.tez', { owner, address: a, reverse: true, expiration: PAST }), domain('own.tez', { owner: a })];
  stub({ domains });
  assert.equal((await add(a)).name, 'own.tez');
  domains[0].expiration = FUTURE;
  stub({ domains, fail: u => u.includes('reverse=true') });
  const c = await add(a);
  assert.equal(c.name, 'own.tez');
  assert.equal(c._err, null);
});

test('a primary name the wallet owns itself still supplies its name and avatar', async () => {
  const a = await wallet();
  stub({ domains: [domain('solo.tez', { owner: a, reverse: true, data: { 'openid:picture': 'ipfs://cid' } })] });
  const c = await add(a);
  assert.equal(c.name, 'solo.tez');
  assert.equal(c.avatar, GATEWAY + 'cid');
});

/* ── objkt search ── */

test('objkt search leaves out banned holders in the query and keeps null and other flags', async () => {
  const holders = [];
  for (let i = 0; i < 8; i++) holders.push({ address: await wallet(), alias: `a${i} zancan`, flag: 'banned' });
  holders.push({ address: await wallet(), alias: 'zancan', flag: 'none' });
  holders.push({ address: await wallet(), alias: 'zancan null', flag: null });
  holders.push({ address: await wallet(), alias: 'zancan other', flag: 'flagged' });
  stub({ holders });
  const rows = await searchSources('zancan').find(s => s.src === 'objkt').p;
  assert.deepEqual(rows.map(r => r.name), ['zancan', 'zancan null', 'zancan other']);
});

/* ── IPFS gateway ── */

test('ipfs avatars load through the replacement gateway', async () => {
  assert.equal(ipfsURL('ipfs://Qm123/a.png'), GATEWAY + 'Qm123/a.png');
  assert.equal(ipfsURL('https://example.com/a.png'), 'https://example.com/a.png');
  assert.equal(ipfsURL(''), null);
  assert.equal(currentAvatar('https://ipfs.io/ipfs/Qm123'), GATEWAY + 'Qm123');
  assert.equal(currentAvatar(null), null);
  const [a, b] = [await wallet(), await wallet()];
  stub({ holders: [{ address: a, alias: 'A', logo: 'ipfs://logo', flag: 'none' }] });
  assert.equal((await add(a)).avatar, GATEWAY + 'logo');
  assert.equal((await add({ input: b, address: b, name: 'B', avatar: 'https://ipfs.io/ipfs/saved' })).avatar, GATEWAY + 'saved');
});
