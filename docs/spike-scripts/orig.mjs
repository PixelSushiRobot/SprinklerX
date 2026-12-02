import { tz } from './lib.mjs';
import fs from 'fs';
const code = fs.readFileSync(process.argv[2], 'utf8');
const init = process.argv[3] || 'Unit';
const op = await tz.contract.originate({ code, init });
console.log('op', op.hash);
const c = await op.contract();
console.log('KT1', c.address);
fs.writeFileSync(process.argv[2] + '.addr', c.address);
