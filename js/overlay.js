import { $ } from './dom.js';
import { avatarSVG } from './avatar.js';
import { NETS, TZKT, payNet, getPayNetKey, setPayNetKey, tezosxNet, TEZOSX_KEY, TEZOSX_KEYS, setTezosxKey } from './config.js';
import { creators, full, computeSplit, setLastHash, countWord } from './state.js';
import { buildPlan, planKey, checkBalance, formatMutez } from './plan.js';
import { routeFor, confirmRows, warnings as xWarnings, destinationNote, balanceView, shortNote, recipientCheckView, evmRecipientCheckTag, explainSendError, refusedBeforeSending, execute as executeX } from './tezosx.js';
import { checkEvmRecipients } from './evmcheck.js';
import { getSession, onSession, adoptTezos } from './session.js';
import { renderPicker, sessionLabel, addFailedText, isRainbow, rainbowTips } from './walletbar.js';
import { executeEvm, getBalanceWei, evmBalanceCheck, waitForReceipt } from './evmsend.js';
import { onChain, ensureChain } from './evmwallet.js';
import { MAX_EVM_ROUTE_RECIPIENTS } from './evmtx.js';
import { getBalanceMutez, waitForOperation, isOperationHash } from './chain.js';
import { pendingSend, beginSend, noteSentHash, settleSend, endsPending } from './pending.js';
import { renderGarden } from './garden.js';
import { escapeHTML } from './escape.js';
import { wireSave } from './lists.js';
import { shareURL, copyShareLink, setShareOpHash } from './grid.js';
import * as wallet from './wallet.js';
import { driftLabel } from './pinned.js';

/* overlay flow */
// share text carries the real head count; set once per sprinkle, read by every share button
let shareText = '';
const shareTextFor = n => n + (n === 1 ? ' creator' : ' creators') + '. 1 pot. zero spreadsheets. 🌱';
/* An L1 send on a test network (Shadownet, hidden toggle `t`) names it, like the Tezos X post (owner, 20 Dec 2026). */
const shareTextForTest = (n, net) => n + (n === 1 ? ' creator' : ' creators') + ', one pot, on ' + net + '. 🌱';
/* A Tezos X send names its network by its own name, "Tezos X Previewnet" (owner, 20 Dec 2026: the audience knows
   Previewnet and Shadownet). Everyone is a "creator" (19 Dec). The card names the network too, for testing. */
const shareTextForX = (n, hasEvm) => n + (n === 1 ? ' creator' : ' creators') + (hasEvm ? ', Tezos and EVM' : '') + (tezosxNet().testnet ? ', one pot, on ' + tezosxNet().label : ', one pot') + '. 🌱';
/* each post = tagline + the garden link, so whoever sees it can open the same garden.
   X counts any link as 23 chars, so it always gets the garden link; Bluesky (300 chars)
   and Farcaster (320 bytes) count the whole URL, so a long raw-wallet list falls back
   to the homepage there */
const HOME = 'sprinklerx.psr.fyi';
function postText(platform) {
  const full = shareText + '\n' + shareURL(), home = shareText + '\n' + HOME;
  if (platform === 'bs') return [...full].length <= 300 ? full : home;
  if (platform === 'fc') return new TextEncoder().encode(full).length <= 320 ? full : home;
  return full;
}
/* The footer names the network this garden would be paid on: Tezos X when the garden has a 0x
   or an EVM wallet is connected, otherwise the Layer 1 payout network. */
function footerNet() {
  const payer = payerKind();
  const decision = routeFor(creators, tezosxNet(), payer);
  const onX = decision.route === 'tezosx' || (decision.route === null && (payer === 'evm' || creators.some(c => c.kind === 'evm')));
  return onX ? tezosxNet() : payNet();
}
function renderNetLabel() {
  const n = footerNet(), el = document.getElementById('netLabel');
  if (el) el.textContent = n.testnet ? 'try it: real search · test payouts on ' + n.label : 'live on ' + n.label;
  document.querySelectorAll('#netTog button').forEach(b => b.classList.toggle('on', b.dataset.net === getPayNetKey()));
}
// switch the payout network at runtime — rebuilds the wallet client and drops any session
async function setPayNet(key) {
  if (!NETS[key] || key === getPayNetKey()) return;
  setPayNetKey(key);
  try { await wallet.setNetwork(key); } catch (e) { }
  renderNetLabel(); renderWalletState();
}
/* Who pays in the open dialog. The session (js/session.js) is the one connected wallet; it pays
   here only if it fits the route: an EVM wallet on the Tezos X route, a Tezos wallet connected on
   the network this route pays on (Tezos X, or the payout network for L1). */
let walletAddr = null;
let curRoute = null;   // 'l1' | 'tezosx' while the dialog is open
/* The plan on the Tezos route, built with js/plan.js like the Tezos X one, so the table shows the exact mutez
   the wallet is asked for. null while a recipient is still resolving (the table shows an estimate then);
   { error } for a pot the plan refuses; { plan, key } when it can be sent. */
let l1 = null;
function payerFor(route) {
  const s = getSession();
  if (!s) return null;
  if (s.kind === 'evm') return route === 'tezosx' ? s : null;
  return s.netKey === (route === 'tezosx' ? TEZOSX_KEY : getPayNetKey()) ? s : null;
}
const payer = () => payerFor(curRoute);
const payingEvm = () => { const p = payer(); return !!p && p.kind === 'evm'; };
/* the wallet row with nobody (or the wrong wallet) to pay: the same picker as the header */
function showPicker() {
  $('walletK').textContent = 'Wallet';
  const box = $('walletVal');
  if (box.querySelector('.wpick')) return;   // already showing: redraws (a balance, a resolved name) keep it as it is
  box.textContent = '';
  const p = document.createElement('div'); box.append(p);
  renderPicker(p, {
    tezosKey: () => (curRoute === 'tezosx' ? TEZOSX_KEY : getPayNetKey()),
    onError: t => { $('sprinkleErr').textContent = t; },
    idPrefix: 'dlg', tezosId: 'connectBtn',
  });
}
/* a connected Tezos wallet on the other network than this garden needs */
const netName = key => (NETS[key] && NETS[key].label) || '';
function mismatchNote() {
  const s = getSession();
  if (!s || s.kind !== 'tezos') return '';
  const want = curRoute === 'tezosx' ? TEZOSX_KEY : getPayNetKey();
  if (s.netKey === want) return '';
  return `Your Tezos wallet is connected for ${netName(s.netKey)}. This garden pays on ${netName(want)}, so connect it again here.`;
}

const shortAddr = a => a ? a.slice(0, 6) + '…' + a.slice(-4) : '';
/* The dialog's "From": the wallet's own name and the short address, as in the header (js/walletbar.js). */
const fromLabel = () => (payer() ? sessionLabel(payer()) : shortAddr(walletAddr));
function recipientsReady() { return full() && creators.every(c => c.addr && !c._loading && !c._err); }
export function syncConfirmReady() { if ($('overlay').classList.contains('show')) renderWalletState(); }

