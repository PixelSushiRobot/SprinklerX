import test from 'node:test';
import assert from 'node:assert/strict';
import { isShareOpHash } from '../js/oplink.js';

test('?op= links use a transaction or operation hash, shorter than long ?to= lists', () => {
  const op = 'ooZbr31yfEfXrejpDUMbsy9qQGXqX82G7Hrhu2FQSGYx1x9Y7Yy';
  assert.ok(isShareOpHash(op));
  const url = 'https://example.test/?op=' + encodeURIComponent(op);
  assert.ok(url.length < 120);
});