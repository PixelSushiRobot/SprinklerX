/* The verify half of e2e.mjs, kept separate so each file stays readable. */
import fs from 'node:fs';
import { getJSON } from './lib.mjs';
import { bal, tez, statePath, API, KT, WEI } from './e2e-lib.mjs';

export async function verify(label, arg) {
  const state = JSON.parse(fs.readFileSync(statePath(label), 'utf8'));
  const recipients = state.recipients;
  let failed = 0;
  const line = (ok, msg) => { if (!ok) failed++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${msg}`); };

  const after = [];
  for (const r of recipients) after.push((await bal(r)) - BigInt(r.before));

  if (arg === '--nothing') {
    recipients.forEach((r, i) => line(after[i] === 0n, `${r.kind} ${r.addr.slice(0, 10)}… received nothing`));
    console.log(failed ? `\n${failed} FAILED: money moved when it should not have` : '\nnothing was paid');
    return failed ? 1 : 0;
  }

  const ops = await getJSON(`${API}/operations/${arg}`);
  const top = ops.filter(o => o.type === 'transaction');
  console.log(`operation ${arg}: ${ops.length} entries`);
  ops.forEach(o => console.log(`  ${o.type.padEnd(12)} ${String(o.status).padEnd(10)} ${o.amount ?? ''} -> ${(o.target && o.target.address) || ''} ${(o.parameter && o.parameter.entrypoint) || ''}`));
  line(ops.length > 0 && ops.every(o => o.status === 'applied'), 'every entry in the operation is applied');

  const call = top.find(o => o.target && o.target.address === KT && o.parameter && o.parameter.entrypoint === 'split');
  line(!!call, `the operation is a %split call to SprinklerTz ${KT}`);
  if (!call) return 1;

  // What the signed operation said to pay, read back from the chain. TzKT decodes the parameter with
  // the contract's own annotations: { or: { tz: "tz1…" } | { evm: "0x…" }, mutez: "123" }.
  // Anything else is an error, never a guess, so a format change cannot pass quietly.
  const readPair = p => {
    if (p && p.or && p.mutez !== undefined && (typeof p.or.tz === 'string') !== (typeof p.or.evm === 'string')) {
      return { evm: typeof p.or.evm === 'string', addr: p.or.tz ?? p.or.evm, mutez: BigInt(p.mutez) };
    }
    throw new Error('unrecognised parameter shape from TzKT: ' + JSON.stringify(p).slice(0, 200));
  };
  const pairs = call.parameter.value.map(readPair);
  const pot = BigInt(call.amount);
  console.log(`\nsigned: pot ${tez(pot)} XTZ across ${pairs.length} recipients`);
  pairs.forEach(p => console.log(`  ${p.evm ? '0x' : 'tz'}  ${p.addr.slice(0, 12)}…  ${tez(p.mutez)} XTZ`));
  line(pairs.reduce((s, p) => s + p.mutez, 0n) === pot, 'the signed shares add up to the pot exactly');
  line(pairs.every(p => p.mutez > 0n), 'no share is zero');

  // each fresh recipient got exactly its signed share (in mutez; a 0x is credited in wei)
  for (let i = 0; i < recipients.length; i++) {
    const r = recipients[i];
    const p = pairs.find(x => x.addr.toLowerCase() === r.addr.toLowerCase());
    if (!p) { line(false, `${r.kind} ${r.addr.slice(0, 10)}… is not in the signed operation`); continue; }
    const want = p.mutez * (r.kind === 'evm' ? WEI : 1n);
    line(after[i] === want, `${r.kind} ${r.addr.slice(0, 10)}… got exactly ${tez(p.mutez)} XTZ  (${r.kind === 'evm' ? after[i] + ' wei' : after[i] + ' mutez'})`);
  }
  // the same set of addresses on both sides, not just the same count
  const lc = s => s.toLowerCase();
  const signed = new Set(pairs.map(p => lc(p.addr))), prepared = new Set(recipients.map(r => lc(r.addr)));
  const extra = [...signed].filter(a => !prepared.has(a)), missing = [...prepared].filter(a => !signed.has(a));
  line(extra.length === 0 && missing.length === 0 && pairs.length === recipients.length,
    `the signed operation paid exactly the ${recipients.length} recipients prepared for it, no one else` + (extra.length || missing.length ? `  (extra: ${extra.length}, missing: ${missing.length})` : ''));
  line((await bal({ kind: 'tz', addr: KT })) === 0n, 'SprinklerTz holds 0 after the call');
  console.log(failed ? `\n${failed} FAILED` : '\nall checks passed: what was signed is what was paid');
  return failed ? 1 : 0;
}