/* ── Tezos X route ──────────────────────────────────────────────────────────────────────────
   A garden with a 0x recipient is not paid by the L1 batch below: it goes to SprinklerTz on Tezos
   X in one transaction (js/route.js decides, js/tezosx.js does the work). Everything under
   `xState` belongs to that route; the L1 code paths further down are untouched. */
let xState = null;   // { plan, key, balance, warn, rcpt, rcptGen } while the dialog is open on the Tezos X route, else null
let xRcptCheckGen = 0;
const onX = () => !!xState;
const xRcptTag = () => xState && evmRecipientCheckTag(xState.plan, TEZOSX_KEY, tezosxNet().evmRpc);
function setXLines({ note = '' } = {}) {
  const n = $('xNote'); n.textContent = note; n.style.display = note ? '' : 'none';
}
/* the warnings box: the plan's own warnings plus, once the 0x pre-check is back, its advisory line */
function setXWarn(rv) {
  const lines = [...(xState.warn || []), rv && rv.warn].filter(Boolean), ww = $('confirmWarn');
  ww.textContent = lines.join(' '); ww.style.display = lines.length ? '' : 'none';
}
/* Ask the EVM node whether each 0x recipient can take its share (js/evmcheck.js). Runs once per
   plan, needs no wallet, and never throws: a failed lookup comes back as "unknown". */
async function loadRcptCheck(gen) {
  if (!xState || xState.rcptGen !== gen) return;
  const plan = xState.plan, net = tezosxNet(), tag = evmRecipientCheckTag(plan, TEZOSX_KEY, net.evmRpc);
  const res = await checkEvmRecipients(plan.recipients, { rpc: net.evmRpc });
  if (!xState || xState.rcptGen !== gen) return;   // network, plan or dialog generation moved on
  xState.rcpt = { ...res, tag };
  markRefusingRows(res.refusing);
  renderWalletState();
}
function markRefusingRows(refusing) {
  const bad = new Set(refusing.map(a => a.toLowerCase()));
  [...$('confirmTable').querySelectorAll('tr[data-evm]')].forEach(tr => {
    if (!bad.has(tr.dataset.evm) || tr.querySelector('.rcpt-refuses')) return;
    const s = document.createElement('span'); s.className = 'rcpt-addr rcpt-refuses'; s.textContent = "can't receive tez";
    tr.querySelector('.rcpt-who').append(s);
  });
}
/* the "Balance" row under the wallet. `view` is null to hide it (no wallet yet, or not the Tezos X
   route), { loading: true } while it is being read, or the object from balanceView(). */
function setBalanceRow(view) {
  const row = $('balRow'), val = $('balVal');
  if (!view) { row.style.display = 'none'; val.textContent = ''; return; }
  row.style.display = '';
  val.textContent = '';
  if (view.loading) { val.textContent = 'checking…'; return; }
  val.append(view.text);
  if (view.retry) {
    val.append(' · ');
    const b = document.createElement('button'); b.type = 'button'; b.className = 'flink'; b.textContent = 'check again';
    b.onclick = () => { setBalanceRow({ loading: true }); loadXBalance(); };
    val.append(b);
  }
}
async function loadXBalance() {
  if (!xState || !walletAddr) return;
  const net = tezosxNet(), key = xState.key, p = payer();
  if (p && p.kind === 'evm') {
    // an EVM wallet: is it on the Tezos X chain, and what does it hold there (wei, read from the node)
    let chainOk = false;
    try { chainOk = await onChain(p.provider, net); } catch (e) { chainOk = false; }
    const wei = await getBalanceWei(net.evmRpc, p.address);
    if (!xState || xState.key !== key) return;
    xState.chainOk = chainOk;
    xState.balance = wei;   // BigInt wei, or null if it could not be read
    renderWalletState();
    return;
  }
  const bal = await getBalanceMutez(net.rpc, walletAddr);
  if (!xState || xState.key !== key) return;      // the dialog moved on while this was loading
  xState.balance = bal;
  renderWalletState();
}
async function doSwitchChain() {
  const p = payer(); if (!p || p.kind !== 'evm') return;
  const b = $('switchChainBtn'); if (b) { b.disabled = true; b.textContent = 'switching…'; }
  try { await ensureChain(p.provider, tezosxNet()); $('sprinkleErr').textContent = ''; }
  catch (e) { $('sprinkleErr').textContent = e && e.code === 'REJECTED' ? 'You declined in the wallet.' : e && e.code === 'ADD_FAILED' ? addFailedText() : "Your wallet didn't switch to " + tezosxNet().label + ". Switch it in the wallet and try again."; }
  if (xState) { xState.balance = undefined; renderWalletState(); loadXBalance(); }
}
function renderXWalletState() {
  const net = tezosxNet(), plan = xState.plan, note = $('confirmNote');
  $('payingVal').textContent = net.label;
  const ready = recipientsReady();
  // a refusing 0x recipient is named whether or not a wallet is connected
  const rv = recipientCheckView(xState.rcpt, plan, xRcptTag()), refused = rv.block && !rv.loading;
  setXWarn(rv);
  if (!walletAddr) {
    showPicker();
    $('confirmBtn').disabled = true;
    note.textContent = refused ? rv.note : mismatchNote() || 'Connect a wallet to continue.';
    setXLines({ note: destinationNote(plan) });
    setBalanceRow(null);
    return;
  }
  const evm = payingEvm();
  $('walletK').textContent = 'From';
  $('walletVal').textContent = fromLabel();   // "Temple Wallet · tz1abc…wxyz", for both kinds (owner, 18 Dec 2026)
  const tooMany = evm && plan.recipients.length > MAX_EVM_ROUTE_RECIPIENTS;
  if (xState.balance === undefined) {
    setXLines({ note: destinationNote(plan) });
    setBalanceRow({ loading: true });
    $('confirmBtn').disabled = true;
    note.textContent = refused ? rv.note : 'One moment.';
    return;
  }
  if (evm && !xState.chainOk) {
    setXLines({ note: destinationNote(plan) });
    setBalanceRow(null);
    $('confirmBtn').disabled = true;
    note.textContent = '';
    note.append("Your wallet isn't on " + tezosxNet().label + '. ');
    const b = document.createElement('button'); b.type = 'button'; b.className = 'flink'; b.id = 'switchChainBtn'; b.textContent = 'switch network';
    b.onclick = doSwitchChain; note.append(b);
    return;
  }
  const check = evm ? evmBalanceCheck(xState.balance, plan, xState.feeWei ?? null) : checkBalance(xState.balance, plan);
  setXLines({ note: destinationNote(plan) });
  setBalanceRow(balanceView(check));
  $('confirmBtn').disabled = !ready || !check.ok || rv.block || tooMany;
  const short = ready && !rv.block && !tooMany && !check.ok && !check.unknown;
  if (short) { setShortNote(note, shortNote(net, evm ? 'evm' : 'tezos', check.need)); return; }
  note.textContent = !ready ? (creators.some(c => c._err) ? 'Remove the flagged recipient to continue.' : 'Resolving addresses — one moment.')
    : rv.block ? rv.note
      : tooMany ? `An EVM wallet can pay up to ${MAX_EVM_ROUTE_RECIPIENTS} recipients at once for now. Remove some to continue.`
        : check.ok ? (net.testnet ? 'Test network only. Your wallet has the final say.' : '')
          : "Couldn't read your balance on Tezos X just now, so nothing can be sent yet.";
}

