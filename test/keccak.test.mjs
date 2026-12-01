import test from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { keccak256 as ethersKeccak, hexlify } from 'ethers';
import { keccak256, keccak256Hex, bytesToHex } from '../js/keccak.js';

const enc = s => new TextEncoder().encode(s);

test('published vectors (Keccak-256, not NIST SHA3-256)', () => {
  assert.equal(keccak256Hex(new Uint8Array(0)), 'c5d2460186f7233c927e7db2dcc703c0e500b653ca82273b7bfad8045d85a470');
  assert.equal(keccak256Hex('abc'), '4e03657aea45a94fc7d47ba826c8d667c0d1e6e33a64a036ec44f58fa12d6c45');
  assert.equal(keccak256Hex('hello'), '1c8aff950685c2ed4bc3174f3472287b56d9517b9c948127319a09a7a36deac8');
  assert.equal(keccak256Hex('The quick brown fox jumps over the lazy dog'), '4d741b6f1eb29cb2a9b9911c82f56fa8d73b04959d3d9d222895df6c0b28aa15');
});

test('matches ethers on every length around the 136-byte block boundary', () => {
  for (let n = 0; n <= 300; n++) {
    const data = randomBytes(n);
    assert.equal(bytesToHex(keccak256(data)), ethersKeccak(data).slice(2), `length ${n}`);
  }
});

test('matches ethers on 2000 random inputs of random length', () => {
  for (let i = 0; i < 2000; i++) {
    const data = randomBytes(Math.floor(Math.random() * 400));
    assert.equal(bytesToHex(keccak256(data)), ethersKeccak(data).slice(2));
  }
});

test('hashes an address-sized input (40 bytes), the only thing the app needs', () => {
  const hex = 'd8da6bf26964af9d7eed9e03e53415d37aa96045';
  assert.equal(keccak256Hex(enc(hex)), ethersKeccak(enc(hex)).slice(2));
});

test('rejects non-byte input', () => {
  assert.throws(() => keccak256('abc'), TypeError);
  assert.throws(() => keccak256([1, 2, 3]), TypeError);
});
