import { tz, provider, MRPC } from './lib.mjs';
import fs from 'fs';
const kt = fs.readFileSync('probe.tz.addr', 'utf8').trim();
const dest = process.argv[2];
const sig = process.argv[3] ?? '';
const mutez = Number(process.argv[4] ?? 1000000);
const before = await provider.getBalance(dest);
try {
  const c = await tz.contract.at(kt);
  const op = await c.methodsObject.default({ 0: dest, 1: sig }).send({ amount: mutez, mutez: true });
  console.log('op', op.hash);
  await op.confirmation(1);
  console.log('confirmed');
} catch (e) {
  console.log('FAILED:', e.message?.slice(0, 300), JSON.stringify(e.errors?.map(x => x.error_message || x.id) ?? e.lastError ?? '').slice(0, 600));
}
const after = await provider.getBalance(dest);
console.log('evm balance before', before.toString(), 'after', after.toString());