/* The short-balance note under the send button, with its link in the note's own lighter colour (owner, 23 Dec 2026). */
function setShortNote(note, v) {
  note.textContent = v.before;
  if (!v.link) return;
  const a = document.createElement('a'); a.href = v.link.href; a.target = '_blank'; a.rel = 'noopener'; a.textContent = v.link.linkText;
  note.append(a, v.after);
}

function renderWalletState() {
  // A blocked garden must stay blocked. Name resolution calls syncConfirmReady(), and a wallet
  // change calls this too; neither should fall through to the L1 dialog (Paying on: Tezos Mainnet).
  if ($('overlay').classList.contains('show') && $('confirmPane').style.display !== 'none') {
    const route = routeFor(creators, tezosxNet(), payerKind());
    if (route.route === null) { closeOverlay(); return; }
    if (route.route !== curRoute) { openOverlay(); return; }
  }
  const p = payer(); walletAddr = p ? p.address : null;
  if (onX()) renderXWalletState(); else renderL1WalletState();
  applyPendingGuard();
}

/* ── a send that may be in flight (security review SX-01; js/pending.js) ─────────────────────────────────────
   While one is recorded, every redraw of the dialog ends here: the send button is off, whatever the route, wallet
   or garden, and the note says why. With a hash, the network is asked once per dialog opening whether it landed;
   a definite answer ends the pause. Without one, only the user can end it, after checking their wallet. */
const MAY_HAVE_SENT = "Your wallet didn't confirm whether this was sent, so it may have been. Don't send it again until you've checked your wallet's history.";
let reconciledAt = 0;
const apiOf = n => n.api || (n === NETS.mainnet ? TZKT + '/v1' : null);
function pendingHref(pd) {
  const n = NETS[pd.net]; if (!n || !pd.hash) return null;
  if (pd.route === 'evm') return n.evmExplorer ? n.evmExplorer + '/tx/' + pd.hash : null;
  return isOperationHash(pd.hash) ? n.explorer + '/' + pd.hash : null;
}
function applyPendingGuard() {
  const pd = pendingSend();
  if (!pd) return;
  const btn = $('confirmBtn'), note = $('confirmNote');
  btn.disabled = true;
  note.textContent = 'Your last sprinkle' + (pd.pot && pd.n ? ` (${pd.pot} XTZ to ${pd.n} ${pd.n === 1 ? 'creator' : 'creators'})` : '') + ' may have been sent, so sending is paused. ';
  const href = pendingHref(pd);
  if (href) {
    const a = document.createElement('a'); a.href = href; a.target = '_blank'; a.rel = 'noopener'; a.textContent = 'check it';
    note.append(a, '. ');
  } else note.append("Check your wallet's history. ");
  const b = document.createElement('button'); b.type = 'button'; b.className = 'flink'; b.id = 'pendingClear';
  b.textContent = "I've checked: it wasn't sent";
  b.onclick = () => { settleSend(); $('sprinkleErr').textContent = ''; renderWalletState(); };
  note.append(b);
  if (pd.hash && reconciledAt !== pd.at) { reconciledAt = pd.at; reconcilePending(pd); }
}
async function reconcilePending(pd) {
  const n = NETS[pd.net]; let state = 'unknown';
  try {
    if (pd.route === 'evm') { if (n.evmRpc) state = (await waitForReceipt(n.evmRpc, pd.hash, { timeoutMs: 0 })).state; }
    else { const api = apiOf(n); if (api) state = (await waitForOperation(api, pd.hash, { timeoutMs: 0 })).state; }
  } catch (e) { state = 'unknown'; }
  const now = pendingSend();
  if (!now || now.at !== pd.at) return;                    // ended or replaced meanwhile
  if (state !== 'applied' && state !== 'failed') return;   // still unknown: stay paused
  settleSend();
  $('sprinkleErr').textContent = state === 'applied'
    ? 'Your last sprinkle went through, so sending is unpaused. Check you still want to send this one.'
    : 'Your last sprinkle failed on the network, so no one was paid by it. Sending is unpaused.';
  if ($('overlay').classList.contains('show') && $('confirmPane').style.display !== 'none') renderWalletState();
}

function renderL1WalletState() {
  // name the network, so it is clear whether this is real tez (mainnet) or a test network. The
  // Tezos X line above already says "test network"; this one used to just say "Tezos".
  $('payingVal').textContent = payNet().label;
  setXLines(); setBalanceRow(null);
  const ready = recipientsReady(), note = $('confirmNote');
  // the last address just resolved: now the exact plan can be built and the table shows it
  if (ready && !l1) renderL1Plan();
  const planErr = l1 && l1.error, sendable = ready && !!l1 && !!l1.plan;
  // KT1 = smart contract; a mainnet contract isn't originated on a testnet, so a
  // test payout to it fails simulation before signing. Catch it here with a clear msg.
  const badKT = payNet().testnet ? creators.find(c => c.addr && c.addr.startsWith('KT1')) : null;
  const ktNote = 'Contract (KT1) addresses only exist on Tezos Mainnet — switch to Tezos Mainnet to send here, or remove it to test on ' + payNet().label + '.';
  if (walletAddr) {
    $('walletK').textContent = 'From';
    $('walletVal').textContent = fromLabel();
    $('confirmBtn').disabled = !sendable || !!badKT;
    note.textContent = badKT ? ktNote
      : planErr ? planErr
        : sendable ? (payNet().testnet ? 'Faucet XTZ only. Sprinkle freely.' : '')
          : creators.some(c => c._err) ? 'Remove the flagged recipient to continue.'
            : 'Resolving addresses — one moment.';
  } else {
    showPicker();
    $('confirmBtn').disabled = true;
    note.textContent = badKT ? ktNote : planErr || mismatchNote() || 'Connect a wallet to continue.';
  }
}

/* Open the confirm dialog for a garden with a 0x recipient. The plan is built here, once, and the
   table, the balance check and the signed operation all come from it (js/tezosx.js). */
