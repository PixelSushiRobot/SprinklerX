import test from 'node:test';
import assert from 'node:assert/strict';
import { explainSendError, failedEvmRecipient } from '../js/tezosx.js';

/* The Temple error, as pasted from a real refused send on Previewnet (1 Dec 2026): the pot 1 tez to
   one tz recipient and one 0x contract that does not accept tez. The long operation dump is cut to
   the parts that matter, but its shape is kept: errors nested under errors, with
   "balance_updates" and "consumed_milligas" in the dump, words a loose match could mistake. */
const TEMPLE = {
  name: 'IntercomError', message: 'Failed to send operations',
  errors: [{
    errors: [{ kind: 'temporary', id: 'proto.025-PsUshuai.tezosx_internal.transfer.gateway_error', error_message: 'Gateway problem: Cross-runtime call failed with status 400 Bad Request: ' }],
    errorDetails: 'Error occurred during estimation',
    operationsWithResults: [{
      kind: 'transaction',
      metadata: {
        balance_updates: [{ kind: 'contract', change: '-442' }],
        operation_result: { status: 'backtracked', consumed_milligas: '1234562' },
        internal_operation_results: [
          // the tz recipient: backtracked, because a later internal operation failed
          { kind: 'transaction', destination: 'tz1arN3gcvUVjQXv2UG4vWkg9jCJGFjVGevR', result: { status: 'backtracked' } },
          // the 0x contract that refuses tez: this is the one that failed
          {
            kind: 'transaction', destination: 'KT18oDJJKXMKhfE1bSuAPGp92pYcwVDiqsPw',
            parameters: { entrypoint: 'call_evm', value: { prim: 'Pair', args: [{ string: '0x2306c83638bECFf7F567d5b330602D0dDb5780af' }, { prim: 'Pair', args: [{ string: '' }, { prim: 'Pair', args: [{ bytes: '' }, { prim: 'None' }] }] }] } },
            result: { status: 'failed', errors: [{ id: 'proto.025-PsUshuai.tezosx_internal.transfer.gateway_error' }] },
          },
        ],
      },
    }],
    name: 'TezosOperationError',
    lastError: { kind: 'temporary', id: 'proto.025-PsUshuai.tezosx_internal.transfer.gateway_error', error_message: 'Gateway problem: Cross-runtime call failed with status 400 Bad Request: ' },
    message: '(temporary) proto.025-PsUshuai.tezosx_internal.transfer.gateway_error',
  }],
};
/* The second Temple error, pasted on 2 Dec for the re-run (pot 0.01 tez): the same failure, but wrapped
   differently. The details sit under a top-level `error` key (singular) holding an ARRAY OF TWO
   copies, and each copy has `isError: true`. Trimmed to the parts that matter; the shape is kept. */
const copy = () => ({
  errors: [{ kind: 'temporary', id: 'proto.025-PsUshuai.tezosx_internal.transfer.gateway_error', error_message: 'Gateway problem: Cross-runtime call failed with status 400 Bad Request: ' }],
  errorDetails: 'Error occurred during estimation',
  operationsWithResults: [{
    kind: 'transaction', amount: '10000', destination: 'KT1PBUVW5Q1gSYHrGSoniYaAGy1BLoULZcyK',
    metadata: {
      operation_result: { status: 'backtracked', consumed_milligas: '1234519' },
      internal_operation_results: [
        { kind: 'transaction', destination: 'tz1arN3gcvUVjQXv2UG4vWkg9jCJGFjVGevR', result: { status: 'backtracked' } },
        {
          kind: 'transaction', destination: 'KT18oDJJKXMKhfE1bSuAPGp92pYcwVDiqsPw',
          parameters: { entrypoint: 'call_evm', value: { prim: 'Pair', args: [{ string: '0x2306c83638bECFf7F567d5b330602D0dDb5780af' }, { prim: 'Pair', args: [{ string: '' }, { prim: 'Pair', args: [{ bytes: '' }, { prim: 'None' }] }] }] } },
          result: { status: 'failed', errors: [{ id: 'proto.025-PsUshuai.tezosx_internal.transfer.gateway_error' }] },
        },
      ],
    },
  }],
  name: 'TezosOperationError',
  lastError: { kind: 'temporary', id: 'proto.025-PsUshuai.tezosx_internal.transfer.gateway_error', error_message: 'Gateway problem: Cross-runtime call failed with status 400 Bad Request: ' },
  message: '(temporary) proto.025-PsUshuai.tezosx_internal.transfer.gateway_error',
  isError: true,
});
const TEMPLE_2 = { error: [copy(), copy()] };

