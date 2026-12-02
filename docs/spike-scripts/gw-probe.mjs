import { tz } from './lib.mjs';
import fs from 'fs';

// Free: estimate.transfer simulates the whole operation, including the gateway call, and sends nothing.
const kt = fs.readFileSync('mixed.tz.addr', 'utf8').trim();   // throwaway prototype: list (pair (or address string) mutez)
const R = s => ({ prim: 'Right', args: [{ string: s }] });
const HEX = 'd8da6bf26964af9d7eed9e03e53415d37aa96045';

const cases = [
  ['lowercase, 0x + 40 hex', '0x' + HEX],
  ['uppercase hex', '0x' + HEX.toUpperCase()],
  ['EIP-55 mixed case (valid checksum)', '0xd8dA6BF26964aF9D7eEd9e03E53415D37aA96045'],
  ['mixed case, WRONG checksum', '0xd8DA6BF26964aF9D7eEd9e03E53415D37aA96045'],
  ['39 hex chars (too short)', '0x' + HEX.slice(1)],
  ['41 hex chars (too long)', '0x' + HEX + '0'],
  ['no 0x prefix', HEX],
  ['0X uppercase prefix', '0X' + HEX],
  ['non-hex char', '0x' + HEX.slice(0, 39) + 'g'],
  ['empty string', ''],
  ['trailing space', '0x' + HEX + ' '],
  ['a KT1 address', 'KT18oDJJKXMKhfE1bSuAPGp92pYcwVDiqsPw'],
  ['a tz1 address', 'tz1burnburnburnburnburnburnburjAYjjX'],
  ['gateway precompile 0xff..07', '0xff00000000000000000000000000000000000007'],
  ['zero address', '0x' + '0'.repeat(40)],
];
for (const [label, s] of cases) {
  const value = [{ prim: 'Pair', args: [R(s), { int: '1' }] }];
  try {
    const e = await tz.estimate.transfer({ to: kt, amount: 1, mutez: true, parameter: { entrypoint: 'default', value } });
    console.log('ACCEPTED'.padEnd(9), label.padEnd(38), 'gas', e.gasLimit);
  } catch (err) {
    const why = (err.errors || []).map(x => x.with?.string || x.error_message || x.id).join(' | ') || err.message;
    console.log('REJECTED'.padEnd(9), label.padEnd(38), String(why).replace(/\s+/g, ' ').slice(0, 140));
  }
}
