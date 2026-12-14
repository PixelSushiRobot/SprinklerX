/* Verifies a real-wallet send on Previewnet against what the chain actually did. Read-only: it
   needs no key and sends nothing.

     node e2e.mjs prepare <label> <nTz> <nEvm>   make fresh recipients and record their balances (all 0)
     node e2e.mjs verify  <label> <hash>         check the send and every recipient's balance: a Tezos
                                                 operation hash (o…), or a 0x hash from an EVM wallet
     node e2e.mjs verify  <label> --nothing      check that NOTHING was paid (for refused sends)

   Recipients are brand new random addresses, so a balance change is exactly what that send paid:
   no other transfer can be mixed into it. The expected amounts are read back out of the signed
   operation's own parameter on chain, so this proves "what was signed is what was paid". That the
   signed operation was the plan the dialog showed is the dialog's table, which you compare by eye
   (verify prints the amounts to compare against). */
import fs from 'node:fs';
import crypto from 'node:crypto';
import utils from '@taquito/utils';
import { toChecksumAddress } from '../js/evm-address.js';
import { bal, statePath, KT } from './e2e-lib.mjs';
import { verify } from './e2e-verify.mjs';

/* extra: fixed addresses to add as they are, e.g. a 0x contract that refuses tez, for the refusal test */
async function prepare(label, nTz, nEvm, extra = []) {
  const rs = [];
  for (const addr of extra) rs.push({ kind: addr.startsWith('0x') ? 'evm' : 'tz', addr });
  for (let i = 0; i < nTz; i++) rs.push({ kind: 'tz', addr: utils.b58Encode(new Uint8Array(crypto.randomBytes(20)), utils.PrefixV2.Ed25519PublicKeyHash) });
  for (let i = 0; i < nEvm; i++) rs.push({ kind: 'evm', addr: toChecksumAddress('0x' + crypto.randomBytes(20).toString('hex')) });
  for (const r of rs) r.before = (await bal(r)).toString();
  fs.writeFileSync(statePath(label), JSON.stringify({ label, contract: KT, recipients: rs, createdAt: new Date().toISOString() }, null, 2));
  console.log(`Fresh recipients for "${label}" (paste this whole line into the app's search box):\n`);
  console.log(rs.map(r => r.addr).join(', '));
  console.log(`\nAll start at 0. State saved to ${statePath(label)}`);
}

const [cmd, label, a, b, ...extra] = process.argv.slice(2);
if (cmd === 'prepare') await prepare(label, Number(a ?? 2), Number(b ?? 2), extra);
else if (cmd === 'verify') process.exit(await verify(label, a));
else { console.error('usage: node e2e.mjs prepare <label> <nTz> <nEvm> | verify <label> <opHash|0xTxHash|--nothing>'); process.exit(2); }
