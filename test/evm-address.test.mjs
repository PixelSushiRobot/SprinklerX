import test from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { getAddress } from 'ethers';
import { checkEvmAddress, toChecksumAddress, isEvmAddress, ZERO_ADDRESS } from '../js/evm-address.js';

// the EIP-55 specification's own test vectors
const EIP55 = [
  '0x5aAeb6053F3E94C9b9A09f33669435E7Ef1BeAed',
  '0xfB6916095ca1df60bB79Ce92cE3Ea74c37c5d359',
  '0xdbF03B407c01E7cD3CBea99509d93f8DDDC8C6FB',
  '0xD1220A0cf47c7B9Be7A2E6BA89F429762e7b9aDb',
  '0x52908400098527886E0F7030069857D2E4169EE7',
  '0x8617E340B3D01FA5F11F306F4090FD50E238070D',
  '0xde709f2102306220921060314715629080e2fb77',
  '0x27b1fdb04752bbc536007a920d24acb045561c26',
];

test('toChecksumAddress reproduces every EIP-55 specification vector', () => {
  for (const a of EIP55) assert.equal(toChecksumAddress(a.toLowerCase()), a, a);
});

test('accepts the checksummed vectors as checksummed (all-caps and all-lowercase ones as unverifiable)', () => {
  for (const a of EIP55) {
    const r = checkEvmAddress(a);
    assert.equal(r.ok, true, a);
    assert.equal(r.address, toChecksumAddress(a));
    const body = a.slice(2);
    assert.equal(r.checksummed, body !== body.toLowerCase() && body !== body.toUpperCase(), a);
  }
});

test('agrees with ethers on 3000 random addresses, in checksum, lowercase and uppercase', () => {
  for (let i = 0; i < 3000; i++) {
    const raw = '0x' + randomBytes(20).toString('hex');
    const want = getAddress(raw);
    assert.equal(toChecksumAddress(raw), want);
    assert.deepEqual(checkEvmAddress(want), { ok: true, address: want, checksummed: want.slice(2) !== want.slice(2).toLowerCase() && want.slice(2) !== want.slice(2).toUpperCase() });
    assert.deepEqual(checkEvmAddress(raw), { ok: true, address: want, checksummed: false });
    assert.deepEqual(checkEvmAddress('0x' + raw.slice(2).toUpperCase()), { ok: true, address: want, checksummed: false });
  }
});

test('flipping the case of one letter of a checksummed address is rejected as a typo', () => {
  let flipped = 0;
  for (let i = 0; i < 500; i++) {
    const good = getAddress('0x' + randomBytes(20).toString('hex'));
    const idx = [...good.slice(2)].findIndex(c => /[a-f]/i.test(c));
    if (idx < 0) continue;
    const j = idx + 2;
    const flip = c => (c === c.toLowerCase() ? c.toUpperCase() : c.toLowerCase());
    const bad = good.slice(0, j) + flip(good[j]) + good.slice(j + 1);
    const r = checkEvmAddress(bad);
    // flipping a letter in an address that was all-lowercase/uppercase becomes unchecksummed text: skip those
    const body = bad.slice(2);
    if (body === body.toLowerCase() || body === body.toUpperCase()) continue;
    flipped++;
    assert.equal(r.ok, false, bad);
    assert.match(r.reason, /checksum/);
  }
  assert.ok(flipped > 300, 'enough cases exercised: ' + flipped);
});

test('rejects what the chain would have accepted', () => {
  const hex = 'd8da6bf26964af9d7eed9e03e53415d37aa96045';
  assert.deepEqual(checkEvmAddress(hex), { ok: false, reason: 'missing 0x prefix' });
  assert.equal(checkEvmAddress(ZERO_ADDRESS).ok, false);
  assert.match(checkEvmAddress(ZERO_ADDRESS).reason, /zero address/);
  assert.equal(checkEvmAddress('0X' + hex).ok, false);
  // wrong checksum: the probe showed the gateway pays this one
  assert.equal(checkEvmAddress('0xd8DA6BF26964aF9D7eEd9e03E53415D37aA96045'.replace('d8DA', 'D8dA')).ok, false);
});

test('rejects malformed input', () => {
  const hex = 'd8da6bf26964af9d7eed9e03e53415d37aa96045';
  for (const bad of ['', '0x', '0x' + hex.slice(1), '0x' + hex + '0', '0x' + hex.slice(0, 39) + 'g', '0x' + hex + ' x', 'tz1burnburnburnburnburnburnburjAYjjX', 'KT18oDJJKXMKhfE1bSuAPGp92pYcwVDiqsPw', 'alice.tez', null, undefined, 42, {}]) {
    assert.equal(checkEvmAddress(bad).ok, false, String(bad));
  }
});

test('trims surrounding whitespace, since a paste often carries it', () => {
  const a = getAddress('0x' + randomBytes(20).toString('hex'));
  assert.equal(checkEvmAddress('  ' + a + '\n').address, a);
});

test('isEvmAddress is a boolean view of checkEvmAddress', () => {
  assert.equal(isEvmAddress(EIP55[0]), true);
  assert.equal(isEvmAddress('nope'), false);
});