async function openXOverlay(route) {
  const net = tezosxNet();
  const built = buildPlan(creators, computeSplit(), $('amount').value);
  $('sprinkleErr').textContent = '';
  xState = null;
  $('confirmWarn').style.display = 'none';
  setXLines(); setBalanceRow(null);
  $('payingVal').textContent = net.label;
  if (built.error) {
    // keep the dialog readable: show the reason, and nothing to click that would send
    $('confirmTable').innerHTML = '';
    $('rcptAmt').textContent = '—'; $('rcptAcross').textContent = creators.length + ' creators';
    $('confirmBtn').textContent = 'sprinkle'; $('confirmBtn').disabled = true;
    $('walletK').textContent = 'Wallet'; $('walletVal').textContent = '';
    $('confirmNote').textContent = built.error.message;
    $('confirmPane').style.display = ''; $('successPane').style.display = 'none';
    $('overlay').classList.add('show');
    return;
  }
  const plan = built.plan;
  const rcptGen = ++xRcptCheckGen;
  xState = { plan, key: planKey(plan), balance: undefined, warn: xWarnings(plan, creators), rcpt: undefined, chainOk: undefined, rcptGen };
  $('rcptAmt').textContent = formatMutez(plan.potMutez) + ' XTZ';
  $('rcptAcross').textContent = plan.recipients.length + (plan.recipients.length === 1 ? ' creator' : ' creators') + ' · one transaction';
  $('confirmBtn').textContent = 'sprinkle ' + formatMutez(plan.potMutez) + ' XTZ';
  const rows = confirmRows(plan), maxM = plan.recipients.reduce((m, r) => (r.mutez > m ? r.mutez : m), 1n);
  $('confirmTable').innerHTML = rows.map((r, i) => {
    const c = creators.find(x => x.id === r.id);
    const addrLine = (r.name && r.name !== r.short) ? `<span class="rcpt-addr">${escapeHTML(r.short)}</span>` : '';
    const driftLine = c && driftLabel(c, shortAddr) ? `<span class="rcpt-addr warn">${escapeHTML(driftLabel(c, shortAddr))}</span>` : '';
    const tag = r.kind === 'evm' ? ' <span class="rcpt-addr">EVM</span>' : '';
    const pct = Number((plan.recipients[i].mutez * 1000n) / maxM) / 10;
    const evmAttr = r.kind === 'evm' ? ` data-evm="${escapeHTML(String(r.addr).toLowerCase())}"` : '';
    return `<tr${evmAttr}><td><img class="av" src="${escapeHTML((c && c.avatar) || avatarSVG(r.id))}" alt=""><div class="rcpt-who"><span class="rcpt-name">${escapeHTML(r.name)}${tag}</span>${addrLine}${driftLine}</div></td><td class="bar-cell"><div class="rbar"><i style="width:${pct.toFixed(1)}%"></i></div></td><td>${escapeHTML(r.amount)} XTZ</td></tr>`;
  }).join('');
  [...$('confirmTable').querySelectorAll('img.av')].forEach((img, k) => { const id = rows[k].id; img.onerror = () => { img.onerror = null; img.src = avatarSVG(id); }; });
  $('confirmTable').parentElement.scrollTop = 0;
  $('confirmPane').style.display = ''; $('successPane').style.display = 'none';
  $('overlay').classList.add('show');
  renderWalletState();
  loadRcptCheck(rcptGen);     // in parallel with the wallet lookup below; the send stays off until it is back
  // a Tezos account the wallet already has is only reused if the wallet reports it on Tezos X
  if (!payer() && !(getSession() && getSession().kind === 'evm')) await adoptTezos(TEZOSX_KEY);
  if (!xState || xState.key !== planKey(plan)) return;
  renderWalletState();
  if (walletAddr) loadXBalance();
  setTimeout(() => { const f = focusables(); const pref = f.find(el => el.id === 'confirmBtn' && !el.disabled) || f.find(el => el.classList.contains('wpick-item')) || f[0]; if (pref) pref.focus(); }, 0);
}

/* the kind of wallet paying, for the route: an EVM wallet always pays through Tezos X */
const payerKind = () => (getSession() && getSession().kind === 'evm' ? 'evm' : 'tezos');

function openOverlay() {
  if (!full()) return;
  const route = routeFor(creators, tezosxNet(), payerKind());
  curRoute = route.route;
  applyNetRow();
  // a garden this route cannot pay is stopped under the grid; do not open an empty dialog
  if (route.route === null) { if ($('overlay').classList.contains('show')) closeOverlay(); return; }
  if (route.route === 'tezosx') { openXOverlay(route); return; }
  xState = null; l1 = null;
  $('sprinkleErr').textContent = '';
  renderL1Plan();
  renderWalletState();
  $('confirmPane').style.display = ''; $('successPane').style.display = 'none';
  $('overlay').classList.add('show');
  // move focus into the dialog — the primary action if it's live, else the first control
  setTimeout(() => { const f = focusables(); const pref = f.find(el => el.id === 'connectBtn') || f.find(el => el.id === 'confirmBtn' && !el.disabled) || f[0]; if (pref) pref.focus(); }, 0);
}

/* The Tezos route's table, pot and button. With every address resolved they come from the plan, so each
   row is the exact amount the wallet will be asked for. Until then the rows are an estimate from the
   percentages, and a pot the plan refuses shows no amounts at all (the note says why). */
function renderL1Plan() {
  const split = computeSplit(), built = buildPlan(creators, split, $('amount').value);
  const plan = built.plan, waiting = !plan && built.error.code === 'not-ready';
  l1 = plan ? { plan, key: planKey(plan) } : waiting ? null : { error: built.error.message };
  const est = Math.max(0, +$('amount').value || 0);
  const potText = plan ? formatMutez(plan.potMutez) + ' XTZ' : waiting ? est + ' XTZ' : '—';
  const amountOf = i => (plan ? formatMutez(plan.recipients[i].mutez) + ' XTZ' : waiting ? '≈ ' + (est * split[i] / 100).toFixed(2) + ' XTZ' : '—');
  $('rcptAmt').textContent = potText;
  $('rcptAcross').textContent = creators.length + (creators.length === 1 ? ' creator' : ' creators') + ' · one transaction';
  $('confirmBtn').textContent = plan || waiting ? 'sprinkle ' + potText : 'sprinkle';
  const maxPc = Math.max(...split, 0.0001);
  $('confirmTable').innerHTML = creators.map((c, i) => {
    const short = shortAddr(c.addr);
    const addrLine = (c.name && c.name !== short) ? `<span class="rcpt-addr">${escapeHTML(short)}</span>` : '';
    const driftLine = driftLabel(c, shortAddr) ? `<span class="rcpt-addr warn">${escapeHTML(driftLabel(c, shortAddr))}</span>` : '';
    return `<tr><td><img class="av" src="${escapeHTML(c.avatar || avatarSVG(c.id))}" alt=""><div class="rcpt-who"><span class="rcpt-name">${escapeHTML(c.name)}</span>${addrLine}${driftLine}</div></td><td class="bar-cell"><div class="rbar"><i style="width:${(split[i] / maxPc * 100).toFixed(1)}%"></i></div></td><td>${escapeHTML(amountOf(i))}</td></tr>`;
  }).join('');
  // JS avatar fallback (CSP blocks inline onerror); imgs render in garden order
  [...$('confirmTable').querySelectorAll('img.av')].forEach((img, k) => { const c = creators[k]; img.onerror = () => { img.onerror = null; img.src = avatarSVG(c.id); }; });
  $('confirmTable').parentElement.scrollTop = 0;
  confirmWarnings(est, split);
}

