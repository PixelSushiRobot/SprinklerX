import test from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { parsePotMutez, splitAmounts, weightsFromPercent } from '../js/plan.js';

const rnd = n => Math.floor(Math.random() * n);
const randBig = max => BigInt('0x' + randomBytes(8).toString('hex')) % max;

test('parsePotMutez: plain decimals only, exact', () => {
  assert.equal(parsePotMutez('90').mutez, 90_000_000n);
  assert.equal(parsePotMutez('1.5').mutez, 1_500_000n);
  assert.equal(parsePotMutez('0.000001').mutez, 1n);
  assert.equal(parsePotMutez(' 12 ').mutez, 12_000_000n);
  assert.equal(parsePotMutez('1234567.123456').mutez, 1_234_567_123_456n);
  for (const bad of ['', '0', '0.000000', '-1', '1e2', '0.0000001', 'abc', '1,5', '1.', '.5', null, undefined]) {
    assert.ok(parsePotMutez(bad).error, String(bad));
  }
});

test('splitAmounts: small hand-checked cases', () => {
  assert.deepEqual(splitAmounts(10n, [1n, 1n, 1n]), [3n, 3n, 4n]);
  assert.deepEqual(splitAmounts(100n, [1n]), [100n]);
  assert.deepEqual(splitAmounts(0n, [1n, 2n]), [0n, 0n]);
  assert.deepEqual(splitAmounts(7n, [1n, 1n]), [3n, 4n]);
});

test('splitAmounts: sums to the pot, never negative, within 1 mutez of ideal (5000 random cases)', () => {
  for (let i = 0; i < 5000; i++) {
    const n = 1 + rnd(100);
    const weights = Array.from({ length: n }, () => 1n + randBig(10n ** BigInt(1 + rnd(12))));
    const pot = i % 7 === 0 ? BigInt(rnd(200)) : randBig(10n ** BigInt(1 + rnd(16)));
    const out = splitAmounts(pot, weights);
    assert.equal(out.length, n);
    assert.equal(out.reduce((a, b) => a + b, 0n), pot, 'sum');
    const W = weights.reduce((a, b) => a + b, 0n);
    out.forEach((a, k) => {
      assert.ok(a >= 0n, 'non-negative');
      // |a - pot*w/W| < 1  <=>  |a*W - pot*w| < W, checked in exact integers
      const diff = a * W - pot * weights[k];
      assert.ok((diff < 0n ? -diff : diff) < W, `share ${k} is more than 1 mutez from ideal`);
    });
  }
});

test('splitAmounts: huge pots stay exact (BigInt, no float)', () => {
  const pot = 2n ** 63n - 1n;
  const out = splitAmounts(pot, Array.from({ length: 100 }, (_, i) => BigInt(i + 1)));
  assert.equal(out.reduce((a, b) => a + b, 0n), pot);
});

test('splitAmounts: refuses bad input', () => {
  assert.throws(() => splitAmounts(-1n, [1n]), TypeError);
  assert.throws(() => splitAmounts(10, [1n]), TypeError);
  assert.throws(() => splitAmounts(10n, [0n]), TypeError);
  assert.throws(() => splitAmounts(10n, [1]), TypeError);
  assert.deepEqual(splitAmounts(10n, []), []);
});

test('weightsFromPercent: positive BigInts that keep the ratio and never vanish', () => {
  assert.deepEqual(weightsFromPercent([50, 25, 25]), [50_000_000n, 25_000_000n, 25_000_000n]);
  assert.deepEqual(weightsFromPercent([0, 0.0000001]), [1n, 1n]);
});
