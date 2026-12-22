import test from 'node:test';
import assert from 'node:assert/strict';
import { makeCreator, makeEvmCreator, looksLikeEvm, evmRefusal } from '../js/state.js';
import { shareToken } from '../js/token.js';

const GOOD = '0xd8dA6BF26964aF9D7eEd9e03E53415D37aA96045';
const LOWER = GOOD.toLowerCase();

test('makeCreator accepts a 0x address and produces an evm creator in EIP-55 form', () => {
  const c = makeCreator(LOWER);
  assert.equal(c.kind, 'evm');
  assert.equal(c.addr, GOOD);
  assert.equal(c.id, LOWER);
  assert.equal(c.name, '0xd8dA…6045');
  assert.equal(c._loading, false);
  assert.equal(c.checksummed, false);          // pasted in one case: no checksum to verify
  assert.equal(makeCreator(GOOD).checksummed, true);
});

test('a wrong checksum, a missing 0x and the zero address are refused, with a reason', () => {
  const wrong = GOOD.replace('d8dA', 'D8dA');
  for (const bad of [wrong, GOOD.slice(2), '0x' + '0'.repeat(40)]) {
    assert.equal(makeCreator(bad), null, bad);
    assert.ok(looksLikeEvm(bad), bad);
    assert.ok(evmRefusal(bad).length > 5, bad);
  }
  assert.match(evmRefusal(wrong), /checksum/);
  assert.match(evmRefusal(GOOD.slice(2)), /0x prefix/);
  assert.match(evmRefusal('0x' + '0'.repeat(40)), /zero address/);
});

test('the same address in different cases is one creator (the id is lowercase)', () => {
  assert.equal(makeCreator(GOOD).id, makeCreator(LOWER).id);
  assert.equal(makeCreator(LOWER).id, makeCreator('0x' + GOOD.slice(2).toUpperCase()).id);
});

test('a TTCrowd slug that starts with 0x is NOT taken for an address attempt', () => {
  for (const slug of ['0xdao', '0xmusic', '0x', '0x123', '0xabcdef1']) {
    assert.equal(looksLikeEvm(slug), false, slug);
    assert.equal(makeCreator(slug), null, slug);
  }
  assert.equal(looksLikeEvm('0xabcdef12'), true);   // 8 hex digits is the line
});

test('tz addresses and .tez names still work and are kind tz', () => {
  const t = makeCreator('tz1burnburnburnburnburnburnburjAYjjX');
  assert.equal(t.kind, 'tz');
  assert.equal(makeCreator('alice.tez').kind, 'tz');
  assert.equal(makeCreator('not an address'), null);
  assert.equal(makeCreator('KT18oDJJKXMKhfE1bSuAPGp92pYcwVDiqsPw').kind, 'tz');
});

test('makeEvmCreator returns { error } for a refusal, not a throw', () => {
  assert.deepEqual(Object.keys(makeEvmCreator('nope')), ['error']);
  assert.deepEqual(Object.keys(makeEvmCreator(GOOD)), ['creator']);
});

test('shareToken for a 0x is the EIP-55 address, which round-trips through makeCreator', () => {
  const c = makeCreator(LOWER);
  const tok = shareToken(c);
  assert.equal(tok, GOOD);
  const again = makeCreator(tok);
  assert.equal(again.addr, c.addr);
  assert.equal(again.checksummed, true);       // the saved token is now checksummed, so it is re-verified on load
});

test('a tz creator\'s share token is unchanged (campaign slug, then .tez, then wallet)', () => {
  const t = makeCreator('alice.tez');
  assert.equal(shareToken(t), 'alice.tez');
  const w = makeCreator('tz1burnburnburnburnburnburnburjAYjjX'); w.addr = 'tz1burnburnburnburnburnburnburjAYjjX';
  assert.equal(shareToken(w), 'tz1burnburnburnburnburnburnburjAYjjX');
  const s = makeCreator('tz1burnburnburnburnburnburnburjAYjjX'); s._slug = 'my-campaign';
  assert.equal(shareToken(s), 'my-campaign');
});