/* advisory notes under the recipient table. Neither blocks sending:
   - an address that never resolved to any name is the one most worth eyeballing,
     especially in a big pasted list (a swapped address looks exactly like this)
   - a big list over a small pot can leave shares too small to be worth the fee */
function confirmWarnings(pot, split) {
  const el = $('confirmWarn'), bits = [];
  const unnamed = creators.filter(c => c.addr && c.name === shortAddr(c.addr)).length;
  if (unnamed) bits.push(`[!] ${unnamed} ${unnamed === 1 ? 'creator has' : 'creators have'} no name. Check ${unnamed === 1 ? 'that address' : 'those addresses'}.`);
  const drifted = creators.filter(c => c._resolverDrift);
  if (drifted.length) bits.push(`[!] ${drifted.length} ${drifted.length === 1 ? 'name/campaign now points elsewhere' : 'names/campaigns now point elsewhere'} — the saved address is still what gets paid (see the table).`);
  const least = pot * Math.min(...split) / 100;
  if (pot > 0 && least < 0.1) bits.push(`[!] Smallest share is ${least.toFixed(2)} XTZ.`);
  el.textContent = bits.join(' ');
  el.style.display = bits.length ? '' : 'none';
}

/* A garden the route refuses (a KT1 mixed with 0x, a TTCrowd campaign that would go through
   Tezos X, Tezos X not enabled...): keep the garden visible, say why, and offer nothing to send. */
function blockedByRoute(reason) {
  xState = null; setXLines(); setBalanceRow(null);
  renderL1Plan();
  $('payingVal').textContent = '—';
  $('confirmWarn').style.display = 'none';
  $('rcptAcross').textContent = creators.length + (creators.length === 1 ? ' creator' : ' creators');
  $('confirmBtn').disabled = true;
  $('walletK').textContent = 'Wallet'; $('walletVal').textContent = '';
  $('confirmNote').textContent = reason; $('sprinkleErr').textContent = '';
  $('confirmPane').style.display = ''; $('successPane').style.display = 'none';
  $('overlay').classList.add('show');
}

/* the Tezos X send. js/tezosx.js re-plans the garden and refuses if it is not what the dialog showed. */
let xSending = false;
async function doSprinkleX() {
  if (!xState || !walletAddr || xSending) return;
  if (pendingSend()) { renderWalletState(); return; }   // an earlier send may be in flight: never send again (SX-01)
  if (recipientCheckView(xState.rcpt, xState.plan, xRcptTag()).block) return;   // still checking, stale, or a 0x refuses
  xSending = true;
  const net = tezosxNet(), btn = $('confirmBtn'), label = btn.textContent, err = $('sprinkleErr');
  const p = payer(), evm = !!p && p.kind === 'evm';
  btn.disabled = true; btn.textContent = 'confirm in your wallet…'; err.textContent = '';
  const restore = () => { btn.textContent = label; renderWalletState(); };
  // recorded right before the wallet is asked, cleared only on a definite outcome (js/pending.js)
  let began = false;
  const beforeSign = () => {
    began = true;
    beginSend({ route: evm ? 'evm' : 'tezosx', net: TEZOSX_KEY, payer: walletAddr, key: xState.key, pot: formatMutez(xState.plan.potMutez), n: xState.plan.recipients.length });
  };
  const onSent = hash => { noteSentHash(hash); btn.textContent = 'waiting for the network…'; };
  let r;
  try {
    r = evm
      ? await executeEvm({ creators, percents: computeSplit(), potText: $('amount').value, shownKey: xState.key, net, from: p.address, provider: p.provider, deps: { beforeSign, onSent } })
      : await executeX({
        creators, percents: computeSplit(), potText: $('amount').value, shownKey: xState.key, net, address: walletAddr,
        deps: {
          getBalance: getBalanceMutez,
          sendOperation: op => wallet.sendOperation(op, TEZOSX_KEY, walletAddr),
          beforeSign, onSent,
          waitForOperation: (api, hash) => waitForOperation(api, hash),
        },
      });
  } catch (e) {
    console.error('[sprinkler x] tezos x send blocked:', e);
    xSending = false;
    if (began) {
      // the wallet had already been asked: whatever threw, the send may have gone out
      restore(); err.textContent = MAY_HAVE_SENT;
      return;
    }
    // an operation that does not match its plan, or a bug, before any wallet prompt: nothing was sent
    restore();
    err.textContent = 'Something went wrong preparing this, so nothing was sent. Close this and try again.';
    return;
  }
  xSending = false;
  if (endsPending(r.status)) settleSend();
  // where a transaction can be looked up: Blockscout for an EVM transaction, TzKT for a Tezos operation
  const txHref = h => (evm ? net.evmExplorer + '/tx/' + h : net.explorer + '/' + h);
  const txText = evm ? 'view on Blockscout ↗' : 'view on tzkt ↗';
  if (r.status === 'refused') { restore(); err.textContent = r.reason; return; }
  if (r.status === 'changed') { restore(); err.textContent = 'Your garden changed while this was open, so nothing was sent. Close this and press sprinkle again.'; $('confirmBtn').disabled = true; return; }
  if (r.status === 'network') { xState.chainOk = false; restore(); err.textContent = ''; return; }
  if (r.status === 'funds') {
    if (evm) { xState.balance = r.check.unknown ? null : r.check.balance * 1_000_000_000_000n; xState.feeWei = r.check.reserve * 1_000_000_000_000n; }
    else xState.balance = r.check.balance;
    restore(); err.textContent = ''; return;
  }
  // Rainbow outside testnet mode says "you need some Tezos X Previewnet" and offers only a close, which reaches us as a
  // cancel (owner, 22 Dec 2026). So a cancel from Rainbow also gets the two settings to check.
  if (r.status === 'cancelled') { restore(); err.textContent = 'you cancelled the transaction' + (evm && isRainbow(payer()) && tezosxNet().testnet ? '. ' + rainbowTips() : ''); return; }
  if (r.status === 'account') { restore(); err.textContent = "Your wallet hasn't allowed this site to use " + shortAddr(walletAddr) + ' on ' + tezosxNet().label + ', so nothing was sent. In the wallet, disconnect this site, then connect again here and retry.'; return; }
  if (r.status === 'error') {
    console.error('[sprinkler x] tezos x send failed:', r.error);
    restore();
    err.textContent = evm ? 'The wallet could not send this, so nothing was sent' + (r.error && r.error.message ? ': ' + r.error.message : '.') + (isRainbow(payer()) && tezosxNet().testnet ? ' ' + rainbowTips() : '') : explainSendError(r.error);
    return;
  }
  if (r.status === 'unknown') {
    // The wallet was asked to sign and gave no clear answer (no hash, a lost connection, an internal error).
    // It may have sent: the send stays recorded and the dialog stays paused (js/pending.js).
    console.error('[sprinkler x] tezos x send outcome unknown:', r.error);
    restore(); err.textContent = MAY_HAVE_SENT;
    return;
  }
  if (r.status === 'unknown-hash') {
    // The wallet signed and returned something that is not an operation hash, so there is nothing safe
    // to link to or to poll. The send may have happened: no second send is offered.
    btn.textContent = label; btn.disabled = true;
    err.textContent = "The wallet reported a result in a form this page doesn't recognise, so it can't confirm it. The transaction may have been sent. Do not send it again; check your wallet's history first.";
    return;
  }
  if (r.status === 'failed') {
    // the network applied nothing: say so plainly, with the reason it gave
    btn.textContent = label; btn.disabled = true;
    err.textContent = `The transaction failed on Tezos X, so no one was paid.${r.outcome.reason ? ' (' + r.outcome.reason + ')' : ''}`;
    $('txLink').href = txHref(r.hash); $('txLink').textContent = txText;
    return;
  }
  if (r.status === 'timeout') {
    // The wallet signed and sent it, but the network has not confirmed it yet. It may still land, so
    // there is no second send button: another press could pay everyone twice.
    btn.textContent = label; btn.disabled = true;
    err.innerHTML = '';
    err.append('The transaction was sent but is not confirmed yet. Do not send it again. Check it here: ');
    const a = document.createElement('a'); a.href = txHref(r.hash); a.target = '_blank'; a.rel = 'noopener'; a.textContent = txText;
    err.append(a);
    return;
  }
  // applied
  const plan = r.plan, n = plan.recipients.length;
  setLastHash(r.hash);
  setShareOpHash(r.hash);
  shareText = shareTextForX(n, plan.recipients.some(x => x.kind === 'evm'));
  $('successLead').textContent = formatMutez(plan.potMutez) + ' XTZ, sprinkled across ' + countWord(n) + (n === 1 ? ' creator' : ' creators') + (tezosxNet().testnet ? ' on ' + tezosxNet().label : '') + '.';
  $('txLink').href = txHref(r.hash); $('txLink').textContent = txText; $('txLink').style.display = '';   // r.hash is a checked operation or transaction hash here
  $('confirmPane').style.display = 'none'; $('successPane').style.display = '';
  saveAfter.reset();
  setCardHint();
  renderGarden(formatMutez(plan.potMutez), tezosxNet().testnet ? 'ON ' + tezosxNet().label.toUpperCase() : '');   // a test network is named; nothing on mainnet
  $('shareX').href = 'https://twitter.com/intent/tweet?text=' + encodeURIComponent(postText('x'));
  $('shareFc').href = 'https://farcaster.xyz/~/compose?text=' + encodeURIComponent(postText('fc'));
  $('shareBs').href = 'https://bsky.app/intent/compose?text=' + encodeURIComponent(postText('bs'));
}

