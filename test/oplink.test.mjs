import test from 'node:test';
import assert from 'node:assert/strict';
import { NETS } from '../js/config.js';
import { recipientsFromSplitOperation } from '../js/chain.js';
import { recipientsFromOpHash, isShareOpHash } from '../js/oplink.js';
import { splitOperation } from '../js/micheline.js';
import { buildPlan } from '../js/plan.js';

const KT = NETS.previewnet.contract;
const OPHASH = 'ooZbr31yfEfXrejpDUMbsy9qQGXqX82G7Hrhu2FQSGYx1x9Y7Yy';
const TZ = 'tz1burnburnburnburnburnburnburjAYjjX';
const EVM = '0xd8dA6BF26964aF9D7eEd9e03E53415D37aA96045';

test('isShareOpHash accepts operation and EVM transaction hashes only', () => {
  assert.equal(isShareOpHash(OPHASH), true);
  assert.equal(isShareOpHash('0x' + 'ab'.repeat(32)), true);
  assert.equal(isShareOpHash('not-a-hash'), false);
});

test('recipientsFromOpHash reads a Tezos X split from TzKT-shaped JSON', async () => {
  const plan = buildPlan([
    { kind: 'tz', addr: TZ, name: 'a', _loading: false, _err: null, id: '1' },
    { kind: 'evm', addr: EVM, name: 'b', _loading: false, _err: null, id: '2' },
  ], [50, 50], '1').plan;
  const op = splitOperation(plan, KT);
  const items = [{
    type: 'transaction', status: 'applied',
    target: { address: KT },
    parameter: { entrypoint: 'split', value: op.parameters.value },
  }];
  assert.deepEqual(recipientsFromSplitOperation(items, KT), [
    { kind: 'tz', addr: TZ },
    { kind: 'evm', addr: EVM },
  ]);
  const fetchFn = async url => {
    if (url.includes(OPHASH)) return { ok: true, json: async () => items };
    return { ok: false };
  };
  const got = await recipientsFromOpHash(OPHASH, { fetchFn });
  assert.deepEqual(got, [{ kind: 'tz', addr: TZ }, { kind: 'evm', addr: EVM }]);
});

test('recipientsFromOpHash reads recipients from an L1 operation link', async () => {
  const other = 'tz1VSUr8wwNhLAzempoch5d6hLRiTh8Cjcjb';
  const items = [
    { type: 'transaction', status: 'applied', target: { address: TZ } },
    { type: 'transaction', status: 'applied', target: { address: other } },
  ];
  const fetchFn = async url => {
    // Tezos X TzKT hosts miss; Layer 1 TzKT returns the batch.
    if (String(url).startsWith('https://api.tzkt.io/')) return { ok: true, json: async () => items };
    return { ok: false };
  };
  const got = await recipientsFromOpHash(OPHASH, { fetchFn });
  assert.deepEqual(got, [{ kind: 'tz', addr: TZ }, { kind: 'tz', addr: other }]);
});
