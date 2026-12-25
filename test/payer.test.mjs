import test from 'node:test';
import assert from 'node:assert/strict';
import { assertPayer } from '../js/wallet.js';

test('SX-02: assertPayer refuses a different active address when one was expected', () => {
  assert.doesNotThrow(() => assertPayer({ address: 'tz1same' }, 'tz1same'));
  assert.doesNotThrow(() => assertPayer({ address: 'tz1same' }, null));
  assert.throws(() => assertPayer({ address: 'tz1other' }, 'tz1same'), e => e.code === 'ACCOUNT_CHANGED');
});