async function doSprinkle() {
  const route = routeFor(creators, tezosxNet(), payerKind());
  if (route.route === null) { blockedByRoute(route.blocked); return; }
  if (onX()) return doSprinkleX();
  if (!recipientsReady() || !walletAddr || !l1 || !l1.plan) return;
  if (payNet().testnet && creators.some(c => c.addr && c.addr.startsWith('KT1'))) { renderWalletState(); return; }
  // re-plan the garden now and send only if it is exactly what the table showed
  const now = buildPlan(creators, computeSplit(), $('amount').value);
  if (!now.plan || planKey(now.plan) !== l1.key) {
    $('sprinkleErr').textContent = 'Your garden changed while this was open, so nothing was sent. Close this and press sprinkle again.';
    $('confirmBtn').disabled = true;
    return;
  }
  const plan = l1.plan, potText = formatMutez(plan.potMutez);
  const recipients = plan.recipients.map(r => ({ addr: r.addr, mutez: r.mutez }));
  const btn = $('confirmBtn'), label = btn.textContent;
  if (pendingSend()) { renderWalletState(); return; }   // an earlier send may be in flight: never send again (SX-01)
  btn.disabled = true; btn.textContent = 'confirm in your wallet…'; $('sprinkleErr').textContent = '';
  beginSend({ route: 'l1', net: getPayNetKey(), payer: walletAddr, key: l1.key, pot: potText, n: plan.recipients.length });
  let hash;
  try { hash = await wallet.sprinkle(recipients, walletAddr); }
  catch (e) {
    btn.textContent = label;
    const m = (e && e.message) || '';
    if ((e && e.errorType === 'ABORTED_ERROR') || /abort|reject|cancel/i.test(m)) {
      settleSend(); renderWalletState();
      $('sprinkleErr').textContent = 'you cancelled the transaction';
    } else if (refusedBeforeSending(e)) {
      settleSend(); renderWalletState();
      $('sprinkleErr').textContent = 'The wallet refused this before sending, so nothing was sent. Check your balance and try again.';
    } else {
      // no clear answer after the wallet was asked: it may have sent. The record stays, so the dialog stays paused.
      console.error('[sprinkler x] send outcome unknown:', e);
      renderWalletState();
      $('sprinkleErr').textContent = MAY_HAVE_SENT;
    }
    return;
  }
  const linkable = isOperationHash(hash);
  if (linkable) { noteSentHash(hash); btn.textContent = 'waiting for the network…'; }
  if (!linkable) {
    renderWalletState();
    $('sprinkleErr').textContent = "The wallet reported a result in a form this page doesn't recognise, so it can't confirm it. The transaction may have been sent. Do not send it again; check your wallet's history first.";
    return;
  }
  const api = apiOf(payNet());
  const outcome = api
    ? await waitForOperation(api, hash, { expect: { payer: walletAddr, recipients } })
    : { state: 'timeout' };
  if (outcome.state === 'mismatch' || outcome.state === 'unknown-hash') {
    renderWalletState();
    $('sprinkleErr').textContent = MAY_HAVE_SENT;
    return;
  }
  if (outcome.state === 'timeout') {
    btn.textContent = label; btn.disabled = true;
    $('sprinkleErr').innerHTML = '';
    $('sprinkleErr').append('The transaction was sent but is not confirmed yet. Do not send it again. Check it here: ');
    const a = document.createElement('a'); a.href = payNet().explorer + '/' + hash; a.target = '_blank'; a.rel = 'noopener'; a.textContent = 'view on tzkt ↗';
    $('sprinkleErr').append(a);
    return;
  }
  if (outcome.state === 'failed') {
    settleSend(); btn.textContent = label; btn.disabled = true;
    $('sprinkleErr').textContent = 'The transaction failed on the network, so no one was paid.' + (outcome.reason ? ' (' + outcome.reason + ')' : '');
    return;
  }
  settleSend();
  setLastHash(hash);
  setShareOpHash(hash);
  const testNet = payNet().testnet ? payNet().label : '';
  shareText = testNet ? shareTextForTest(creators.length, testNet) : shareTextFor(creators.length);
  $('successLead').textContent = potText + ' XTZ, sprinkled across ' + countWord() + (creators.length === 1 ? ' creator' : ' creators') + (testNet ? ' on ' + testNet + '.' : '.');
  $('txLink').href = payNet().explorer + '/' + hash; $('txLink').textContent = 'view on tzkt ↗'; $('txLink').style.display = '';
  $('confirmPane').style.display = 'none'; $('successPane').style.display = '';
  saveAfter.reset();
  setCardHint();
  renderGarden(potText, testNet ? 'ON ' + testNet.toUpperCase() : '');
  $('shareX').href = 'https://twitter.com/intent/tweet?text=' + encodeURIComponent(postText('x'));
  $('shareFc').href = 'https://farcaster.xyz/~/compose?text=' + encodeURIComponent(postText('fc'));
  $('shareBs').href = 'https://bsky.app/intent/compose?text=' + encodeURIComponent(postText('bs'));
}
function closeOverlay() { closeTxMenu(); $('overlay').classList.remove('show'); reconciledAt = 0; xState = null; l1 = null; curRoute = null; const b = $('sprinkleBtn'); if (b) b.focus(); }
/* focus trap helpers — only visible, enabled controls inside the dialog count
   (the hidden pane's buttons have no offsetParent, so they're excluded) */