test('the re-run Temple error (details under a top-level `error` array) also names the failing 0x', () => {
  const m = explainSendError(TEMPLE_2);
  assert.match(m, /0x2306…80af/);
  assert.match(m, /nothing was sent/);
  assert.equal(failedEvmRecipient(TEMPLE_2), '0x2306c83638bECFf7F567d5b330602D0dDb5780af');
});

test('the details are found wherever the wallet nests them: error, errors, lastError, cause', () => {
  for (const wrap of [e => ({ error: e }), e => ({ error: [e] }), e => ({ errors: [e] }), e => ({ lastError: e }), e => ({ cause: e }), e => ({ error: { errors: [{ cause: e }] } })]) {
    assert.match(explainSendError(wrap(copy())), /0x2306…80af/);
  }
});

test('walking every key does not let the operation dump change the verdict', () => {
  // an unrelated top-level error whose operation dump is full of misleading words
  const e = { message: 'boom', operationsWithResults: [{ metadata: { balance_updates: [{ change: 'balance_too_low' }], operation_result: { errors: [{ id: 'gateway_error' }] } }, parameters: { value: 'SUM_MISMATCH' } }] };
  const m = explainSendError(e);
  assert.doesNotMatch(m, /enough on Tezos X|bug in Sprinkler X|refused this garden/);
});

test('a deeply nested or huge error object is handled without hanging or throwing', () => {
  let deep = { message: 'x' };
  for (let i = 0; i < 5000; i++) deep = { error: deep };
  assert.equal(typeof explainSendError(deep), 'string');
  const wide = { error: Array.from({ length: 20000 }, (_, i) => ({ message: 'm' + i })) };
  const t0 = Date.now();
  assert.equal(typeof explainSendError(wide), 'string');
  assert.ok(Date.now() - t0 < 2000, 'took ' + (Date.now() - t0) + ' ms');
});

test('a non-plain error (Error instance, getters that throw, frozen) never throws out of explainSendError', () => {
  const nasty = {}; Object.defineProperty(nasty, 'message', { get() { throw new Error('boom'); }, enumerable: true });
  for (const e of [nasty, Object.freeze({ message: 'x' }), new (class E extends Error { constructor() { super('x'); this.errors = [new Error('y')]; } })(), Object.create(null)]) {
    assert.equal(typeof explainSendError(e), 'string');
  }
});

/* The Kukai error as pasted: only a code. */
const KUKAI = { errorType: 'PARAMETERS_INVALID_ERROR', message: 'Error Code: PARAMETERS_INVALID' };

test('the real Temple error names the 0x address that failed, and says nothing was sent', () => {
  const m = explainSendError(TEMPLE);
  assert.match(m, /refused this garden/);
  assert.match(m, /nothing was sent/);
  assert.match(m, /0x2306…80af/);                        // the contract that refuses tez, shortened
  assert.doesNotMatch(m, /test XTZ|balance|account is on/i);
});

test('failedEvmRecipient finds the failed call_evm target, and only a failed one', () => {
  assert.equal(failedEvmRecipient(TEMPLE), '0x2306c83638bECFf7F567d5b330602D0dDb5780af');
  assert.equal(failedEvmRecipient(KUKAI), '');
  assert.equal(failedEvmRecipient(null), '');
  // a call_evm that did not fail is not the culprit
  const fine = structuredClone(TEMPLE);
  const ops = fine.errors[0].operationsWithResults[0].metadata.internal_operation_results;
  ops[1].result.status = 'backtracked';
  assert.equal(failedEvmRecipient(fine), '');
  // a failed internal operation that is not a call_evm is not the culprit, even if its parameter
  // is shaped exactly like one and holds a valid 0x address
  const lookAlike = { internal_operation_results: [{ result: { status: 'failed' }, parameters: { entrypoint: 'default', value: { args: [{ string: '0x2306c83638bECFf7F567d5b330602D0dDb5780af' }] } } }] };
  assert.equal(failedEvmRecipient(lookAlike), '');
  const noEntry = { internal_operation_results: [{ result: { status: 'failed' }, parameters: { value: { args: [{ string: '0x2306c83638bECFf7F567d5b330602D0dDb5780af' }] } } }] };
  assert.equal(failedEvmRecipient(noEntry), '');
  // a malformed address is not returned
  const bad = { internal_operation_results: [{ result: { status: 'failed' }, parameters: { entrypoint: 'call_evm', value: { args: [{ string: '0xnot-an-address' }] } } }] };
  assert.equal(failedEvmRecipient(bad), '');
});

