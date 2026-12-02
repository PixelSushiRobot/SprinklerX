import { tz } from './lib.mjs';
import utils from '@taquito/utils';
import { randomBytes } from 'crypto';
import fs from 'fs';

const kt = fs.readFileSync('mixed.tz.addr', 'utf8').trim();
const freshTz = () => utils.b58Encode(new Uint8Array(randomBytes(20)), utils.PrefixV2.Ed25519PublicKeyHash);
const freshEvm = () => '0x' + randomBytes(20).toString('hex');
const L = a => ({ prim: 'Left', args: [{ string: a }] });
const R = a => ({ prim: 'Right', args: [{ string: a }] });

async function est(label, n, kind) {
  const list = Array.from({ length: n }, (_, i) => {
    const evm = kind === 'evm' || (kind === 'mixed' && i % 2 === 1);
    return evm ? { evm: freshEvm() } : { tz: freshTz() };
  });
  const value = list.map(x => ({ prim: 'Pair', args: [x.evm ? R(x.evm) : L(x.tz), { int: '1' }] }));
  try {
    const e = await tz.estimate.transfer({ to: kt, amount: n, mutez: true, parameter: { entrypoint: 'default', value } });
    console.log(label.padEnd(14), String(n).padStart(3), 'gasLimit', String(e.gasLimit).padStart(7), 'storage', String(e.storageLimit).padStart(6), 'fee', String(e.suggestedFeeMutez).padStart(6), 'burn', String(e.burnFeeMutez).padStart(6));
  } catch (err) {
    console.log(label.padEnd(14), String(n).padStart(3), 'FAILED', (err.message || '').slice(0, 80), JSON.stringify((err.errors || []).map(x => x.with?.string || x.error_message || x.id)).slice(0, 220));
  }
}
for (const n of [1, 10, 50, 100]) { await est('all tz', n, 'tz'); await est('all 0x', n, 'evm'); await est('mixed 50/50', n, 'mixed'); }
