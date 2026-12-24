import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { NETS, tezosxNet, setTezosxKey } from '../js/config.js';

/* overlay.js touches the page when it loads, so its share strings can't be imported here. They are
   read out of the source instead and evaluated alone: a regression in the wording or the length
   still fails, and the test needs no browser. The only name they use from outside is tezosxNet
   (22 Dec 2026: the post names the chosen Tezos X network), passed in here from js/config.js. */
const src = fs.readFileSync(new URL('../js/overlay.js', import.meta.url), 'utf8');
const grab = name => {
  const m = new RegExp('const ' + name + ' = ([^\\n]+);').exec(src);
  assert.ok(m, name + ' not found in overlay.js');
  return new Function('tezosxNet', 'return (' + m[1] + ');')(tezosxNet);
};
const shareTextForX = grab('shareTextForX');
const shareTextFor = grab('shareTextFor');

test('a Tezos X post names Tezos X Previewnet and calls everyone a creator (owner, 19–20 Dec 2026)', () => {
  for (const [n, evm] of [[1, false], [1, true], [2, true], [12, true], [100, true]]) {
    const t = shareTextForX(n, evm);
    assert.match(t, /on Tezos X Previewnet\. 🌱$/);
    assert.match(t, new RegExp('^' + n + ' creator'));
    assert.doesNotMatch(t, /recipient/);
    assert.doesNotMatch(t, /0x/);   // the kind of creator is "EVM", not the address prefix (owner, 20 Dec 2026)
    if (evm) assert.match(t, /, Tezos and EVM, /); else assert.doesNotMatch(t, /EVM/);
  }
});

test('a Tezos X post is short enough for every platform with room for the ?to= link', () => {
  // postText() keeps the full link only if text + "\n" + link fits: Bluesky 300 chars, Farcaster 320 bytes.
  // 100 recipients is the longest this text gets; an X link counts as 23 characters.
  const longest = shareTextForX(100, true);
  assert.ok([...longest].length < 100, 'text is ' + [...longest].length + ' characters');
  assert.ok(new TextEncoder().encode(longest).length < 140);
});

test('a post sent on Etherlink Shadownet names it, and stays as short (22 Dec 2026)', () => {
  try {
    setTezosxKey('etherlink-shadownet');
    assert.equal(shareTextForX(2, true), '2 creators, Tezos and EVM, one pot, on Etherlink Shadownet. 🌱');
    const longest = shareTextForX(100, true);
    assert.ok([...longest].length < 100, 'text is ' + [...longest].length + ' characters');
  } finally { setTezosxKey('previewnet'); }
});

test('a Tezos X post on mainnet names no network, like an L1 mainnet post (24 Dec 2026)', () => {
  // the prepared Etherlink entry cannot be picked (it is switched off), so read the text with it passed in directly
  const m = new RegExp('const shareTextForX = ([^\\n]+);').exec(src);
  const onMain = new Function('tezosxNet', 'return (' + m[1] + ');')(() => NETS.etherlink);
  assert.equal(onMain(2, true), '2 creators, Tezos and EVM, one pot. 🌱');
  assert.equal(onMain(1, false), '1 creator, one pot. 🌱');
  assert.doesNotMatch(onMain(100, true), /Etherlink|test|net/i);
});

test('the original post text for an all-tz send is unchanged', () => {
  assert.equal(shareTextFor(1), '1 creator. 1 pot. zero spreadsheets. 🌱');
  assert.equal(shareTextFor(9), '9 creators. 1 pot. zero spreadsheets. 🌱');
});

test('an L1 post on a test network names it, and stays short', () => {
  const shareTextForTest = grab('shareTextForTest');
  assert.equal(shareTextForTest(1, 'Shadownet'), '1 creator, one pot, on Shadownet. 🌱');
  assert.equal(shareTextForTest(9, 'Shadownet'), '9 creators, one pot, on Shadownet. 🌱');
  assert.ok([...shareTextForTest(100, 'Shadownet')].length < 100);
});

test('the card names the test network on every route, and nothing on mainnet (owner, 19 Dec 2026)', () => {
  const o = fs.readFileSync(new URL('../js/overlay.js', import.meta.url), 'utf8');
  // the Tezos X card names the chosen test network (it said PREVIEWNET even on Etherlink Shadownet until 24 Dec), and nothing on mainnet
  assert.match(o, /renderGarden\(formatMutez\(plan\.potMutez\), tezosxNet\(\)\.testnet \? 'ON ' \+ tezosxNet\(\)\.label\.toUpperCase\(\) : ''\)/);
  assert.doesNotMatch(o, /'ON TEZOS X PREVIEWNET'/);
  assert.match(o, /renderGarden\(potText, testNet \? 'ON ' \+ testNet\.toUpperCase\(\) : ''\)/);
});

test('the longest card lines with a network note fit the 1080px card', () => {
  for (const note of ['ON TEZOS X PREVIEWNET', 'ON ETHERLINK SHADOWNET', 'ON SHADOWNET']) {
    const line = 'WATERED WITH 999999999.999999 XTZ ' + note;
    assert.ok(line.length * 22 * 0.6 + 68 < 1080 - 66, line + ': ' + line.length + ' chars');
  }
});
