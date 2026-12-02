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
  // step 6: what gets signed, and what the user is told
  ['js/tezosx.js', 'if (planKey(plan) !== shownKey) return', 'if (false) return', 'sign even if the garden changed under the dialog'],
  ['js/tezosx.js', 'if (!check.ok) return', 'if (false) return', 'send without enough balance'],
  ['js/tezosx.js', "if (!net || !net.enabled ||", 'if (false ||', 'skip the contract-address check'],
  ['js/tezosx.js', "return isCancel(e) ? { status: 'cancelled' } : { status: 'error', error: e, plan };", "return { status: 'cancelled' };", 'report every wallet error as a cancel'],
  ['js/tezosx.js', "if (!hash) return { status: 'error'", 'if (false) return { status: \'error\'', 'accept an empty operation hash'],
  ['js/tezosx.js', 'assertOperationMatchesPlan(op, plan, net.contract);', '', 'skip the operation-matches-plan check'],
  ['js/plan.js', 'balance >= need, balance', 'balance > need, balance', 'balance check off by one'],
  ['js/plan.js', 'if (balance === null || balance === undefined) return { ok: false', 'if (balance === null || balance === undefined) return { ok: true', 'treat an unreadable balance as enough'],
  ['js/chain.js', "if (/^\\d+$/.test(String(v))) return BigInt(v);", 'return BigInt(v);', 'accept a non-numeric balance'],
  ['js/chain.js', "if (items.every(o => o && o.status === 'applied')) return", 'if (items.some(o => o && o.status === \'applied\')) return', 'call a group applied if any part applied'],
  ['js/chain.js', "if (now() - t0 >= timeoutMs) return { state: 'timeout' };", "if (now() - t0 >= timeoutMs) return { state: 'failed' };", 'report a timeout as a failure'],
  ['js/kukai-link.js', "!(next === '' ||", '!(false ||', 'rewrite look-alike Kukai hosts'],
  ['js/config.js', "[n.type, n.name].some(", "[n.type].some(", 'ignore the custom network name'],
  ['js/config.js', "net.ids.includes(x.toLowerCase())", "true", 'accept an account on any network'],
  ['js/state.js', '/^0x[0-9a-f]{8,}$/i', '/^0x/i', 'treat every 0x-word as an address attempt'],
  ['js/token.js', "if (c._input && /\\.tez$/i.test(c._input)) return c._input;", '', 'share a .tez name as its address'],
  ['js/token.js', 'if (c._slug) return c._slug;', '', 'share a campaign as its address'],
  // step 7: explaining a refused send
  ['js/tezosx.js', "op.result.status === 'failed' &&", '', 'blame a call_evm that did not fail'],
  ['js/tezosx.js', "op.parameters.entrypoint === 'call_evm' ?", 'true ?', 'blame any failed internal operation'],
  ['js/tezosx.js', 'for (const k of Object.keys(e)) {\n    if (SKIP_KEYS.has(k)) continue;', 'for (const k of []) {\n    if (SKIP_KEYS.has(k)) continue;', 'ignore errors nested inside the wallet error'],
  ['js/tezosx.js', 'if (SKIP_KEYS.has(k)) continue;', '', 'walk into the operation dump for text'],
  ['js/tezosx.js', "  try { return explainSendErrorUnsafe(e); }", "  return explainSendErrorUnsafe(e);", 'let a hostile error object crash the explainer'],
  ['js/tezosx.js', 'if (/PARAMETERS_INVALID/i.test(t)) {', 'if (false) {', 'treat a bare PARAMETERS_INVALID as an unknown error'],
  ['js/tezosx.js', '/balance_too_low|insufficient|not enough/i.test(t)', '/balance|insufficient|not enough/i.test(t)', 'match the word balance anywhere in the error'],
  // step 8: what is linked, and what the balance row shows
  ['js/tezosx.js', 'if (!isOperationHash(hash)) return', 'if (false) return', 'link and poll a hash that is not an operation hash'],
  ['js/chain.js', '[1-9A-HJ-NP-Za-km-z]{50}$/', '.{50}$/', 'accept any 50 characters as an operation hash'],
  ['js/chain.js', '/^o[1-9A-HJ-NP-Za-km-z]{50}$/', '/^o[1-9A-HJ-NP-Za-km-z]{50}/', 'accept trailing characters after a hash'],
  ['js/tezosx.js', "if (check.unknown) return { text: 'unavailable', retry: true };", "if (check.unknown) return { text: '0 XTZ', retry: true };", 'show 0 when the balance could not be read'],
  ['js/tezosx.js', 'if (check.ok) return { text: have };', 'if (check.ok) return { text: `${have}. This needs about ${formatMutez(check.need)} XTZ including fees.` };', 'bring back the long balance description'],
  // names and avatars for 0x addresses
  ['js/evmprofile.js', 'e.address.toLowerCase() === want &&', '', 'use a profile that belongs to a different address'],
  ['js/evmprofile.js', "/^https:\\/\\/[^\\s\"'<>]+$/.test(u)", '/^https?:\\/\\//.test(u)', 'allow an http avatar or one with a quote in it'],
  ['js/evmprofile.js', 'u.length < 500', 'true', 'allow an enormous avatar URL'],
  ['js/evmprofile.js', '\\u200b-\\u200f\\u2028-\\u202e', '', 'stop stripping zero-width and direction-override characters'],
  ['js/evmprofile.js', '.slice(0, 40)', '.slice(0, 4000)', 'stop capping the name length'],
  ['js/evmprofile.js', "else if (r.status === 429 || r.status >= 500) return null;", "else if (false) return null;", 'cache a rate-limit or server error as "no profile"'],
  ['js/evmprofile.js', "catch (e) { return null; }", "catch (e) { cache.set(key, null); return null; }", 'cache an offline error as "no profile"'],
];
// Not here, on purpose: `if (prof && creators.includes(c))` -> `if (prof)` in js/api.js is an EQUIVALENT mutant. A
// recipient removed while its lookup is in flight is no longer displayed or paid, so applying a name to it changes
// nothing anyone can observe. (The browser suite still checks that such a recipient stays removed.)
// Not here, on purpose: removing `if (c.kind === 'evm') return c.addr;` from token.js was an
// EQUIVALENT mutant (a 0x creator reaches `return c.addr` anyway), so the line was deleted instead.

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
// test/config.test.mjs compares config.js with the deployed address in contracts/deployments.json
fs.mkdirSync(path.join(tmp, 'contracts'));
fs.copyFileSync(path.join(ROOT, 'contracts', 'deployments.json'), path.join(tmp, 'contracts', 'deployments.json'));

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
