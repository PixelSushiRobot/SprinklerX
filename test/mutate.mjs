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
  ['js/route.js', "if (!hasEvm && !fromEvm) return { route: 'l1' };", "if (!hasEvm) return { route: 'l1' };", 'send an EVM wallet to Tezos L1 for an all-tz garden'],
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
  ['js/tezosx.js', "    if (isCancel(e)) return { status: 'cancelled' };\n    return refusedBeforeSending(e)", "    return { status: 'cancelled' };\n    return refusedBeforeSending(e)", 'report every wallet error as a cancel'],
  ['js/tezosx.js', "if (!hash) return { status: 'unknown'", "if (!hash) return { status: 'error'", 'say "nothing was sent" when the wallet returned no hash (SX-01)'],
  ['js/tezosx.js', "return refusedBeforeSending(e) ? { status: 'error', error: e, plan } : { status: 'unknown', error: e, plan };", "return { status: 'error', error: e, plan };", 'treat every wallet error after asking as "nothing was sent" (SX-01)'],
  ['js/tezosx.js', "if (e.code === 'WRONG_NETWORK' || e.code === 'ACCOUNT_CHANGED' || PRE_BROADCAST.has(e.errorType)) return true;", '', 'treat a wrong-network or account-changed refusal as a send that may have gone out'],
  ['js/tezosx.js', "  if (typeof deps.beforeSign === 'function') deps.beforeSign();\n  try { hash = await deps.sendOperation(op); }", '  try { hash = await deps.sendOperation(op); }', 'ask the wallet without recording the send first (SX-01)'],
  ['js/tezosx.js', 'assertOperationMatchesPlan(op, plan, net.contract);', '', 'skip the operation-matches-plan check'],
  ['js/tezosx.js', "kind === 'evm' ? ['faucet', 'bridge'] : ['bridge', 'faucet']", "['faucet', 'bridge']", 'send a tz account to a faucet that only funds 0x accounts'],
  ['js/tezosx.js', "l.linkText === 'bridge' && kind === 'tezos'", "l.linkText === 'bridge'", 'give an EVM wallet the tz-account bridge note'],
  ['js/tezosx.js', "net && net.testnet ? 'test XTZ' : 'XTZ'", "'test XTZ'", 'call real tez "test XTZ" on mainnet'],
  ['js/plan.js', 'balance >= need, balance', 'balance > need, balance', 'balance check off by one'],
  ['js/plan.js', 'if (balance === null || balance === undefined) return { ok: false', 'if (balance === null || balance === undefined) return { ok: true', 'treat an unreadable balance as enough'],
  ['js/chain.js', "if (/^\\d+$/.test(String(v))) return BigInt(v);", 'return BigInt(v);', 'accept a non-numeric balance'],
  ['js/chain.js', "if (items.every(o => o && o.status === 'applied')) return", 'if (items.some(o => o && o.status === \'applied\')) return', 'call a group applied if any part applied'],
  ['js/chain.js', "if (now() - t0 >= timeoutMs) return { state: 'timeout' };", "if (now() - t0 >= timeoutMs) return { state: 'failed' };", 'report a timeout as a failure'],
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
  ['js/tezosx.js', 'if (addrLine) out.push(addrLine);', '', 'drop the unnamed-creator warning'],
  ['js/tezosx.js', 'const named = unchecked.length - both;', 'const named = unchecked.length;', 'count unnamed unchecksummed creators twice'],
  ['js/tezosx.js', '} else if (both === n) {', '} else if (false) {', 'lose the wording for a garden of only unchecksummed EVM addresses'],
  ['js/tezosx.js', 'if (both) line +=', 'if (false) line +=', 'hide unchecksummed EVM addresses in a mixed garden'],
  ['js/tezosx.js', 'if (named) line +=', 'if (false) line +=', 'hide named unchecksummed EVM addresses'],
  ['js/tezosx.js', "if (!nTz) return '';", '', 'show the destination note for an all-0x garden'],
  ['js/tezosx.js', "const notL1 = tezosxNet().testnet ? `, not ${payNet().label}` : '';", "const notL1 = '';", 'drop the test-network contrast from the destination note'],
  ['js/tezosx.js', "if (check.unknown) return { text: 'unavailable', retry: true };", "if (check.unknown) return { text: '0 XTZ', retry: true };", 'show 0 when the balance could not be read'],
  ['js/tezosx.js', 'return check.ok ? { text } : { text, short: true };', "return check.ok ? { text } : { text: text + ' · needs about ' + formatMutez(check.need) + ' XTZ', short: true };", 'put "needs about" back on the Balance row (owner, 23 Dec 2026: just the balance)'],
  // names and avatars for 0x addresses
  ['js/evmprofile.js', 'e.address.toLowerCase() === want &&', '', 'use a profile that belongs to a different address'],
  ['js/evmprofile.js', "/^https:\\/\\/[^\\s\"'<>]+$/.test(u)", '/^https?:\\/\\//.test(u)', 'allow an http avatar or one with a quote in it'],
  ['js/evmprofile.js', 'u.length < 500', 'true', 'allow an enormous avatar URL'],
  ['js/evmprofile.js', '\\u200b-\\u200f\\u2028-\\u202e', '', 'stop stripping zero-width and direction-override characters'],
  ['js/evmprofile.js', '.slice(0, 40)', '.slice(0, 4000)', 'stop capping the name length'],
  ['js/evmprofile.js', "else if (r.status === 429 || r.status >= 500) return null;", "else if (false) return null;", 'cache a rate-limit or server error as "no profile"'],
  ['js/evmprofile.js', "catch (e) { return null; }", "catch (e) { cache.set(key, null); return null; }", 'cache an offline error as "no profile"'],
  // the 0x pre-check (js/evmcheck.js)
  ['js/evmcheck.js', "if ('result' in json && 'error' in json) return 'unknown';", '', 'trust a reply that has both a result and an error'],
  ['js/evmcheck.js', "/^execution reverted\\b/i.test(e.message.trim())) return 'refuses';", "true) return 'refuses';", 'treat any node error as a refusal'],
  ['js/evmcheck.js', "/^execution reverted\\b/i.test(e.message.trim())) return 'refuses';", "/^execution reverted\\b/i.test(e.message.trim())) return 'unknown';", 'never report a refusal'],
  ['js/evmcheck.js', "if (status !== 'unknown') cache.set(key, status);", 'cache.set(key, status);', 'cache a failed lookup, so it never recovers'],
  ['js/evmcheck.js', " + ':' + String(mutez);", ';', 'reuse a check made for a different amount'],
  ['js/evmcheck.js', 'Math.max(1, Math.min(concurrency, evm.length))', 'evm.length', 'ask the node about every recipient at once'],
  ['js/evmcheck.js', "filter(r => r && r.kind === 'evm')", 'filter(r => r)', 'ask the EVM node about tz recipients too'],
  ['js/evmcheck.js', 'const WEI_PER_MUTEZ = 10n ** 12n;', 'const WEI_PER_MUTEZ = 10n ** 18n;', 'check with a wei amount 10^6 too large'],
  // what the dialog says about it (recipientCheckView in js/tezosx.js)
  ['js/tezosx.js', 'if (!check) return checking;', 'if (!check) return { ...checking, block: false };', 'allow sending while the check is still running'],
  ['js/tezosx.js', "block: true, loading: false, warn: '',", "block: false, loading: false, warn: '',", 'allow sending to a refusing recipient'],
  ['js/tezosx.js', 'if (check.tag && expectTag && check.tag !== expectTag)', 'if (false)', 'ignore a stale 0x pre-check from another network'],
  ['js/tezosx.js', "block: false, loading: false, note: '',\n      warn: `[!] Couldn't", "block: true, loading: false, note: '',\n      warn: `[!] Couldn't", 'block a garden because the node could not answer'],
  ['js/tezosx.js', 'x.addr.toLowerCase() === String(addr).toLowerCase()', 'x.addr === addr', 'lose the name of a refusing recipient when the case differs'],
  // the EVM wallet transaction (js/evmtx.js)
  ['js/evmtx.js', "r.kind === 'evm' ? concat([RIGHT,", "r.kind === 'evm' ? concat([LEFT,", 'pack a 0x recipient as Left'],
  ['js/evmtx.js', 'let b = Number(n & 0x3fn); n >>= 6n;', 'let b = Number(n & 0x7fn); n >>= 7n;', 'wrong first byte of an amount'],
  ['js/evmtx.js', 'tz2: { v: [6, 161, 161], tag: [0, 1] },', 'tz2: { v: [6, 161, 161], tag: [0, 0] },', 'encode a tz2 address as tz1'],
  ['js/evmtx.js', 'concat([Uint8Array.of(1), hash, Uint8Array.of(0)])', 'concat([Uint8Array.of(1), hash])', 'drop the KT1 padding byte'],
  ['js/evmtx.js', "for (let i = 0; i < 4; i++) if (sum[i] !== d[23 + i]) throw new Error('bad checksum: ' + addr);", '', 'pack a tz address with a wrong checksum'],
  ['js/evmtx.js', 'const offsets = [96,', 'const offsets = [64,', 'wrong ABI offset for the contract name'],
  ['js/evmtx.js', "(BigInt(mutez) * WEI_PER_MUTEZ).toString(16)", "(BigInt(mutez) * 10n ** 18n).toString(16)", 'attach a pot 10^6 too large'],
  ['js/evmtx.js', 'plan.recipients.length > MAX_EVM_ROUTE_RECIPIENTS)', 'plan.recipients.length > MAX_EVM_ROUTE_RECIPIENTS + 1)', 'allow 81 recipients on the EVM route'],
  ['js/evmtx.js', "if (!tx || String(tx.to).toLowerCase() !== String(net.evmGateway).toLowerCase()) fail('wrong gateway');", "if (!tx) fail('wrong gateway');", 'sign a transaction to the wrong gateway'],
  ['js/evmtx.js', "if (BigInt(tx.value) !== plan.potMutez * WEI_PER_MUTEZ) fail('value is not the pot');", '', 'skip the value check'],
  ['js/evmtx.js', "if (call.contract !== net.contract) fail('wrong contract');", '', 'skip the contract check'],
  ['js/evmtx.js', "g.kind === 'evm' ? g.addr === w.addr :", "g.kind === 'evm' ? g.addr.toLowerCase() === w.addr.toLowerCase() :", 'accept a 0x whose letter case changed'],
  ['js/evmtx.js', "if (sum !== plan.potMutez) fail('shares do not add up to the pot');", '', 'skip the EVM sum check'],
  // EVM wallet discovery and connection (js/evmwallet.js)
  ['js/evmwallet.js', 'if ([...found.values()].some(w => w.provider === d.provider)) return;', '', 'list the same wallet twice'],
  ['js/evmwallet.js', 'const n = cleanName(raw);', "const n = String(raw || '');", 'show a wallet name with hidden characters'],
  ['js/evmwallet.js', 'return t || n;', 'return t;', 'empty a wallet name that is only a browser word'],
  ['js/evmwallet.js', 'const icon = safeIcon(info.icon);', 'const icon = info.icon;', 'show any icon URL a wallet sends'],
  ['js/evmwallet.js', 'const b64Payload = s => pctDecode(s).replace', 'const b64Payload = s => s.replace', 'refuse a percent-encoded base64 icon'],
  ['js/evmwallet.js', 'const u = raw.trim();', 'const u = raw;', "refuse Phantom's icon (whitespace before data:)"],
  ['js/evmwallet.js', 'if (!list.length && isProvider(win.ethereum))', 'if (isProvider(win.ethereum))', 'add window.ethereum even when wallets announced'],
  ['js/evmwallet.js', "if (!(await onChain(provider, net))) throw fail('WRONG_NETWORK'", "if (false) throw fail('WRONG_NETWORK'", 'trust a wallet that says it switched'],
  ['js/evmwallet.js', 'if (isBusy(e)) throw fail(', 'if (false) throw fail(', 'add the chain while the wallet has a request open'],
  ['js/evmwallet.js', "throw fail('ADD_FAILED'", "throw fail('WALLET_ERROR'", 'drop the add-by-hand details when the add fails'],
  ['js/evmwallet.js', "if (e2 && e2.code === 'REJECTED') throw e2;", '', 'report a declined add as a failed add'],
  ['js/evmwallet.js', "if (auth !== 'ok') throw fail('NO_ACCOUNT', 'the wallet did not allow", "if (false) throw fail('NO_ACCOUNT', 'the wallet did not allow", 'connect without a grant on Tezos X'],
  ['js/evmwallet.js', 'const has = a => Array.isArray(a) && a.some(x => sameAddr(x, address));', 'const has = a => Array.isArray(a) && a.length > 0;', 'accept a grant for another account'],
  ['js/evmwallet.js', "await provider.request({ method: 'wallet_requestPermissions', params: [{ eth_accounts: {} }] });", "await provider.request({ method: 'eth_requestAccounts' });", 'retry a 4100 without a fresh connection (MetaMask 13.55)'],
  ['js/evmsend.js', "if (auth !== 'ok') return { status: 'account', plan };", '', 'send without checking the account grant'],
  ['js/evmsend.js', 'if (!codes(e).includes(4100)) throw e;', 'throw e;', 'give up on the first 4100'],
  ['js/evmwallet.js', "if (e && e.code === 'REJECTED') throw e;", '', 'report a declined switch as a wallet error'],
  ['js/evmwallet.js', "if (!check.ok) throw fail('NO_ACCOUNT'", "if (false) throw fail('NO_ACCOUNT'", 'connect with no usable address'],
  ['js/evmwallet.js', 'if (!check.ok || !(await onChain(provider, net))) return null;', 'if (!check.ok) return null;', 'treat a wallet on another chain as connected'],
  ['js/evmwallet.js', 'parseInt(id, 16) === Number(net.evmChainId)', "id === '0x' + Number(net.evmChainId).toString(16)", 'compare chain ids as text'],
  ['js/evmwallet.js', 'decimals: 18', 'decimals: 6', 'add the chain with the wrong decimals'],
  // the EVM wallet send (js/evmsend.js)
  ['js/evmsend.js', "if (planKey(plan) !== shownKey) return { status: 'changed', plan };", '', 'send a garden that changed after the dialog opened'],
  ['js/evmsend.js', 'await assertEvmTxMatchesPlan(tx, plan, net);', '', 'sign without reading the transaction back'],
  ['js/evmsend.js', "if (!on) return { status: 'network', plan };", '', 'send from a wallet on another chain'],
  ['js/evmsend.js', 'let check = evmBalanceCheck(balance, plan);', 'let check = { ok: true };', 'ask for a gas estimate without enough funds'],
  ['js/evmsend.js', 'check = evmBalanceCheck(balance, plan, gasLimit * price);', 'check = evmBalanceCheck(balance, plan);', 'ignore the estimated fee'],
  ['js/evmsend.js', "if (est.status === 'refuses') return { status: 'refused', reason: REFUSES };", '', 'blame the network fee for a refusing recipient'],
  ['js/evmsend.js', 'const gasLimit = est.gas * 12n / 10n;', 'const gasLimit = est.gas;', 'send with no gas headroom'],
  ['js/evmsend.js', 'const reserve = fee > EVM_MIN_RESERVE_MUTEZ ? fee : EVM_MIN_RESERVE_MUTEZ;', 'const reserve = fee;', 'drop the 0.03 XTZ floor'],
  ['js/evmsend.js', 'const balance = BigInt(balanceWei) / WEI_PER_MUTEZ;', 'const balance = ceilDiv(BigInt(balanceWei), WEI_PER_MUTEZ);', 'round a balance up'],
  ['js/evmsend.js', 'ceilDiv(BigInt(feeWei), WEI_PER_MUTEZ)', 'BigInt(feeWei) / WEI_PER_MUTEZ', 'round the fee down'],
  ['js/evmsend.js', 'export const EVM_MIN_RESERVE_MUTEZ = 30_000n;', 'export const EVM_MIN_RESERVE_MUTEZ = 3_000n;', 'a reserve too small for the gas estimate'],
  ['js/evmsend.js', "plan.recipients.length > MAX_EVM_ROUTE_RECIPIENTS) {", "plan.recipients.length > MAX_EVM_ROUTE_RECIPIENTS + 1) {", 'let 81 recipients through to the builder'],
  ['js/evmsend.js', "if (!isTxHash(hash)) return { status: 'unknown-hash', plan };", '', 'poll a receipt for a value that is not a hash'],
  ['js/evmsend.js', "if (rc.status === '0x0') return { state: 'failed', gasUsed: rc.gasUsed };", "if (rc.status === '0x0') return { state: 'applied', gasUsed: rc.gasUsed };", 'call a reverted transaction applied'],
  ['js/evmsend.js', "if (now() - t0 >= timeoutMs) return { state: 'timeout' };", "if (now() - t0 >= timeoutMs) return { state: 'failed' };", 'call a timed-out transaction failed'],
  // security review, 22 Dec 2026: the chain at the moment of sending, and whose receipt it is
  ['js/evmsend.js', "  } catch (e) {\n    if (isCancel(e)) return { status: 'cancelled' };", "  } catch (e) {\n    if (false) return { status: 'cancelled' };", 'report a decline as an error'],
  ['js/evmsend.js', "return refusedBeforeSendingEvm(e) ? { status: 'error', error: e, plan } : { status: 'unknown', error: e, plan };", "return { status: 'error', error: e, plan };", 'treat every EVM wallet error after asking as "nothing was sent" (SX-01)'],
  ['js/evmsend.js', "if (!hash) return { status: 'unknown', error: new Error('the wallet did not return a transaction hash'), plan };", "if (!hash) return { status: 'error', error: new Error('the wallet did not return a transaction hash'), plan };", 'say "nothing was sent" when the EVM wallet returned no hash (SX-01)'],
  ['js/evmsend.js', "    if (!(await stillOn())) return { status: 'network', plan };\n    // the send may be in flight", '    // the send may be in flight', 'send without checking the chain again'],
  ['js/evmsend.js', "    if (typeof deps.beforeSign === 'function') deps.beforeSign();\n    try { hash = await send(); }", '    try { hash = await send(); }', 'ask the EVM wallet without recording the send first (SX-01)'],
  ['js/pending.js', "'network', 'funds', 'account']);", "'network', 'funds', 'account', 'unknown']);", 'let an unknown outcome end the pause (SX-01)'],
  ['js/pending.js', "export function settleSend() { mem = null; store.pending.clear(); }", 'export function settleSend() { store.pending.clear(); }', 'keep the in-memory record after a definite outcome'],
  ['js/pending.js', "if (!(p.route === 'evm' ? TX_HASH : OP_HASH).test(String(hash))) return;", '', 'store a hash of the wrong shape'],
  ['js/pending.js', "export function pendingSend() { return valid(store.pending.get()) || valid(mem); }", 'export function pendingSend() { return valid(store.pending.get()); }', 'forget the pause when storage is unavailable'],
  ['js/evmsend.js', "gasLimit.toString(16), chainId }] });", "gasLimit.toString(16) }] });", 'send without naming the chain'],
  ['js/evmsend.js', "if (outcome.state === 'mismatch') return { status: 'unknown-hash', plan };", '', 'show a receipt for another transaction as the result'],
  ['js/evmsend.js', "if (!rc.from || !rc.to || !sameHexAddr(rc.from, expect.from) || !sameHexAddr(rc.to, expect.to)) return { state: 'mismatch' };", '', 'believe a receipt with no from/to'],
  ['js/evmsend.js', "if (String(got.input || '').toLowerCase() !== String(tx.data || '').toLowerCase()) return { state: 'mismatch' };", '', 'skip calldata check on an EVM receipt'],
  ['js/tezosx.js', "if (outcome.state === 'mismatch') return { status: 'unknown-hash', plan };", '', 'show a mismatched Tezos operation as success'],
  ['js/tezosx.js', "e.code === 'ACCOUNT_CHANGED'", 'false', 'send after the wallet account changed'],
  ['js/chain.js', 'if (!ok) return { state: \'mismatch\' };', '', 'trust "applied" without matching the plan'],
  ['js/config.js', 'return onNet(type) && onNet(name);', 'return onNet(type) || onNet(name);', 'accept a wallet on the wrong network'],
  ['js/route.js', "const camp = creators.find(c => c._slug && c.kind !== 'evm');", '', 'send a TTCrowd campaign through Tezos X'],
  ['js/grid.js', 'if (shareOpHash) {', 'if (false) {', 'share a sprinkle as ?op= instead of ?to='],
  ['js/oplink.js', 'return recipientsFromL1Operation(items);', 'return null;', 'read recipients from an L1 operation link'],
  ['js/plan.js', 'const v = validateRecipient(kind, c.addr);', 'const v = { ok: true, addr: c.addr };', 'reject bad 0x addresses in the final plan'],
  ['js/wallet.js', 'if (acc.address !== expectedFrom)', 'if (false)', 'sign with a different active account'],
  ['js/pinned.js', 'c._pinnedAddr = c.addr;', '', 'load a saved recipient without pinning the address'],
  ['js/api.js', 'c.addr = pinned;', '', 'let enrichment move a pinned recipient address'],
  ['js/api.js', 'const domainAddress = rec => (rec && !isExpired(rec) &&', 'const domainAddress = rec => (rec &&', 'resolve an expired .tez name'],
  ['js/api.js', 'const isExpired = d => !!d && !!d.expiration && Date.parse(d.expiration) <= Date.now();', 'const isExpired = d => !!d && !(Date.parse(d.expiration) > Date.now());', 'treat a .tez name with no expiration as expired'],
  ['js/api.js', 'const live = list.filter(d => !isExpired(d));', 'const live = list;', 'show an expired owned domain as a name'],
  ['js/api.js', 'd && d.reverse && !isExpired(d)', 'd && d.reverse', 'show an expired primary name'],
  ['js/api.js', '/v1/domains?address=${addr}&reverse=true', '/v1/domains?owner=${addr}&reverse=true', 'miss a primary name owned by another wallet'],
  ['js/api.js', 'if (c._pinnedAddr) await dropStaleSaved(c);', '', 'keep showing a saved expired .tez label'],
  ['js/api.js', ',_or:[{flag:{_is_null:true}},{flag:{_neq:"banned"}}]', '', 'let banned objkt holders into search'],
  ['js/api.js', '_or:[{flag:{_is_null:true}},{flag:{_neq:"banned"}}]', 'flag:{_neq:"banned"}', 'drop objkt holders with a null flag from search'],
  ['js/api.js', 'if (live && !addrsEqual(live, pinned, c.kind || \'tz\')) c._resolverDrift = live;', '', 'hide when a name/campaign drifts from the saved address'],
  // Kukai web on Tezos X (js/kukai-link.js): only the exact SDK host is rewritten
  ['js/kukai-link.js', "!(next === '' ||", '!(false ||', 'rewrite look-alike Kukai hosts'],
  // a second Tezos X network, Etherlink Shadownet (hidden toggle, 22 Dec 2026)
  ['js/evmcheck.js', "String(rpc) + ':' + ", '', 'reuse a 0x check made on another network'],
  ['js/config.js', 'if (TEZOSX_KEYS.includes(key)) TEZOSX_KEY = key;', 'TEZOSX_KEY = key;', 'switch the Tezos X route to a network that is not Tezos X'],
  ['js/config.js', "enabled: true,\n    contract: 'KT1AEod8NZNXunVHFniau1V6kWXZsgeDMdST'", "enabled: false,\n    contract: 'KT1AEod8NZNXunVHFniau1V6kWXZsgeDMdST'", 'route to Etherlink when enabled is false in config'],
];
// Not here, on purpose: the send guard in js/overlay.js (`if (recipientCheckView(...).block) return;`). overlay.js
// touches the DOM and has no unit tests; the browser suite ui-m.mjs covers it ("forcing a click still sends nothing").
// Also not here: removing the abort timer in js/evmcheck.js. The timeout test would then hang until the 120 s run
// limit, which counts as caught but makes every mutation run 2 minutes slower.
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