function focusables() { return [...$('overlay').querySelectorAll('button,a[href],input,[tabindex]:not([tabindex="-1"])')].filter(el => el.offsetParent !== null && !el.disabled); }
$('sprinkleBtn').onclick = openOverlay;
$('confirmBtn').onclick = doSprinkle;
// list actions live in the success footer: "save as list" swaps the footer for the name
// field; "copy list link" copies the same ?to= link as the one under "sprinkle it"
const saveAfter = wireSave({ btn: $('saveAfterBtn'), hide: $('shareFoot'), pane: $('saveAfter'), input: $('saveAfterName'), ok: $('saveAfterOk'), cancel: $('saveAfterCancel') });
$('copyListAfter').addEventListener('click', () => copyShareLink($('copyListAfter'), 'copy list link'));
/* The connected wallet changed (header, dialog, or the wallet itself). A different route means a
   different dialog, so it is rebuilt; otherwise the wallet row, balance and button are redrawn. */
onSession(() => {
  renderNetLabel();
  if (!$('overlay').classList.contains('show') || $('confirmPane').style.display === 'none' || xSending) return;
  const r = routeFor(creators, tezosxNet(), payerKind()).route;
  if (r === null) { closeOverlay(); return; }
  if (r !== curRoute) { openOverlay(); return; }
  if (xState) { xState.balance = undefined; xState.chainOk = undefined; renderWalletState(); if (walletAddr) loadXBalance(); }
  else renderWalletState();
});
$('ovClose').onclick = closeOverlay;
document.querySelectorAll('#netTog button').forEach(b => b.onclick = () => setPayNet(b.dataset.net));
renderNetLabel();
window.addEventListener('sprinklerx:change', renderNetLabel);
/* the payout network toggle is a hidden setting — Mainnet is the default and the
   Network row stays out of the confirm dialog until you press "t" (a testing
   affordance for switching to Shadownet). Ignored while typing in a field. */
let netShown = false;
/* Tezos X network, hidden "t" (dev only): dropdown per docs/prototypes/SprinklerX-Network-Prototype.html */
let txMenuOpen = false;
let txTogEvents = false;

function closeTxMenu(restore = false) {
  const m = $('txTogMenu'), t = $('txTogTrigger');
  if (!m || m.hidden) return;
  m.hidden = true;
  txMenuOpen = false;
  if (t) {
    t.setAttribute('aria-expanded', 'false');
    if (restore) t.focus();
  }
}

function openTxMenu(focusIndex) {
  const m = $('txTogMenu'), t = $('txTogTrigger');
  if (!m || !t) return;
  const opts = [...m.querySelectorAll('.xnet-option')];
  m.hidden = false;
  txMenuOpen = true;
  t.setAttribute('aria-expanded', 'true');
  const i = focusIndex ?? Math.max(0, opts.findIndex(o => o.dataset.tx === TEZOSX_KEY));
  if (opts[i]) opts[i].focus();
}

function renderTxTog() {
  const lab = $('txTogLabel'), m = $('txTogMenu');
  const net = NETS[TEZOSX_KEY];
  if (lab && net) lab.textContent = net.label || TEZOSX_KEY;
  if (m) {
    for (const o of m.querySelectorAll('.xnet-option')) {
      o.setAttribute('aria-selected', String(o.dataset.tx === TEZOSX_KEY));
    }
  }
}

function chooseTxNet(key) {
  closeTxMenu(true);
  if (key !== TEZOSX_KEY && !xSending && TEZOSX_KEYS.includes(key)) setTezosxNet(key);
}

function wireTxTogOptions() {
  const m = $('txTogMenu');
  if (!m) return;
  const opts = [...m.querySelectorAll('.xnet-option')];
  opts.forEach((option, index) => {
    option.onclick = () => chooseTxNet(option.dataset.tx);
    option.onkeydown = e => {
      switch (e.key) {
        case 'ArrowDown': e.preventDefault(); opts[(index + 1) % opts.length].focus(); break;
        case 'ArrowUp': e.preventDefault(); opts[(index + opts.length - 1) % opts.length].focus(); break;
        case 'Home': e.preventDefault(); opts[0].focus(); break;
        case 'End': e.preventDefault(); opts[opts.length - 1].focus(); break;
        case 'Enter': case ' ': e.preventDefault(); chooseTxNet(option.dataset.tx); break;
        case 'Escape': e.preventDefault(); closeTxMenu(true); break;
        case 'Tab': closeTxMenu(false); break;
        default: break;
      }
    };
  });
}

