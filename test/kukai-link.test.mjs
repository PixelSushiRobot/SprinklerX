import test from 'node:test';
import assert from 'node:assert/strict';
import { kukaiRewrite, installKukaiLink, setKukaiLink } from '../js/kukai-link.js';

const TO = 'https://previewnet.tezosx.kukai.app';

test('rewrites only the exact mainnet Kukai web host, keeping path, query and fragment', () => {
  assert.equal(kukaiRewrite('https://wallet.kukai.app?type=tzip10&data=abc', TO), TO + '?type=tzip10&data=abc');
  assert.equal(kukaiRewrite('https://wallet.kukai.app', TO), TO);
  assert.equal(kukaiRewrite('https://wallet.kukai.app/x#y', TO), TO + '/x#y');
  assert.equal(kukaiRewrite('https://wallet.kukai.app#y', TO), TO + '#y');
  assert.equal(kukaiRewrite('https://previewnet.kukai.app/?type=tzip10&data=abc', TO), TO + '/?type=tzip10&data=abc');
  assert.equal(kukaiRewrite('https://tezosx-previewnet.kukai.app', TO), TO);
  assert.equal(kukaiRewrite(TO + '?data=1', TO), TO + '?data=1');
});

test('leaves look-alike and other hosts alone', () => {
  for (const u of ['https://wallet.kukai.app.evil.com?data=1', 'https://wallet.kukai.appx', 'http://wallet.kukai.app',
    'https://shadownet.kukai.app?type=tzip10', 'https://evil.com/?https://wallet.kukai.app', 'tezos://?data=1'])
    assert.equal(kukaiRewrite(u, TO), u);
  assert.equal(kukaiRewrite(undefined, TO), undefined);
});

test('window.open and link clicks are rewritten only while switched on', () => {
  const opened = [];
  class Anchor { constructor() { this.href = ''; } click() { opened.push(this.href); } }
  const win = {
    open: url => { opened.push(url); return null; },
    HTMLAnchorElement: Anchor,
    EventTarget: { prototype: { dispatchEvent() { opened.push(this.href); return true; } } }
  };
  installKukaiLink(win);
  const url = 'https://wallet.kukai.app?type=tzip10&data=abc';
  const a = () => { const x = new win.HTMLAnchorElement(); x.href = url; return x; };

  setKukaiLink(false);
  win.open(url); a().click(); a().dispatchEvent({ type: 'click' });
  assert.deepEqual(opened.splice(0), [url, url, url]);

  setKukaiLink(true);
  win.open(url); a().click(); a().dispatchEvent({ type: 'click' });
  const want = 'https://previewnet.tezosx.kukai.app?type=tzip10&data=abc';
  assert.deepEqual(opened.splice(0), [want, want, want]);
  setKukaiLink(false);
});
