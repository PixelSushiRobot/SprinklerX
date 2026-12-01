/* Print the code hash of contracts/sprinkler_tz.tz, and with --pin write it to
   deployments.json as the pinned value.

     npm run hash            show the hash and compare it with the pinned one
     npm run hash -- --pin   pin the current source's hash

   Pinning is deliberate and manual: a changed contract must be a visible diff in
   deployments.json, not something a script updates quietly. */
import { parseSource, codeHash, readDeployments, writeDeployments } from './lib.mjs';

const hash = codeHash(parseSource());
const d = readDeployments();
console.log('source hash :', hash);
console.log('pinned hash :', d.codeHash ?? '(none)');

if (process.argv.includes('--pin')) {
  if (d.codeHash && d.codeHash !== hash) {
    console.log('\nThe source changed since the pin. Existing deployments no longer match it:');
    for (const [n, v] of Object.entries(d.networks)) console.log(`  ${n}: ${v.address}`);
  }
  d.codeHash = hash;
  writeDeployments(d);
  console.log('\npinned.');
} else if (d.codeHash && d.codeHash !== hash) {
  console.log('\nMISMATCH: the source differs from the pinned hash. Run with --pin to accept it.');
  process.exit(1);
} else if (d.codeHash) {
  console.log('\nmatches the pin.');
}