function buildTxTog() {
  const m = $('txTogMenu');
  if (!m) return;
  m.replaceChildren(...TEZOSX_KEYS.map(key => {
    const li = document.createElement('li');
    li.className = 'xnet-option';
    li.role = 'option';
    li.tabIndex = -1;
    li.dataset.tx = key;
    const name = document.createElement('span');
    name.textContent = NETS[key].label || key;
    const check = document.createElement('span');
    check.className = 'xnet-check';
    check.setAttribute('aria-hidden', 'true');
    li.append(name, check);
    return li;
  }));
  wireTxTogOptions();
  renderTxTog();
  if (txTogEvents) return;
  txTogEvents = true;
  const t = $('txTogTrigger'), sw = $('txSwitcher');
  if (!t || !sw) return;
  t.onclick = e => { e.stopPropagation(); txMenuOpen ? closeTxMenu() : openTxMenu(); };
  t.onkeydown = e => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      openTxMenu(e.key === 'ArrowUp' ? Math.max(0, TEZOSX_KEYS.indexOf(TEZOSX_KEY) - 1) : TEZOSX_KEYS.indexOf(TEZOSX_KEY));
    }
  };
  document.addEventListener('pointerdown', e => { if (txMenuOpen && sw && !sw.contains(e.target)) closeTxMenu(); });
  document.addEventListener('focusin', e => { if (txMenuOpen && sw && !sw.contains(e.target)) closeTxMenu(); });
}

function setTezosxNet(key) {
  if (key === TEZOSX_KEY || xSending || !TEZOSX_KEYS.includes(key)) return;
  setTezosxKey(key); renderTxTog(); renderNetLabel();
  console.info('[sprinkler x] Tezos X network:', key);
  if ($('overlay').classList.contains('show') && $('confirmPane').style.display !== 'none') openOverlay();
  else renderWalletState();
}
buildTxTog();
/* One hidden Network row (`t`): L1 gardens get the Shadownet/Mainnet toggle, Tezos X gardens the dropdown.
   openOverlay() calls this once the route is known, so a garden that gains or loses a 0x swaps the control. */
function applyNetRow() {
  const x = curRoute === 'tezosx';
  const row = $('netRow'), tog = $('netTog'), sw = $('txSwitcher');
  if (row) { row.style.display = netShown ? '' : 'none'; row.classList.toggle('xnet', x); }
  if (tog) tog.style.display = x ? 'none' : '';
  if (sw) sw.style.display = x ? '' : 'none';
  if (!netShown || !x) closeTxMenu();
}
applyNetRow();
document.addEventListener('keydown', e => {
  if ((e.key !== 't' && e.key !== 'T') || e.metaKey || e.ctrlKey || e.altKey) return;
  const t = e.target; if (t && /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName)) return;
  netShown = !netShown; applyNetRow();
});
$('overlay').addEventListener('click', e => { if (e.target === $('overlay')) closeOverlay(); });
// Esc closes; Tab cycles within the dialog so focus never escapes behind the overlay
$('overlay').addEventListener('keydown', e => {
  if (!$('overlay').classList.contains('show')) return;
  if (e.key === 'Escape') { e.preventDefault(); closeOverlay(); return; }
  if (e.key !== 'Tab') return;
  const f = focusables(); if (!f.length) return;
  const first = f[0], last = f[f.length - 1];
  if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
  else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
});
$('dlBtn').onclick = () => { try { const a = document.createElement('a'); a.download = 'my-garden.png'; a.href = $('gardenCanvas').toDataURL('image/png'); a.click(); } catch (e) { console.error('[sprinkler x] card export failed (tainted canvas?):', e); $('sprinkleErr').textContent = "couldn't export the card — try again"; } };

/* two separate abilities, checked separately:
   - shareFiles: the system share sheet can take the PNG (mostly phones) → "Share card"
   - copyImage: the clipboard can take a PNG (desktop browsers) → the social buttons copy
     the card as they open the post, and the caption under the card says so.
   Phones post the image through the share sheet (pasting there is clumsy), so where
   both exist, Share card wins and nothing is copied automatically. */
const CAN = {
  shareFiles: (() => { try { return !!(navigator.canShare && navigator.canShare({ files: [new File([new Blob(['x'])], 'x.png', { type: 'image/png' })] })); } catch (e) { return false; } })(),
  copyImage: !!(navigator.clipboard && navigator.clipboard.write && window.ClipboardItem),
};
const autoCopy = CAN.copyImage && !CAN.shareFiles;

/* the card's PNG, snapshotted every time the card is drawn — Safari only allows the
   clipboard write if it starts inside the click, so the image has to be ready (or at
   least promised) before the click, not built after it */
let cardBlob = null, cardBlobP = null;
window.addEventListener('sprinklerx:card', () => {
  cardBlob = null;
  cardBlobP = new Promise(res => { try { $('gardenCanvas').toBlob(b => { cardBlob = b; res(b); }, 'image/png'); } catch (e) { res(null); } });
});

const HINT = 'Sharing copies this card. Paste it into your post.';
const PASTE = /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent) ? '⌘V' : 'Ctrl+V';
function setCardHint(state) {
  const h = $('cardHint'); clearTimeout(h._t); h.className = 'cardcap';
  if (!state) { h.textContent = autoCopy ? HINT : ''; return; }
  h.classList.add(state);
  h.textContent = state === 'ok' ? `Card copied. Paste it into your post (${PASTE}).` : "Couldn't copy the card. Download it instead.";
  h._t = setTimeout(() => setCardHint(), 8000);
}
/* started synchronously in the click; the post opens through the link's own target=_blank
   navigation in that same click and never waits on this. Only says "copied" once the
   write has actually resolved (the user mostly sees it on coming back to the tab). */
function copyCardForPost() {
  if (!autoCopy) return;
  try {
    const item = new ClipboardItem({ 'image/png': cardBlob || cardBlobP.then(b => b || Promise.reject(new Error('no card image'))) });
    navigator.clipboard.write([item]).then(() => setCardHint('ok'), e => { console.warn('[sprinkler x] card copy failed:', e); setCardHint('bad'); });
  } catch (e) { console.warn('[sprinkler x] card copy failed:', e); setCardHint('bad'); }
}
['shareX', 'shareFc', 'shareBs'].forEach(id => $(id).addEventListener('click', copyCardForPost));

/* native share sheet WITH the card image — where it exists, the one-tap way to post the
   actual PNG. Hidden where the browser can't share files. */
async function shareCard() {
  const blob = cardBlob || (cardBlobP && await cardBlobP);
  if (!blob) { $('sprinkleErr').textContent = "couldn't build the card image"; return; }
  const file = new File([blob], 'my-garden.png', { type: 'image/png' });
  if (!(navigator.canShare && navigator.canShare({ files: [file] }))) { $('sprinkleErr').textContent = 'image sharing isn’t supported here — use ↓ Download card'; return; }
  try { await navigator.share({ files: [file], text: postText('x') }); } catch (e) { /* user dismissed the sheet */ }
}
if (CAN.shareFiles) { $('shareImg').hidden = false; $('shareImg').onclick = shareCard; }
