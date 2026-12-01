/* Keccak-256 — the original Keccak padding that Ethereum uses (0x01), NOT NIST SHA3-256
   (0x06). The browser has no keccak, and the only thing this app needs it for is the
   EIP-55 checksum of a pasted 0x address (js/evm-address.js), which hashes 40 bytes. So
   this is a small BigInt implementation: no dependency to pin or load, and fast enough
   for that. It is not meant for bulk hashing.

   It is checked in test/keccak.test.mjs against published vectors and against ethers'
   keccak256 on thousands of random inputs, including the rate-boundary lengths. */

const MASK = (1n << 64n) - 1n;
const RATE = 136;   // bytes per block for a 256-bit output (1600 - 2*256 bits)

const rotl = (x, n) => (n === 0 ? x : ((x << BigInt(n)) | (x >> BigInt(64 - n))) & MASK);

// round constants, from the specification's degree-8 LFSR
const RC = (() => {
  const out = [];
  let r = 1;
  for (let i = 0; i < 24; i++) {
    let rc = 0n;
    for (let j = 0; j < 7; j++) {
      const bit = r & 1;
      r = r & 0x80 ? ((r << 1) ^ 0x71) & 0xff : (r << 1) & 0xff;
      if (bit) rc ^= 1n << BigInt((1 << j) - 1);
    }
    out.push(rc);
  }
  return out;
})();

// rotation offsets for lane (x, y), stored at index x + 5*y
const ROT = (() => {
  const r = new Array(25).fill(0);
  let x = 1, y = 0;
  for (let t = 0; t < 24; t++) {
    r[x + 5 * y] = (((t + 1) * (t + 2)) / 2) % 64;
    [x, y] = [y, (2 * x + 3 * y) % 5];
  }
  return r;
})();

function permute(a) {
  const c = new Array(5), b = new Array(25);
  for (let round = 0; round < 24; round++) {
    // theta
    for (let x = 0; x < 5; x++) c[x] = a[x] ^ a[x + 5] ^ a[x + 10] ^ a[x + 15] ^ a[x + 20];
    for (let x = 0; x < 5; x++) {
      const d = c[(x + 4) % 5] ^ rotl(c[(x + 1) % 5], 1);
      for (let y = 0; y < 5; y++) a[x + 5 * y] ^= d;
    }
    // rho and pi
    for (let x = 0; x < 5; x++) for (let y = 0; y < 5; y++) b[y + 5 * ((2 * x + 3 * y) % 5)] = rotl(a[x + 5 * y], ROT[x + 5 * y]);
    // chi
    for (let y = 0; y < 5; y++) for (let x = 0; x < 5; x++) a[x + 5 * y] = b[x + 5 * y] ^ ((~b[((x + 1) % 5) + 5 * y] & MASK) & b[((x + 2) % 5) + 5 * y]);
    // iota
    a[0] ^= RC[round];
  }
}

/* data: Uint8Array -> Uint8Array(32) */
export function keccak256(data) {
  if (!(data instanceof Uint8Array)) throw new TypeError('keccak256 takes a Uint8Array');
  const padded = new Uint8Array(Math.ceil((data.length + 1) / RATE) * RATE);
  padded.set(data);
  padded[data.length] ^= 0x01;
  padded[padded.length - 1] ^= 0x80;

  const a = new Array(25).fill(0n);
  for (let off = 0; off < padded.length; off += RATE) {
    for (let i = 0; i < RATE / 8; i++) {
      let lane = 0n;
      for (let k = 7; k >= 0; k--) lane = (lane << 8n) | BigInt(padded[off + 8 * i + k]);
      a[i] ^= lane;
    }
    permute(a);
  }
  const out = new Uint8Array(32);
  for (let i = 0; i < 4; i++) {
    let lane = a[i];
    for (let k = 0; k < 8; k++) { out[8 * i + k] = Number(lane & 0xffn); lane >>= 8n; }
  }
  return out;
}

export const bytesToHex = bytes => Array.from(bytes, b => b.toString(16).padStart(2, '0')).join('');
export const keccak256Hex = data => bytesToHex(keccak256(typeof data === 'string' ? new TextEncoder().encode(data) : data));
