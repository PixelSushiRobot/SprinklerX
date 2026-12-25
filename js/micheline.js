/* The SprinklerTz call, as the operation Octez Connect sends to the wallet.

   The wallet forges and signs, so this builds JSON Micheline: addresses are plain strings
   and the node/wallet does the binary encoding. That is exactly what the wallet tests in
   docs/TEZOSX_SPIKES.md sent. (Binary Micheline is only needed for an EVM wallet calling
   the gateway directly, which is parked.)

   Parameter of %split:  list (pair (or (address %tz) (string %evm)) mutez)

   List order is the garden order the user reviews. SprinklerTz emits internal
   transfers in reverse list order (CONS in sprinkler_tz.tz); conservation ties each
   amount to its list entry, not to execution order (proofs/Conservation.v).

     tz  recipient  ->  Pair (Left "tz1…")  <mutez>
     0x  recipient  ->  Pair (Right "0x…")  <mutez>

   mutez is a JSON `int` string, so a BigInt never passes through a float. */

export const ENTRYPOINT = 'split';

export function splitParameter(plan) {
  return plan.recipients.map(r => ({
    prim: 'Pair',
    args: [
      r.kind === 'evm' ? { prim: 'Right', args: [{ string: r.addr }] } : { prim: 'Left', args: [{ string: r.addr }] },
      { int: r.mutez.toString() },
    ],
  }));
}

/* the operation for requestOperation(): one transaction to SprinklerTz carrying the whole pot */
export function splitOperation(plan, contractAddress) {
  return {
    kind: 'transaction',
    destination: contractAddress,
    amount: plan.potMutez.toString(),
    parameters: { entrypoint: ENTRYPOINT, value: splitParameter(plan) },
  };
}

/* The same parameter read back into [{ addr, kind, mutez }]. Used to check a built operation
   against the plan it came from (a mismatch here means a bug, so it must never be signed). */
export function readSplitParameter(value) {
  return value.map(el => {
    const [target, amt] = el.args;
    const evm = target.prim === 'Right';
    return { kind: evm ? 'evm' : 'tz', addr: target.args[0].string, mutez: BigInt(amt.int) };
  });
}

/* Throws unless `op` pays exactly what `plan` says, to exactly the plan's recipients, in order,
   with the attached amount equal to the pot. Called right before the wallet is asked to sign. */
export function assertOperationMatchesPlan(op, plan, contractAddress) {
  const fail = msg => { throw new Error('operation does not match the plan: ' + msg); };
  if (op.kind !== 'transaction') fail('not a transaction');
  if (op.destination !== contractAddress) fail('wrong destination');
  if (op.amount !== plan.potMutez.toString()) fail('amount is not the pot');
  if (!op.parameters || op.parameters.entrypoint !== ENTRYPOINT) fail('wrong entrypoint');
  const got = readSplitParameter(op.parameters.value);
  if (got.length !== plan.recipients.length) fail('recipient count differs');
  let sum = 0n;
  got.forEach((g, i) => {
    const want = plan.recipients[i];
    if (g.addr !== want.addr || g.kind !== want.kind || g.mutez !== want.mutez) fail(`recipient ${i + 1} differs`);
    sum += g.mutez;
  });
  if (sum !== plan.potMutez) fail('shares do not add up to the pot');
}
