/* The SprinklerTz test cases, separate from the runner in test.mjs so they read as a spec.
   `h` carries the runner's helpers: expectPaid, expectRejected, ok, bad, tzBal, addr and
   the fresh-address generators. */
export async function runCases(h) {
  const { expectPaid, expectRejected, ok, bad, skip, net, tzBal, addr, freshTz, freshEvm } = h;
  const tz = amt => ({ tz: freshTz(), amt });
  const evm = amt => ({ evm: freshEvm(), amt });

  console.log('\nsuccess cases (real sends)');
  await expectPaid('all tz, exact split', [tz(400), tz(350), tz(250)]);
  await expectPaid('single recipient, 1 mutez', [tz(1)]);
  await expectPaid('mixed tz + 0x', [tz(300), evm(200), tz(300), evm(200)]);
  await expectPaid('all 0x', [evm(5), evm(7)]);
  await expectPaid('1 mutez to a 0x is representable', [evm(1)]);
  await expectPaid('100 recipients (50 tz + 50 0x), 1 mutez each', Array.from({ length: 100 }, (_, i) => (i % 2 ? evm(1) : tz(1))));

  console.log('\nrevert cases (simulated, nothing is sent)');
  const two = () => [tz(100), evm(100)];
  await expectRejected('total one mutez too small', two(), 199n, /SUM_MISMATCH/);
  await expectRejected('total one mutez too large', two(), 201n, /SUM_MISMATCH/);
  await expectRejected('attached tez is zero', two(), 0n, /SUM_MISMATCH/);
  await expectRejected('zero amount in the list', [tz(0), tz(100)], 100n, /ZERO_AMOUNT/);
  await expectRejected('empty list', [], 100n, /EMPTY/);
  await expectRejected('101 recipients', Array.from({ length: 101 }, () => tz(1)), 101n, /TOO_MANY/);
  // a contract with no receive(): the whole operation is refused, including the valid tz recipient. The address
  // is per network (lib.mjs `refusingEvm`): an address from another chain is an empty account here, and accepts tez.
  const REFUSES = 'a 0x recipient that refuses tez (contract without receive)';
  if (net.refusingEvm) {
    const refuse = /gateway_error|Cross-runtime call failed/;
    // SX-07: input order changes which internal op runs first, but the batch is atomic
    await expectRejected(REFUSES + ' (tz then 0x)', [tz(100), { evm: net.refusingEvm, amt: 100 }], 200n, refuse);
    await expectRejected(REFUSES + ' (0x then tz)', [{ evm: net.refusingEvm, amt: 100 }, tz(100)], 200n, refuse);
  } else skip(REFUSES, `no refusing contract set for ${net.name} in lib.mjs`);
  await expectRejected('malformed 0x: 39 hex chars', [{ evm: '0x' + 'ab'.repeat(19) + 'a', amt: 100 }], 100n, /Invalid EVM address/);
  await expectRejected('malformed 0x: 41 hex chars', [{ evm: '0x' + 'ab'.repeat(20) + 'a', amt: 100 }], 100n, /Invalid EVM address/);
  await expectRejected('malformed 0x: non-hex character', [{ evm: '0x' + 'ab'.repeat(19) + 'zz', amt: 100 }], 100n, /Invalid EVM address/);
  await expectRejected('a tz address in the EVM slot', [{ evm: 'tz1burnburnburnburnburnburnburjAYjjX', amt: 100 }], 100n, /Invalid EVM address/);

  console.log('\nthe contract keeps nothing');
  const held = await tzBal(addr);
  held === 0n ? ok('contract balance is 0') : bad('contract balance is 0', `balance is ${held} mutez`);
}
