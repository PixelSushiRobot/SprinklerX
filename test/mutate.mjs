/* Mutation check: break the code on purpose, in a scratch copy, and confirm the suite fails.
   A suite that stays green on a broken module proves nothing.  node mutate.mjs
   Not part of `npm test`: it copies the repo to a temp folder and runs the suite many times. */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const MUTANTS = [
  ['js/plan.js', 'cum += w;', 'cum += w + 1n;', 'cumulative weight off by one'],
  ['js/plan.js', 'const cur = (pot * cum) / W;', 'const cur = (pot * cum + W - 1n) / W;', 'ceiling instead of floor'],
  ['js/plan.js', 'out.push(cur - prev);', 'out.push(cur);', 'forget to subtract the previous cumulative'],
  ['js/plan.js', 'if (zero >= 0) {', 'if (false) {', 'allow a zero share'],
  ['js/plan.js', 'if (pot.error) return fail', 'if (false) return fail', 'ignore a bad pot'],
  ['js/plan.js', 'deepFreeze({', '({', 'do not freeze the plan'],
  ['js/plan.js', 'Math.max(1, Math.round(p * 1e6))', 'Math.round(p * 1e6)', 'let a tiny weight become 0'],
  ['js/micheline.js', "r.kind === 'evm' ? { prim: 'Right'", "r.kind !== 'evm' ? { prim: 'Right'", 'swap Left and Right'],
  ['js/micheline.js', '{ int: r.mutez.toString() }', '{ int: String(Number(r.mutez)) }', 'amount through a float'],
  ['js/micheline.js', "if (op.amount !== plan.potMutez.toString()) fail('amount is not the pot');", '', 'skip the amount check'],
  ['js/micheline.js', 'if (sum !== plan.potMutez) fail', 'if (false) fail', 'skip the sum check'],
  ['js/micheline.js', "if (g.addr !== want.addr ||", 'if (', 'stop comparing addresses'],
  ['js/route.js', "const hasEvm = creators.some(c => c.kind === 'evm');", 'const hasEvm = false;', 'never route to Tezos X'],
  ['js/route.js', 'if (kt) {', 'if (false) {', 'allow a KT1 with 0x recipients'],
  ['js/evm-address.js', "if (/^0+$/.test(body))", 'if (false)', 'accept the zero address'],
  ['js/evm-address.js', 'if (mixed && address !== s)', 'if (false)', 'accept a wrong checksum'],
  ['js/evm-address.js', "if (!s.startsWith('0x') && !s.startsWith('0X') &&", 'if (false &&', 'accept a missing 0x'],
  ['js/evm-address.js', 'parseInt(hash[i], 16) >= 8', 'parseInt(hash[i], 16) > 8', 'EIP-55 threshold off by one'],
  ['js/keccak.js', 'padded[data.length] ^= 0x01;', 'padded[data.length] ^= 0x06;', 'SHA3 padding instead of Keccak'],
  ['js/keccak.js', 'a[0] ^= RC[round];', '', 'drop the iota step'],
];

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'sx-mut-'));
const copy = () => {
  fs.rmSync(path.join(tmp, 'js'), { recursive: true, force: true });
  fs.cpSync(path.join(ROOT, 'js'), path.join(tmp, 'js'), { recursive: true });
};
fs.mkdirSync(path.join(tmp, 'test'));
for (const f of fs.readdirSync(path.join(ROOT, 'test'))) {
  if (f.endsWith('.mjs') && f !== 'mutate.mjs') fs.copyFileSync(path.join(ROOT, 'test', f), path.join(tmp, 'test', f));
}
fs.symlinkSync(path.join(ROOT, 'test', 'node_modules'), path.join(tmp, 'test', 'node_modules'));
fs.copyFileSync(path.join(ROOT, 'test', 'package.json'), path.join(tmp, 'test', 'package.json'));

const run = () => {
  try { execSync('node --test', { cwd: path.join(tmp, 'test'), stdio: 'pipe', timeout: 120000 }); return true; }
  catch { return false; }
};

copy();
if (!run()) { console.error('the unmodified copy already fails; fix that first'); process.exit(2); }
let survived = 0;
for (const [file, from, to, label] of MUTANTS) {
  copy();
  const p = path.join(tmp, file);
  const src = fs.readFileSync(p, 'utf8');
  if (!src.includes(from)) { console.log(`SKIPPED   ${label}  (pattern not found in ${file})`); survived++; continue; }
  fs.writeFileSync(p, src.replace(from, to));
  const green = run();
  if (green) survived++;
  console.log(`${green ? 'SURVIVED' : 'caught  '}  ${label}  (${file})`);
}
fs.rmSync(tmp, { recursive: true, force: true });
console.log(survived ? `\n${survived} mutant(s) were NOT caught` : `\nall ${MUTANTS.length} mutants caught`);
process.exit(survived ? 1 : 0);
