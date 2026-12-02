import test from 'node:test';
import assert from 'node:assert/strict';
import { pickProfile, cleanName, safeAvatar } from '../js/evmprofile.js';

const VB = '0xd8da6bf26964af9d7eed9e03e53415d37aa96045';
/* the real response shape for vitalik's address (api.web3.bio/ns/<address>, 2 Dec 2026), trimmed */
export const REAL = [
  { address: VB, identity: 'vitalik.eth', platform: 'ens', displayName: 'vitalik.eth', avatar: 'https://euc.li/vitalik.eth' },
  { address: VB, identity: 'vitalik.lens', platform: 'lens', displayName: 'Vitalik Buterin', avatar: 'https://ik.imagekit.io/lens/x.png' },
  // a Basename and a Farcaster account that merely LINK to the address: their own address is different
  { address: '0x40e82a6269e6a98b852c8ebc5dcdc4f352dca6b7', identity: 'vb62831.base.eth', platform: 'basenames', displayName: 'vb62831.base.eth', avatar: null },
  { address: '0x96b6bb2bd2eba3b4fbefd7dbac448ad7b6cbf279', identity: 'vitalik.eth', platform: 'farcaster', displayName: 'Vitalik Buterin', avatar: 'https://media.firefly.land/a.png' },
];

test('picks the ENS entry whose own address matches, over the others', () => {
  assert.deepEqual(pickProfile(REAL, VB), { name: 'vitalik.eth', avatar: 'https://euc.li/vitalik.eth', source: 'ens' });
});

test('an entry with a different address is never used, even if it is the only one', () => {
  assert.equal(pickProfile(REAL.filter(e => e.address !== VB), VB), null);
  assert.equal(pickProfile([REAL[3]], VB), null);              // the Farcaster account with the same name
  assert.equal(pickProfile([REAL[2]], '0x40e82a6269e6a98b852c8ebc5dcdc4f352dca6b7').name, 'vb62831.base.eth');   // its own address is fine
});

test('the address match ignores case, and an unknown platform or a bare "ethereum" entry is ignored', () => {
  assert.equal(pickProfile(REAL, VB.toUpperCase().replace('0X', '0x')).name, 'vitalik.eth');
  assert.equal(pickProfile([{ address: VB, identity: VB, platform: 'ethereum' }], VB), null);
  assert.equal(pickProfile([{ address: VB, identity: 'x', platform: 'someother', displayName: 'x' }], VB), null);
});

test('falls through the priority order when a better entry has no name', () => {
  const e = [{ address: VB, platform: 'ens', displayName: '', identity: '' }, { address: VB, platform: 'lens', displayName: 'Lens Name', identity: 'x.lens', avatar: null }];
  assert.equal(pickProfile(e, VB).name, 'Lens Name');
  assert.equal(pickProfile(e, VB).avatar, null);
});

test('garbage input gives null and never throws', () => {
  for (const x of [null, undefined, {}, 'x', 5, [null], [undefined], [5], [{}], [{ address: 5, platform: 'ens' }]]) assert.equal(pickProfile(x, VB), null);
  assert.equal(pickProfile(REAL, null), null);
  assert.equal(pickProfile(REAL, undefined), null);
});

test('cleanName removes characters that reorder or hide text, collapses space, and caps the length', () => {
  assert.equal(cleanName('vit\u202Ealik.eth'), 'vitalik.eth');                    // right-to-left override
  assert.equal(cleanName('a\u200Bb\u200Dc\u2066d\u2069'), 'abcd');                // zero-width, isolates
  assert.equal(cleanName('  two   words\n\t'), 'two words');
  assert.equal(cleanName('x\u0000y\u001fz\u007f'), 'xyz');
  assert.equal(cleanName('\ufeffname'), 'name');
  assert.equal(cleanName('a'.repeat(200)).length, 40);
  assert.equal(cleanName(null), ''); assert.equal(cleanName(undefined), '');
  assert.equal(cleanName('<img src=x onerror=alert(1)>'), '<img src=x onerror=alert(1)>');   // not stripped: it is ESCAPED where drawn
});

test('safeAvatar allows https only, and nothing that could break out of an attribute', () => {
  assert.equal(safeAvatar('https://euc.li/vitalik.eth'), 'https://euc.li/vitalik.eth');
  for (const bad of ['http://x.com/a.png', 'javascript:alert(1)', 'data:image/png;base64,AAAA', '//x.com/a', 'https://x.com/a b', 'https://x.com/a"onerror="x', "https://x.com/a'x", 'https://x.com/<a>', '', null, undefined, 5, 'https://' + 'a'.repeat(600)]) {
    assert.equal(safeAvatar(bad), null, String(bad).slice(0, 40));
  }
});
