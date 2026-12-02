import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

/* overlay.js touches the page when it loads, so its share strings can't be imported here. They are
   read out of the source instead and evaluated alone: a regression in the wording or the length
   still fails, and the test needs no browser. */
const src = fs.readFileSync(new URL('../js/overlay.js', import.meta.url), 'utf8');
const grab = name => {
  const m = new RegExp('const ' + name + ' = ([^\\n]+);').exec(src);
  assert.ok(m, name + ' not found in overlay.js');
  return (0, eval)('(' + m[1] + ')');
};
const shareTextForX = grab('shareTextForX');
const shareTextFor = grab('shareTextFor');

test('a Tezos X post says testnet, says recipients, and never calls a 0x a creator', () => {
  for (const [n, evm] of [[1, false], [1, true], [2, true], [12, true], [100, true]]) {
    const t = shareTextForX(n, evm);
    assert.match(t, /Tezos X testnet/);
    assert.match(t, new RegExp('^' + n + ' recipient'));
    assert.doesNotMatch(t, /creator/);
    if (evm) assert.match(t, /0x/);
  }
});

test('a Tezos X post is short enough for every platform with room for the ?to= link', () => {
  // postText() keeps the full link only if text + "\n" + link fits: Bluesky 300 chars, Farcaster 320 bytes.
  // 100 recipients is the longest this text gets; an X link counts as 23 characters.
  const longest = shareTextForX(100, true);
  assert.ok([...longest].length < 100, 'text is ' + [...longest].length + ' characters');
  assert.ok(new TextEncoder().encode(longest).length < 140);
});

test('the original post text for an all-tz send is unchanged', () => {
  assert.equal(shareTextFor(1), '1 creator. 1 pot. zero spreadsheets. 🌱');
  assert.equal(shareTextFor(9), '9 creators. 1 pot. zero spreadsheets. 🌱');
});

test('the card line with the testnet note fits the 1080px card', () => {
  // garden.js draws the pot line at x=68 in a 22px monospace font. Monospace glyphs are about 0.6 em wide,
  // and the card is 1080 wide with a 66px margin on the right.
  const longestPot = '999999999.999999';
  const line = 'WATERED WITH ' + longestPot + ' XTZ ON TEZOS X TESTNET';
  const width = line.length * 22 * 0.6 + 68;
  assert.ok(width < 1080 - 66, line.length + ' chars is about ' + Math.round(width) + 'px');
  const g = fs.readFileSync(new URL('../js/garden.js', import.meta.url), 'utf8');
  assert.match(g, /ON TEZOS X TESTNET|cardNote/);
});
