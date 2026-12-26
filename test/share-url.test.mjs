import './install-dom.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { isShareOpHash } from '../js/oplink.js';
import { shareURL, setShareOpHash, clearShareOpHash } from '../js/grid.js';
import { creators, clearCreators } from '../js/state.js';
import { creatorFromPinned } from '../js/pinned.js';

const OP = 'ooZbr31yfEfXrejpDUMbsy9qQGXqX82G7Hrhu2FQSGYx1x9Y7Yy';
const TZ = 'tz1burnburnburnburnburnburnburjAYjjX';

test('?op= links use a transaction or operation hash, shorter than long ?to= lists', () => {
  assert.ok(isShareOpHash(OP));
  const url = 'https://example.test/?op=' + encodeURIComponent(OP);
  assert.ok(url.length < 120);
});

test('after a sprinkle the share link is ?op=, not the ?to= garden list', () => {
  clearCreators();
  clearShareOpHash();
  creators.push(creatorFromPinned({ input: TZ, address: TZ, name: 'burn' }));
  assert.match(shareURL(), /\?to=/);
  assert.doesNotMatch(shareURL(), /\?op=/);

  setShareOpHash(OP);
  const url = shareURL();
  assert.match(url, /\?op=/);
  assert.ok(url.includes(OP), url);
  assert.doesNotMatch(url, /\?to=/);

  clearShareOpHash();
  clearCreators();
});
