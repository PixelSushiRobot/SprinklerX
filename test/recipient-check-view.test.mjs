import test from 'node:test';
import assert from 'node:assert/strict';
import { recipientCheckView, evmRecipientCheckTag } from '../js/tezosx.js';

const REFUSER = '0x2306c83638bECFf7F567d5b330602D0dDb5780af';
const GOOD = '0xd8dA6BF26964aF9D7eEd9e03E53415D37aA96045';
const plan = recipients => ({ potMutez: 3n, recipients });
const tz = { kind: 'tz', addr: 'tz1hkhDoYWckAWhNyvjkvVojZ2w4fwvdeeyi', name: 'alice', mutez: 1n };
const good = { kind: 'evm', addr: GOOD, name: 'vitalik.eth', mutez: 1n };
const bad = { kind: 'evm', addr: REFUSER, name: '0x2306…80af', mutez: 1n };
const done = (refusing = [], unknown = []) => ({ results: new Map(), refusing, unknown });

test('a garden with no 0x is never held up by the pre-check', () => {
  assert.deepEqual(recipientCheckView(undefined, plan([tz])), { block: false, loading: false, note: '', warn: '' });
});

test('while checking, the send is held', () => {
  const v = recipientCheckView(undefined, plan([tz, good]));
  assert.equal(v.block, true); assert.equal(v.loading, true);
  assert.match(v.note, /Checking/);
});

test('a refusing recipient blocks, and is named by its short address', () => {
  const v = recipientCheckView(done([REFUSER]), plan([tz, good, bad]));
  assert.equal(v.block, true); assert.equal(v.loading, false);
  assert.match(v.note, /^This 0x address can't receive tez/);
  assert.ok(v.note.includes('0x2306…80af') && !v.note.includes('(0x2306'));
  assert.match(v.note, /Remove it to continue\.$/);
});

test('a named refusing recipient shows the name and the address; case does not matter', () => {
  const named = { ...bad, name: 'dao.eth' };
  const v = recipientCheckView(done([REFUSER.toLowerCase()]), plan([named, good]));
  assert.ok(v.note.includes('dao.eth (0x2306…80af)'), v.note);
});

test('two refusing recipients are both named', () => {
  const v = recipientCheckView(done([REFUSER, GOOD]), plan([good, bad]));
  assert.match(v.note, /^These 0x addresses/);
  assert.match(v.note, /Remove them/);
  assert.ok(v.note.includes('vitalik.eth') && v.note.includes('0x2306…80af'));
});

test('a recipient the node could not answer for only warns', () => {
  const v = recipientCheckView(done([], [GOOD]), plan([tz, good]));
  assert.equal(v.block, false); assert.equal(v.note, '');
  assert.match(v.warn, /^\[!\] Couldn't check whether 1 EVM creator can receive tez/);
  assert.match(recipientCheckView(done([], [GOOD, REFUSER]), plan([good, bad])).warn, /2 EVM creators/);
});

test('refusing wins over unknown', () => {
  const v = recipientCheckView(done([REFUSER], [GOOD]), plan([good, bad]));
  assert.equal(v.block, true); assert.equal(v.warn, '');
});

test('all clear: nothing to show', () => {
  assert.deepEqual(recipientCheckView(done(), plan([tz, good])), { block: false, loading: false, note: '', warn: '' });
});

test('SX-08: a check tagged for another network or plan is treated as still loading', () => {
  const p = plan([tz, good]);
  const tag = evmRecipientCheckTag(p, 'previewnet', 'https://evm.previewnet.example');
  const stale = { ...done(), tag: 'etherlink-shadownet|https://other.example|' + `${GOOD.toLowerCase()}:1` };
  const v = recipientCheckView(stale, p, tag);
  assert.equal(v.block, true);
  assert.equal(v.loading, true);
  assert.match(v.note, /Checking/);
});