test('without the failing address the message still helps, and does not claim to know it', () => {
  const m = explainSendError({ errors: [{ id: 'proto.025-PsUshuai.tezosx_internal.transfer.gateway_error' }] });
  assert.match(m, /doesn't say which one/);
  assert.match(m, /nothing was sent/);
});

test('the real Kukai error is NOT blamed on the account or the balance, and is honest about not knowing', () => {
  const m = explainSendError(KUKAI);
  assert.match(m, /didn't say why/);
  assert.match(m, /nothing is known to have been sent/);
  assert.doesNotMatch(m, /test XTZ|account is on/i);
});

test('"balance_updates" inside an operation dump is not mistaken for a balance problem', () => {
  assert.doesNotMatch(explainSendError(TEMPLE), /enough on Tezos X/);
  assert.doesNotMatch(explainSendError({ message: 'x', operationsWithResults: [{ metadata: { balance_updates: [] } }] }), /enough on Tezos X/);
});

test('only the node\'s own balance error is reported as a funds problem, not any message that mentions a balance', () => {
  for (const msg of ['could not read the balance', 'balance check timed out', 'Your balance looked enough', 'balance_updates']) {
    assert.doesNotMatch(explainSendError({ message: msg }), /enough on Tezos X/, msg);
    assert.doesNotMatch(explainSendError({ errors: [{ error_message: msg }] }), /enough on Tezos X/, msg);
  }
});

test('a real balance error is reported as one', () => {
  const m = explainSendError({ errors: [{ id: 'proto.025-PsUshuai.contract.balance_too_low' }] });
  assert.match(m, /enough on Tezos X/);
});

test('contract-level refusals are called a bug, not blamed on the user', () => {
  for (const id of ['SUM_MISMATCH', 'ZERO_AMOUNT', 'EMPTY', 'TOO_MANY']) {
    assert.match(explainSendError({ errors: [{ error_message: id }] }), /bug in Sprinkler X/, id);
  }
});

test('a wrong-network error keeps its own message', () => {
  assert.match(explainSendError(Object.assign(new Error('x'), { code: 'WRONG_NETWORK' })), /different network/);
});

test('anything unrecognised still says nothing is known to have been sent, and never throws', () => {
  for (const e of [null, undefined, '', 'boom', 42, {}, [], new Error('weird'), { errors: 'not an array' }, { message: 5 }]) {
    const m = explainSendError(e);
    assert.equal(typeof m, 'string');
    assert.match(m, /nothing is known to have been sent|Nothing was sent|no one was paid/i, String(e));
  }
});

test('a cyclic error object does not hang or throw', () => {
  const a = { message: 'a' }; a.errors = [a, { cause: a }]; a.lastError = a;
  assert.equal(typeof explainSendError(a), 'string');
});

test('no message sends the user to fix an account or balance unless that is the known cause', () => {
  for (const e of [TEMPLE, KUKAI, {}, null, new Error('x')]) assert.doesNotMatch(explainSendError(e), /has test XTZ|Check that your account/i);
});

test('no message names a wallet brand', () => {
  for (const e of [TEMPLE, KUKAI, {}, null, { errors: [{ id: 'balance_too_low' }] }, Object.assign(new Error(), { code: 'WRONG_NETWORK' })]) {
    assert.doesNotMatch(explainSendError(e), /metamask|temple|kukai|umami/i);
  }
});
