import test from 'node:test';
import assert from 'node:assert/strict';
import { rewriteKukaiUrl } from '../js/kukai-link.js';

const TO = 'https://previewnet.tezosx.kukai.app';

test('rewrites exactly the mainnet Kukai origin, keeping the path, query and fragment', () => {
  assert.equal(rewriteKukaiUrl('https://wallet.kukai.app', TO), TO);
  assert.equal(rewriteKukaiUrl('https://wallet.kukai.app/', TO), TO + '/');
  assert.equal(rewriteKukaiUrl('https://wallet.kukai.app?type=tzip10&data=abc', TO), TO + '?type=tzip10&data=abc');
  assert.equal(rewriteKukaiUrl('https://wallet.kukai.app/wc?uri=wc%3Aabc', TO), TO + '/wc?uri=wc%3Aabc');
  assert.equal(rewriteKukaiUrl('https://wallet.kukai.app#frag', TO), TO + '#frag');
});

test('leaves every other URL alone, including look-alikes of the Kukai host', () => {
  for (const u of [
    'https://wallet.kukai.app.evil.example/', 'https://wallet.kukai.appx', 'https://evil.example/https://wallet.kukai.app',
    'http://wallet.kukai.app', 'https://shadownet.kukai.app', 'https://previewnet.tezosx.kukai.app', 'https://kukai.app',
    'https://wallet.kukai.app@evil.example/', 'https://wallet.kukai.app.', '', 'about:blank', 'tezos://?type=tzip10',
  ]) assert.equal(rewriteKukaiUrl(u, TO), u, u);
});

test('does nothing when there is no target, and never throws on non-strings', () => {
  assert.equal(rewriteKukaiUrl('https://wallet.kukai.app?x=1', null), 'https://wallet.kukai.app?x=1');
  assert.equal(rewriteKukaiUrl('https://wallet.kukai.app?x=1', ''), 'https://wallet.kukai.app?x=1');
  for (const v of [undefined, null, 5, {}, ['https://wallet.kukai.app']]) assert.equal(rewriteKukaiUrl(v, TO), v);
});

test('the replacement is the fixed target, never something taken from the URL', () => {
  const out = rewriteKukaiUrl('https://wallet.kukai.app?redirect=https://evil.example', TO);
  assert.ok(out.startsWith(TO + '?'));
  assert.ok(!out.startsWith('https://evil.example'));
});
