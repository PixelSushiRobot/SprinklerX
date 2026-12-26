# Handoff: where Sprinkler X stands, and how to continue

Written for the next agent (or person). Read this first, then `docs/MVP.md` (the scope that was worked),
then `docs/TEZOSX_SPIKES.md` (every measured result). `docs/PLAN.md` is the older, wider plan.
Last updated 18 Dec 2026 (the summary sections; the 2 Dec text below them is kept where still true). Everything here is a **test-network prototype**: nothing has touched Etherlink
mainnet, and the contract is not audited. Its Michelson code is formally verified for conservation and its refusals
(22 Dec, `proofs/README.md`); the gateway, the EVM side and the app are not.

## What this project is

Sprinkler (https://sprinkler.psr.fyi) splits one tez donation across 1 to 100 creators in one transaction.
Sprinkler X (https://sprinklerx.psr.fyi) is a port to **Tezos X**, where one chain has a Tezos (Michelson)
side and an EVM side that can call each other atomically. The goal: let a Tezos wallet pay `0x` recipients
and, later, an EVM wallet pay `tz` recipients, in one all-or-nothing transaction, while keeping everything
the original does (five split methods, `.tez`/objkt/hack.tez/Teztree search, TTCrowd campaigns, `?to=`
links, saved lists, the garden card). It is a plain static site: no bundler, no build step.

## What works (verified)

| Capability | Evidence |
|---|---|
| A Tezos wallet pays a garden with `0x` recipients on Previewnet, in one call to SprinklerTz | Temple: 3 sends on chain. Kukai web: 1 send on chain through the app. Checked with `contracts/e2e.mjs`: every recipient got exactly its signed share, no one else was paid, the contract held 0. |
| A garden of only `tz` addresses is paid exactly as before, on Tezos L1 | Headless-browser checks with a stubbed wallet. **Never sent for real on mainnet** (it spends real tez). |
| One bad `0x` recipient refuses the whole garden and pays no one | Temple and Kukai both refused; `e2e.mjs verify --nothing` showed nothing moved. |
| An EVM wallet pays `tz`, mixed and `0x` gardens through the gateway, **in the app** | Rainbow: a 2 `tz` + 2 `0x` garden from the live site, `e2e.mjs verify` every line PASS (14 Dec). Rabby: paid from the live site (14 Dec, e2e not run). All-`0x` from an EVM wallet: script only (`docs/TEZOSX_SPIKES.md`, case C). MetaMask: paid from the live site after disconnecting and reconnecting the site in MetaMask (14 Dec, tx `0xa38d857b…f059`); MetaMask 13.55's bug #47773 refuses the first send until then, see "Queued 14 Dec". |
| A `0x` that can't receive tez is caught before the wallet opens | Rainbow and Rabby (14 Dec): stopped in the dialog with the "can't receive tez" note. Not re-checked with Temple or Kukai. |
| Kukai web opens its Previewnet build on the Tezos X route, and sends | 18 Dec (owner), Octez Connect 5.0.5 plus the original `js/kukai-link.js` from `e06faa5`; sends land (owner, 22 Dec). |
| The header and the dialog show the connected wallet's name, icon and address | Owner, 16–18 Dec (Rabby, Temple, Kukai). |
| Names and avatars for a pasted `0x` | Unit tests plus stubbed-browser checks. Not seen on the live site. |

## What does NOT exist yet (so you do not assume it)

- **No Solidity splitter.** An EVM wallet paying `0x` recipients goes EVM → gateway → SprinklerTz → gateway → EVM.
  It works, but costs millions of gas even for 2 recipients.
- **MetaMask 13.55 needs one disconnect and reconnect** on a network a site added (MetaMask bug #47773): the first send
  is refused until the site is disconnected in MetaMask and connected again. The app tells the user so. Confirmed 14 Dec.
- **The formal proofs cover SprinklerTz's Michelson only** (Mi-Cho-Coq, 22 Dec, `proofs/README.md`): one transfer per
  entry, amounts sum to `AMOUNT`, and an empty list, more than 100 entries or a zero amount is refused. Not covered: the
  gateway's `%call_evm`, the EVM side, the app's split math, gas, and whether Mi-Cho-Coq matches the Tezos X node.
- **Nothing sent on Etherlink Shadownet or Mainnet yet.** Both now have the Michelson interface and NAC (Ganesha, 21 Aug
  2026), the same protocol as Previewnet and the same gateway `%call_evm` type (read from the nodes, 22 Dec). That makes
  them likely, not proven, to behave like Previewnet; check on Shadownet before any mainnet step.
- **Typed EVM names** resolve only as exact identities (`vitalik.eth`, `.base.eth`, `.lens`, `.farcaster`):
  identity and platform must match, the row shows the resolved `0x`, and that address is pinned. Prefix search was
  deliberately rejected as unreliable and dangerous (look-alike names).
- **Kukai mobile, Umami, a `0x` smart-contract wallet that accepts tez**: untested.
- **The 85-recipient gas failure on the EVM to Tezos route is unexplained.** At 85 or more brand-new `tz` recipients
  the gas estimate failed with out-of-gas on Previewnet (30 Nov 2026), though 84 worked (43M gas). On Etherlink Mainnet (25 Dec 2026) 84 brand-new `tz` recipients failed and 83 succeeded. The product cap is 80 on every route.
- **The fixed refusal message has not been seen in a real wallet.** It names the failing `0x` for Temple's
  error and says "didn't say why" for Kukai's. It is tested against Temple's real pasted error only. It is now
  the fallback: the `0x` pre-check (`js/evmcheck.js`) should stop the garden first.
- **The share card does not name the paying wallet** (owner, 19 Dec 2026). Everyone is a "creator", and every
  test-network send names its network in the post, the success line and on the card; a mainnet send names none.

## Where things are

```
index.html, css/, js/        the app. js/ = native ES modules, loaded directly by the browser
  plan.js micheline.js route.js tezosx.js chain.js token.js evm-address.js keccak.js evmprofile.js
  kukai-link.js              the Tezos X route (README.md has one line on each)
  evmwallet.js evmtx.js evmsend.js evmcheck.js   the EVM wallet route
  session.js walletbar.js    one wallet session (Tezos or EVM) and the header wallet button
  overlay.js                 the confirm dialog; the Tezos X branch is under "Tezos X route"
contracts/                   SprinklerTz (sprinkler_tz.tz), deploy/test/shape/e2e scripts, deployments.json
test/                        unit tests (npm test) and test/browser/ (stubbed-wallet browser suites)
docs/TEZOSX_SPIKES.md        every measurement, with what it does NOT show
docs/spike-scripts/          the throwaway scripts behind them (reference only, will not run as is)
SECURITY_AUDIT.md            inherited audit + a "Tezos X additions" section with open risks
```

Network and contract facts live in `js/config.js` (`NETS.previewnet`) and `contracts/deployments.json`
(a unit test fails if they disagree).

## How to verify the current state (about 2 minutes, no wallet, no key)

```
cd test && npm install
npm test                  # about 150 unit tests
npm run browser           # the test/browser/ui-*.mjs suites, stubbed wallet; needs Chrome: npx playwright-core install chromium
node mutate.mjs           # about 125 deliberate code breakages; every one should be CAUGHT (slow)
cd ../contracts && npm install
node deploy.mjs previewnet --verify   # the deployed code still matches the pinned hash
```

`npm run browser` proves the page hands the wallet the right operation. It does **not** prove a real wallet
accepts it; that was done by hand, so re-check with real wallets after any change to `js/wallet.js`,
`js/micheline.js` or `js/tezosx.js`.

## Secrets and funded test accounts

The throwaway Previewnet keys are in `/tmp/sprinklerx-spike/keys.json` on the original machine, **outside the
repo and never committed** (`.gitignore` blocks `keys.json`, `*.key`, `.env*`). If that file is gone, make new
ones; they are free (faucet: https://faucet.previewnet.tezosx.nomadic-labs.com).
- Tezos `tz1hkhDoYWckAWhNyvjkvVojZ2w4fwvdeeyi` (about 10.4 tez on 2 Dec): deploys and runs `contracts/test.mjs`.
- EVM `0xcDf628FFB461d6b3daa1E6fE9AA898f7C7a32cBA` (about 6.9 XTZ): the EVM spike.
- Wallets the owner used by hand: Temple `tz1ghSu5zo6Z3W2n3z9fBBw9sCX9KF7Uc9xx`, Kukai
  `tz2D6CBZpnmwdpSURANB7Cq8gG4ViSmEYeyP`. They belong to the owner; do not expect to sign with them.
- Deploy and tests read the key from the `SPRINKLERX_TZ_KEY` environment variable. Never write it to disk or
  print it.

## Things that will bite you (each cost time once)

1. **Wallet network encoding.** Use `{ type: 'custom', name: 'tezosx-previewnet' }`. Temple rejects the typed
   `tezosx-previewnet`; Kukai accepts both. Kukai answers with the typed form even when asked for the custom
   one, so `accountOnNet` accepts either.
2. **Kukai web opens the mainnet wallet** unless `js/kukai-link.js` rewrites it. 5.0.5's wallet list has no
   Previewnet link for Kukai. The SDK opens a **blank window first and then sets its location**, so the rewrite
   wraps the window `window.open` returns; checking only the URL passed to `window.open` misses it (it is blank).
   **Octez Connect 5.0.6 does not fix it for this app** (16–18 Dec): its Previewnet link is keyed by the typed
   network name, the app asks for `custom`, and Kukai web there goes through WalletConnect. So the app stays on
   **5.0.5 with the original rewrite from `e06faa5`**. Before moving to a newer SDK, test Kukai web on a `0x`
   garden by hand. Do not switch to the ECAD Beacon fork: ECAD is unfunded, and the owner chose Octez Connect.
3. **An unfunded wallet and a refused recipient both look like `PARAMETERS_INVALID` in Kukai.** The app checks
   the balance first and says so; keep doing that.
4. **The gateway accepts bad `0x` input** (wrong checksum, no `0x` prefix, the zero address). The contract adds
   no check, so `js/evm-address.js` is the only defence. Never weaken it.
5. **Units.** The contract takes mutez. A `0x` recipient is credited `mutez x 10^12` wei. Compute everything in
   BigInt mutez; a wei amount that is not a multiple of 10^12 is truncated.
6. **Gas.** An EVM-side call to the gateway costs millions of gas even for 2 recipients. Set gas from
   `eth_estimateGas` explicitly; a wallet default will fail. Estimation fails with "missing revert data" if the
   account cannot cover pot plus fee, and also when a recipient refuses, so read the nested error.
7. **Public RPCs return 503 under bursts.** Read sequentially and retry (`contracts/lib.mjs` `retry`).
8. **`packDataBytes` is not a strict type checker** (it packs a string where mutez belongs). The strict check
   is the node, via `contracts/shape.mjs`.
9. **In the agent shell tool, avoid multi-line heredocs and big inline scripts**: they hang the terminal. Write
   files with the editor tool, and keep each edit under about 6000 characters.
10. **The mutation and browser suites stub the network.** A pass says nothing about Previewnet being up or a
    real wallet accepting the call.

## Suggested next steps, in order

Rewritten 18 Dec 2026. Done since 2 Dec, so not listed: the `0x` pre-check (`js/evmcheck.js`, 10 Dec; its
measurements are in `docs/TEZOSX_SPIKES.md`), the EVM wallet route in the app (13–14 Dec, Rainbow confirmed end to
end), the L1 route on the new rounding (14 Dec), and the Octez Connect 5.0.6 check (16–18 Dec: it did not fix Kukai
for this app, so the app stays on 5.0.5 with `js/kukai-link.js`; trap 2).

1. **Real-wallet re-checks (owner, small).** Temple and Kukai on a garden of 1 `tz` plus
   `0x2306c83638bECFf7F567d5b330602D0dDb5780af`: the dialog should name it and block sending before the wallet
   opens, as it did for Rainbow and Rabby. Temple on Shadownet (all-`tz` garden) still connects and sends.
   MetaMask once #47773 is fixed: the send should go through without the disconnect and reconnect.
2. ~~**The share text and garden card.**~~ Done (19 Dec, owner): everyone is a "creator", and every test-network send
   names its network in the post, the success line and on the card by its own name ("ON TEZOS X PREVIEWNET", "ON SHADOWNET"; 20 Dec).
3. **Formal verification of SprinklerTz.** State: the emitted transfers sum to exactly `AMOUNT`, and the contract
   keeps nothing. Try Mi-Cho-Coq. If it will not build or lacks an instruction, say so and fall back to a
   mechanised proof of the arithmetic plus the existing tests, labelled honestly. Needed before step 5. In progress (20 Dec): `proofs/` and `.github/workflows/proof.yml`, Mi-Cho-Coq dev pinned at `89f955e1`; step 1 (Mi-Cho-Coq parses and type-checks the deployed file) **passed 21 Dec** (proof run 5, about 3 min); step 2
   (conservation) **passed 22 Dec** (run 17); step 3 (refusals) **passed 22 Dec** (run 19). Done, see `proofs/README.md`.
4. **A Solidity splitter**, only if gas matters: today an EVM wallet paying `0x` recipients routes through
   Michelson and costs millions of gas even for 2 recipients. The garden cap is 80 on every route.
   A new contract to write, deploy and test.
5. **Etherlink mainnet**, after 3 (done), the Shadownet step below, and a solid test/e2e bar (an independent
   audit is recommended when available, but not treated as the only blocker).
   **Next (picked 22 Dec 2026): Etherlink Shadownet Testnet**, the testnet that tracks the mainnet kernel. Read-only
   check done 22 Dec: protocol `PsUshuai`, gateway `KT18oDJ…` with the same `%call_evm` type, EVM gateway
   `0xff00…0007`, EVM chain 127823. `contracts/lib.mjs` now knows `etherlink-shadownet`. Steps: (a) owner funds a
   throwaway tz1 there: Tezos Shadownet faucet (faucet.shadownet.teztnets.com) to that tz1 on L1, then the bridge at
   shadownet.bridge.etherlink.com/tezos, "Michelson" tab, "Connect Tezos" (deposits to the same tz1; docs.etherlink.com
   "Bridging"
   for the Michelson interface; deploy needs at least 0.3 tez); (b) `npm run deploy -- etherlink-shadownet`, then `--verify`; (c)
   `npm test -- etherlink-shadownet` (the 19 contract cases; one, "a failing 0x", uses `0x2306c836…80af`, a contract
   without `receive()` that exists on Previewnet only: give it a Shadownet equivalent first, or that case will
   fail); (d) only then add the network to `js/config.js` and the
   **22 Dec (owner): (a) to (c) done.** Deployed `KT1BnEzWJZeuUqNUuNCLDPPGHgjkxQUtHzea` (op `ooZhB2V9…`), `--verify`
   matches the pin. Contract tests: 18 passed; the refusing-recipient case failed because its Previewnet address is an
   empty account on Shadownet, as expected. That address is now per network (`refusingEvm` in `contracts/lib.mjs`);
   without one the case is SKIPPED, not failed. `contract Refuse {}` deployed on Etherlink Shadownet (Remix, owner,
   22 Dec) at `0x1433d0A331287b7ef693160dEF75800A7e3D53F6`, set as `refusingEvm`. To do:
   rerun `npm test -- etherlink-shadownet`: **19 passed, 0 failed (owner, 22 Dec).** Then (d).
   app, as a hidden test option like Shadownet L1.
6. **Smaller:** Kukai mobile and Umami tests; update the site and GitHub
   description now that EVM wallets work; measure the EVM route's limit for `0x` recipients.

## To verify (queued from sessions that could not run code)

Some sessions run in a tool with no node, npm or browser. Those sessions do NOT ask the owner to run tests;
they add each pending check here instead. A session that can run code works through this list, records the
result, and deletes the lines that pass. Pushes also run `npm test` and `npm run browser` in GitHub Actions
(`.github/workflows/test.yml`), so a green check there covers the first two items below.

Queued 2 to 10 Dec 2026:
- [x] Passed in CI, run #4 (commit fc8d6b3, 10 Dec): `npm test` and `npm run browser`, including ui-m.mjs.
- [x] `cd test && npm test`: new `evmcheck.test.mjs` (9), `recipient-check-view.test.mjs` (8), `evmtx.test.mjs` (11),
      plus the new `evmRpc` / `evmChainId` / `evmGateway` asserts in `config.test.mjs`.
      First CI run (10 Dec, commit 8120526): 153 of 155 passed. The 2 failures were fixed after it: a reply
      with both `result` and `error` now counts as unknown (evmcheck.js), and one evmtx test changed the wrong recipient.
      Second run (commit a179d94): all 155 unit tests passed, and every older browser suite passed with the shared EVM
      stub. Only ui-m.mjs failed: it pasted the garden as one comma-separated line, but the search box takes one
      address per Enter, so the sprinkle button stayed off. Fixed to paste one address per call.
      Third run (commit 00061f0): unit tests and all older suites passed; in ui-m.mjs the refusing-recipient case
      passed in full. The other three cases failed only because the suite left the default 90 XTZ pot while the stub
      wallet holds 5 XTZ ("Add test XTZ to continue"). Fixed: each case sets a 1 XTZ pot first.
- [x] `npm run browser`: new suite `ui-m.mjs` (0x pre-check: refusing, node down, node hanging, all fine), and
      every older suite still passes with the shared EVM-node stub in `ui-check.mjs`.
- [x] `node mutate.mjs`: all 81 caught, CI run #6 (commit f10c177, 10 Dec, run by hand). 25 new cases added 10 Dec for `js/evmcheck.js` (8), `recipientCheckView` (4) and
      `js/evmtx.js` (13), 81 in total. Not run yet: start it from the Actions tab ("tests" > Run workflow), which
      runs the `mutate` job. Every line should say "caught"; a SURVIVED or SKIPPED line is a gap to fix.
- [x] The JSON-RPC error code for a refusal was never recorded (the check matches the message only). One real
      `eth_estimateGas` to `0x2306c83638bECFf7F567d5b330602D0dDb5780af` with a value settles it.
      14 Dec (owner): with Rainbow and Rabby, a garden with this address is stopped in the dialog with the "can't
      receive tez" note, before the wallet opens. The code itself is still unrecorded: read it from the browser's
      Network tab (the eth_estimateGas reply from evm.previewnet).
      Recorded 14 Dec (owner): `{ code: -32005, message: "execution reverted", data: "0x" }`. Added as a fixture in
      `test/evmcheck.test.mjs`. The check still matches the message only, on purpose: -32005 is "limit exceeded" on
      many nodes, so matching the code would turn a rate limit into a false refusal (a test now covers that).
- [x] CI: `evmcheck.test.mjs` with the recorded reply and the -32005 rate-limit case (green in the 14 Dec run).
- [x] (covered 14 Dec by the Rainbow e2e run below) On chain: build calldata with `buildEvmSplitTx` (js/evmtx.js) in place of `build()` in
      `docs/spike-scripts/evm-spike.mjs`, send cases A to C from the throwaway EVM key, check with `contracts/e2e.mjs`.
- [x] Live site, Temple/Kukai: a garden with the refusing address is stopped before the wallet opens (owner, 10 Dec).

Queued 10 Dec 2026 (EVM wallet route, step 1: `js/evmwallet.js`, not yet used by the app):
- [x] (green in CI, 14 Dec) CI: new `test/evmwallet.test.mjs` (16 tests: discovery, cleaning names and icons, switch / add chain,
      a wallet that claims to switch but does not, declines, connect, getActiveEvm).
- [x] (Rainbow, 13-14 Dec) With a real EVM wallet (once the dialog uses it): the wallet is listed, connecting adds Tezos X Previewnet
      if missing and switches to it, and declining shows a plain message. Try one wallet that already has the chain.

Queued 12 Dec 2026 (EVM wallet route, step 2: `js/evmsend.js`, not yet used by the app):
- [x] (green in CI, 14 Dec) CI: new `test/evmsend.test.mjs` (18 tests: good send, changed garden, no route, over 80, faulty builder,
      wrong chain, funds against the 0.03 XTZ floor and the estimated fee, unreadable balance, refusing recipient,
      other estimate failures, decline, bad hash, reverted receipt, timeout with one send only).
- [x] CI: `test/evmsend.test.mjs` passed, run #9 (commit 5d0f758, 12 Dec). `evmwallet.test.mjs` passed, run #7 (bfbca5c).
- [x] Mutation cases for `js/evmwallet.js` (11) and `js/evmsend.js` (16) added 12 Dec, 108 in total: all caught (owner ran it, 12 Dec).

Queued 13 Dec 2026 (EVM wallet route, step 3: the app uses it). Owner decisions: a wallet button in the header next to
the theme toggle, the same picker in the confirm dialog when not connected, the last choice remembered, and a Tezos
wallet connects on the network the current garden needs.
- New `js/session.js` (the one connected wallet, shared by header and dialog; restores a remembered wallet that is
  still connected, never prompts), `js/walletbar.js` (header button, menu, shared picker). `js/route.js`: an EVM wallet
  always pays through Tezos X, even for an all-tz garden. `js/overlay.js`: picker in the wallet row, EVM balance and
  chain check, "switch network", EVM send with a Blockscout link. `js/store.js`: remembers { kind, evm wallet }, no address.
- [x] CI green 13 Dec (owner). `npm test` (new route and routeFor cases) and `npm run browser`, including the new `ui-n.mjs` (header, picker by
      brand, add + switch chain, all-tz garden paid by an EVM wallet, reload keeps it, wrong chain, decline, low funds,
      disconnect, "last used", Tezos connect on the garden's network). The 11 older suites must still pass: the dialog's
      Tezos option keeps the id `connectBtn`.
      Run #11 (commit 1d749f8): 192 unit tests passed; 11 of 13 suites passed. 2 checks failed, both in the tests: ui-b's
      "never names a wallet brand" still enforced the old rule (now: brands only inside the wallet list), and ui-n's
      fake wallet icon was an SVG without xmlns, which browsers can't draw, so the page removed it. Both fixed.
- [x] (folded into the 111-case run below) `node mutate.mjs` (Run workflow): 1 new route case, 109 in total.
- [x] Real wallets on the live site: MetaMask or Rabby listed by name and icon; connecting adds Tezos X Previewnet and
      switches; an all-tz and a mixed garden paid from it; then `contracts/e2e.mjs` on the hash. Temple/Kukai from the
      header still work, and reconnect when a 0x is added.
      14 Dec (owner): Rabby paid from the live site, tx 0x9e0e7742472a06cff9e1884391ccfb950e7dac80d611e638f0d357867d1fcb7c
      (e2e not run on it; the Rainbow e2e run covers the route). Temple still works. Declining in the wallet shows the dialog's
      usual decline message.
- Known gaps: (18 Dec: a Tezos wallet's name and icon are now shown, from `walletBrand()` in `js/wallet.js`); the card names the test network but not the wallet, by choice (19 Dec).
      (Test-network sends are marked on the card and in the post: see "What does NOT exist yet".)
- [x] On chain, once the dialog uses it: a real EVM wallet pays a mixed garden on Previewnet, then `contracts/e2e.mjs`
      confirms each share. This also covers the older `buildEvmSplitTx` on-chain item.
      13 Dec: Rainbow paid a garden from the live site (testnet mode on). `e2e.mjs verify` now also takes the 0x hash
      an EVM wallet returns: it reads the transaction from the EVM node, checks it succeeded and went to the gateway,
      decodes the call with `js/evmtx.js` (`decodeCall`, `unpackSplitParameter`), takes the pot from the value sent,
      then runs the same balance checks as for a Tezos send. Not yet run. Steps, from `contracts/` (no key needed):
      `node e2e.mjs prepare rb 2 2`, paste the printed line into the app, set a pot, pay from Rainbow, copy the 0x hash
      from the success screen link, `node e2e.mjs verify rb 0x…`. Expect every line PASS.
      14 Dec (owner): run on a Rainbow send, every line PASS. The EVM wallet route is confirmed end to end on Previewnet.

Queued 13 Dec 2026 (Rainbow could not connect). On the live site Rainbow, which does not ship Tezos X Previewnet,
failed with "The wallet could not connect: Chain Id not supported"; adding the network by hand in Rainbow made it work.
Cause: Rainbow refuses the switch with that message and code -32603, not the 4902 "unknown chain" code, and
`ensureChain` only added the chain after 4902. Now `js/evmwallet.js` tries the add after any refused switch except a
decline (4001) or "a request is already open" (-32002). If the add fails too, the new code ADD_FAILED shows the
details to add the network by hand (`manualChainText`: name, RPC, chain ID 128064, XTZ, Blockscout), in the header
(`js/walletbar.js`, `addFailedText`) and on the dialog's "switch network" button (`js/overlay.js`).
- [x] CI: `evmwallet.test.mjs` (old "any other switch error" test now covers -32002 plain and nested; new: Rainbow's
      wording leads to an add, a failed add is ADD_FAILED, a declined add stays REJECTED, the by-hand details).
      `ui-n.mjs` cases 5b (Rainbow wording, chain added) and 5c (add refused, details shown, then switching works).
- [x] `node mutate.mjs` (Run workflow, 14 Dec: passed): the old "add after any switch error" case is replaced by 3 (busy, ADD_FAILED,
      declined add), 111 in total.
- [x] Live site with Rainbow, Previewnet removed from its networks first: connecting asks Rainbow to add the network
      and then switches. If Rainbow refuses the add instead, the message lists the network details. Record which.
- Rainbow (owner, 13 Dec): with Previewnet added, the dialog read the right balance, but Rainbow itself refused the send
      for "not enough" funds until its testnet mode was turned on; then the send worked. Rainbow treats Previewnet as a
      testnet and doesn't count its balance outside that mode. The site can't see the mode, so nothing to fix in code.
      Added: when the connected EVM wallet is Rainbow (rdns me.rainbow*, or the name), the dialog's ready note says to
      turn on testnet mode first. `js/session.js` now keeps the wallet's id (`walletId`) for this.
- [x] Live site with Rainbow: the ready note shows the testnet-mode hint; with another EVM wallet it doesn't (ui-n checks the latter).
      14 Dec (owner): the hint shows. Removing Previewnet first: connecting makes Rainbow offer to add it (no ADD_FAILED),
      but Rainbow adds it as mainnet unless its Testnet box is ticked on that screen. EIP-3085 has no field to mark a
      testnet, so the site can't tick it. Added: under Rainbow in the wallet list (header and dialog), the line "If it
      asks to add Tezos X Previewnet, tick Testnet". `isRainbow` moved to `js/walletbar.js` (shared with the dialog).
- [x] CI: ui-n "no Rainbow add-network hint under another wallet". 14 Dec: passed (after fixing a broken `shortAddr` line in walletbar.js).
- [x] Live site with Rainbow, Previewnet removed again: the Testnet line shows under Rainbow in the wallet list (14 Dec).

Queued 14 Dec 2026 (owner chose it as the next step): the plain Tezos route now pays from the plan. A garden with
only tz recipients used the old `payoutMutez` (floor each share, remainder to the largest) and showed shares
rounded to 2 decimals, so the table was not what the wallet signed, and the split could differ by a few mutez from
the Tezos X route. Now `js/overlay.js` builds the plan with `js/plan.js` when the dialog opens (`renderL1Plan`, state
`l1`): the table, pot, button and success line show exact amounts; while an address resolves the rows are an
estimate marked "≈" and switch to the plan once it resolves; a pot the plan refuses (too small for 1 mutez each,
not a plain number, more than 6 decimals) blocks sending with the plan's reason. Just before the wallet opens the
garden is re-planned, and a different plan sends nothing ("Your garden changed…"), as on Tezos X. `payoutMutez` is
removed. Not in `test/mutate.mjs`: overlay.js has no unit tests, so the browser suite covers the guard.
- [x] CI: `ui-l1.mjs` new checks (too-small and "1e2" pots blocked; exact amounts summing to the pot; a changed
      garden sends nothing; the wallet gets exactly the shown amounts). Other suites should be unchanged.
- [x] Live site with a Tezos wallet, all-tz garden of 3, pot 1: the table shows amounts like 0.333333 / 0.333334,
      and the wallet's confirm screen shows the same.
      14 Dec (owner): CI passed; on Shadownet the wallet was asked for the same amounts as the table, operation
      oooWyQzaw5zpHpHFt3QUHXApv7QK34ySQ5YMsVgUY9PVWsuFvPe.

Queued 14 Dec 2026 (MetaMask could not send). On the live site MetaMask added Previewnet, then the send failed with
"The requested account and/or method has not been authorized by the user" (EIP-1193 code 4100). Likely cause (not
confirmed in MetaMask's own logs): MetaMask grants a site its accounts per network, and the grant made at connect
was for the network MetaMask was on then, not Tezos X. Now `js/evmwallet.js` has `authorizeAccount` (quiet
`eth_accounts`, then one `eth_requestAccounts`); `connectEvm` calls it after switching to Tezos X, and `executeEvm`
(`js/evmsend.js`) calls it just before signing. A 4100 on the send itself gets one ask and one retry. If the wallet
still won't allow the account, nothing is sent and the new status `account` shows: "Your wallet hasn't allowed this
site to use 0x… on Tezos X Previewnet…" (`js/overlay.js`).
- [x] CI: `evmsend.test.mjs` (4 new: no grant → asked once then sent; already granted → no prompt; declined or
      another account → nothing sent; 4100 → one retry, a second 4100 is `account`), `evmwallet.test.mjs` (3 new:
      MetaMask-style per-network grant, one ask for other wallets, `authorizeAccount`).
- [x] (superseded below) `node mutate.mjs` (Run workflow): 4 new cases.
- [x] (covered by the retest below) Live site with MetaMask: disconnect the site in MetaMask first, connect, sprinkle. Expect MetaMask to ask to
      allow the account on Tezos X Previewnet (at connect, or just before signing), then the send to go through.
      Rainbow and Rabby should be unchanged (no extra prompt).
      Retest 14 Dec (owner): still refused. Console: 4902 on the first switch (expected, then the add), then 4100
      twice, so the account check passed and the retry ran. Confirmed cause: MetaMask 13.55.0 regression, issue
      #47773 (https://github.com/MetaMask/metamask-extension/issues/47773, open, Sev1). When a site adds a network,
      MetaMask permits it with an empty account list, so every send there is 4100 while eth_accounts and
      eth_requestAccounts still list the account. Their workaround: disconnect the site in MetaMask and connect
      again. Changed: after a 4100 the retry asks for a fresh connection (`wallet_requestPermissions`, falling back
      to eth_requestAccounts where it's not supported); whether that repairs the grant in 13.55 is not confirmed.
      If it doesn't, the dialog now says to disconnect the site in the wallet and connect again, and names the
      MetaMask bug only when the connected wallet is MetaMask (`isMetaMask` in `js/walletbar.js`).
- [x] CI: `evmsend.test.mjs` "MetaMask 13.55: a fresh connection…" and the updated 4100 test; `evmwallet.test.mjs`
      updated `authorizeAccount` test (fresh connection, fallback, declined).
- [ ] `node mutate.mjs`: 5 cases for this (one replaced, one added), 116 in total.
      14 Dec, tests run 26 (owner): unit tests green; mutation 113 caught, 3 not. SURVIVED "connect without a grant
      on Tezos X" (no test where the Tezos X grant fails) and "connect with no usable address" (the later grant check
      also threw NO_ACCOUNT, so the test could not tell); SKIPPED "report a decline as an error" (its line changed).
      Fixed: new evmwallet test "connect fails NO_ACCOUNT when the wallet will not allow the account on Tezos X";
      the bad-account test now also checks no network change is asked for; the skipped case points at the new line.
      Rerun expected: 116 caught.
- [x] Live with MetaMask, Previewnet already added: sprinkle. Record which happens: (a) a MetaMask connect prompt,
      then the send goes through; or (b) the "disconnect this site" message, after which disconnecting in MetaMask,
      connecting again here and sprinkling works.
      14 Dec (owner): disconnecting and reconnecting MetaMask made the send work, tx
      0xa38d857b078c3a7eaf6577fc41c1efa47bafb41d0b5bed47bcfebfb4a92cf059. MetaMask now works on Previewnet.
      Owner, same day: removed the "If it asks to add Tezos X Previewnet, tick Testnet" line under Rainbow in the
      wallet list (`js/walletbar.js`) and its ui-n check. The testnet-mode note in the dialog stays.

Queued 14 Dec 2026 (owner, after the MetaMask fix):
- Rainbow tips moved: the dialog's ready note no longer mentions Rainbow (every wallet sees "Test network only. Your
  wallet has the final say."). When a send from Rainbow fails, the error ends with `RAINBOW_TIPS`
  (`js/walletbar.js`): "Using Rainbow? Check two things in Rainbow, then try again: Tezos X Previewnet is set as a
  Testnet in its network settings, and Testnet mode is turned on." Other wallets don't see it.
- Phantom stays in the wallet list (owner, 15 Dec 2026, reversing a same-day removal): it says "unsupported
  network" when asked to add Previewnet, which is enough, and it will work once Phantom supports Previewnet. If its
  add fails, the dialog shows the add-it-by-hand details (ADD_FAILED).
- [ ] CI: unit tests and browser suites after the Rainbow-tips change (no new tests).
- [ ] `node mutate.mjs` (Run workflow): 116 in total; confirms the 3 fixed above.
- [ ] Live: Rainbow with Testnet mode off → the failed-send message
      ends with the two tips; the ready note no longer mentions Rainbow.
- Owner, 15 Dec 2026: no wallet icons anywhere (the list and the header button), since Phantom's didn't show;
  names only. Stacked wallet boxes in the list share one border (`.wpick-item + .wpick-item { margin-top: -1px }`,
  hovered/focused box lifted so its accent border shows). ui-n now checks that no icon is drawn.
- [ ] Live: the wallet list with two or more EVM wallets installed shows one line between boxes, and hovering
      a box outlines all four sides.
- Owner, 15 Dec 2026 (wallet list and header):
  - Headings stay "Tezos wallet" and "EVM wallet" (owner corrected 15 Dec: "remove wallet" meant wallet names).
    Names drop a trailing "Wallet" (`brandName` in `js/walletbar.js`: "Rabby Wallet" -> "Rabby"), in the list and
    the header. The Tezos option reads "Connect Tezos Wallet" with no note under it.
  - The header wallet button is 32px tall: the theme toggle's outer box (30px buttons in a 1px border). A first try
    at 30px came out 2px short.
  - The header menu is at most 100vw - 16px wide, and `placeMenu()` (`js/walletbar.js`) shifts it right when its left
    edge would pass the screen, on open and on resize.
  - Phantom was missing from the list. The live code had no Phantom filter, so the likely cause is timing: the
    list was found once per page, 0.4 s after asking, and a wallet that answered later (or loaded after the page)
    never showed. The list now asks again every time it opens (`listEvmWallets({ refresh: true })`). Not confirmed.
- [ ] CI: ui-n new checks ("Connect Tezos Wallet", names without "Wallet", button height vs the toggle's box, menu
      inside a 360px screen).
- [ ] Live: Phantom shows in the list (if not, run in the console
      `addEventListener('eip6963:announceProvider', e => console.log(e.detail.info.name)); dispatchEvent(new Event('eip6963:requestProvider'))`
      and see whether Phantom answers at all); on a phone-width window the menu stays on screen.
- Owner, 16 Dec 2026: icons are back, in the list and on the header button. The icon filter (`safeIcon`,
  `js/evmwallet.js`) now also accepts an SVG sent as plain or percent-encoded text (`data:image/svg+xml,…`), which
  it used to refuse; the likely reason Phantom's icon never showed (unconfirmed). Safe because icons are only set
  as img.src, where an SVG can't run scripts.
- [ ] CI: `evmwallet.test.mjs` icon filter (plain SVG accepted; png without base64, empty SVG, javascript: refused);
      ui-n icon check back.
- [ ] Live: Phantom's icon shows. 16 Dec (owner): it still didn't. Phantom announces rdns `app.phantom`, a
      3708-character `data:image/png;base64,iVBORw0KGgo…` icon, so the plain-SVG guess was wrong. Now `safeIcon`
      removes whitespace inside a base64 payload before checking (likely cause, unconfirmed), and a refused icon is
      logged as "[sprinkler x] wallet icon refused: <name> <start> <length>". If Phantom's icon is still missing
      and nothing is logged, the icon passed the check and the image failed to load instead.
      16 Dec (owner), later: still refused after the whitespace fix ("Phantom data:image/png;base64,iVBORw0KGgo…
      3708"). Now the base64 payload is also percent-decoded before checking (`%3D`, `%2B`; likely cause,
      unconfirmed), and the console line ends with "bad characters: U+…" naming exactly what failed. If it still
      fails, that list says what to allow next (e.g. base64url `-` `_`, which browsers don't accept anyway).
- [ ] CI: `evmwallet.test.mjs` percent-encoded base64 icon accepted; decoded `<` and broken `%ZZ` refused;
      `badIconChars` output. Mutation (117 cases): the icon-filter case now targets `iconOf` (its old line was
      gone, so it would have been skipped), plus new cases for the percent-decoding and the trim.
- [x] Live: Phantom's icon shows after the trim (owner, 24 Dec 2026: it works). 16 Dec (owner): the log said "not a base64 image" with a line
      break before "data:", so Phantom's icon starts with whitespace; `safeIcon` now trims the whole string first
      (the whitespace and percent-decoding changes above were not the cause, but are kept since browsers accept
      both). A miss now logs the first characters as U+ codes.
- Owner, 16 Dec 2026: wallet names are shown exactly as each wallet announces them ("Rabby Wallet", "Temple
  Wallet", "MetaMask", "Rainbow"). The 15 Dec trimming of "Wallet" and the "Temple (EVM)" name are removed
  (`brandName` deleted).


Queued 16 Dec 2026 (owner asked to check the release): Octez Connect 5.0.6 is out (11 Dec, `latest`, signed tag,
npm provenance). It is 5.0.6-rc.2 plus wallet list v1.0.7, which has the Kukai web link for Tezos X Previewnet
(PR #96). Its behaviour changes don't touch this app: stricter `requestSignPayload` checks and `sendNotification`
lengths (not used here), Safari desktop-wallet links in the same tab, and wallet-side peer checks. Done:
`SDK_VERSION` 5.0.5 → 5.0.6 in `js/wallet.js`; the Kukai rewrite removed (`js/kukai-link.js` and
`test/kukai-link.test.mjs` to delete, the import and `setKukaiLink` call in `wallet.js`, `kukaiLink` in
`config.js`, its mutation case; `test/config.test.mjs` now expects no `kukaiLink`). Mutation: 115 cases.
- [x] (moot: the two files were restored 18 Dec, see below) CI after deleting the two files.
- [x] Live, Tezos X garden (has a 0x): Kukai web opens `previewnet.tezosx.kukai.app` (not `wallet.kukai.app`),
      connects and sends. If it opens the mainnet wallet, restore the two files and the three lines.
      **17 Dec: it opened the mainnet wallet (owner).** 5.0.6's Kukai entry keys the Previewnet link by the
      typed name `tezosx-previewnet` (and points at `previewnet.kukai.app`), while the app asks for `custom`,
      so the SDK falls back to `links.mainnet`. Restored `js/kukai-link.js` (now also covering link-element
      clicks, which 5.0.6 uses instead of `window.open`), `test/kukai-link.test.mjs`, `kukaiLink` in
      `config.js`. Recheck live that Kukai web opens `previewnet.tezosx.kukai.app`.
      **18 Dec: still the mainnet site, and no `wallet link` console line** after also catching link
      clicks and dropping old pairings. 5.0.6 lists Kukai web as WalletConnect (`verify.walletconnect.org`
      appeared), so the rewrite never sees the link. `SDK_VERSION` set back to 5.0.5 in `js/wallet.js`,
      keeping the rewrite (the 2 Dec on-chain pair). Recheck live: Kukai web on a `0x` garden, then Temple.
      **18 Dec, fixed (owner): Kukai web opens `previewnet.tezosx.kukai.app` and connects.** The 17 Dec rewrite of
      `kukai-link.js` was the problem: it only checked the URL passed to `window.open`, but the SDK opens a blank
      window and sets its location afterwards. Restored the original `js/kukai-link.js` and
      `test/kukai-link.test.mjs` from `e06faa5` unchanged, wired as before (`setKukaiLink(NETS[key].kukaiLink ||
      null)` in `ensure()`). Also reverted that day: network switching clears only the active account again
      (removing all peers and accounts wiped WalletConnect's session records: "No matching key"); kept: each
      cleanup step times out after 3 s, and the replaced client's events are ignored.
- [x] (22 Dec) The 18 Dec restore (commit `4b79d32`) also **deleted `test/mutate.mjs` and five test suites**:
      `evmwallet`, `route`, `keccak`, `split`, `evm-creator`. From 18 to 22 Dec CI did not test wallet discovery, icon
      safety, chain switching, routing or Keccak. All six restored from `646a1c4` (mutate.mjs from `b7313f0`, its last
      version). Changed on restore: `routeLabel('tezosx')` is now "Tezos X Previewnet" (20 Dec rename); the wallet-name
      mutant now targets `walletName` (17 Dec), plus one new case and a new `walletName` test. Added back the Kukai
      case. 119 cases; every pattern checked against `js/` by hand, run below.
- [x] (22 Dec, tests run #68, commit `03c3c14`, run by hand) `npm test` passed (3m 26s) and `node mutate.mjs`: **all 119
      mutants caught**, none skipped (7m 40s).
- [x] Live: Kukai web sends on a `0x` garden: after the 18 Dec restore it connects, signs and the operation lands
      (owner, confirmed 22 Dec).
- [x] Live: Temple on Previewnet and on Shadownet (all-tz garden) still connect and send (owner, 22 Dec: both work).

## The owner's standing preferences

- Address labels (owner, 20 Dec 2026), in text users see:
  - **"0x" for the address format**: a specific address the user pasted or sees, and paste or validation
    messages ("paste a tz or 0x address", "This 0x address can't receive tez: 0xd8dA…6045").
  - **"EVM" for the kind of creator**, and when counting them ("2 creators, Tezos and EVM", "each EVM creator",
    the EVM tag in the confirm table), matching "Tezos wallet / EVM wallet".
  - Not "Ethereum" (these accounts are on Tezos X, not Ethereum) and not "Etherlink" for now.
  - Code names, the `%evm` entrypoint and the technical docs keep saying "0x".
- Recipients are "creators" in every post, success line and card (owner, 19 Dec 2026). Test-network sends name
  their network by its own name ("Tezos X Previewnet", "Shadownet", no "testnet"; owner, 20 Dec 2026: the audience
  knows them) in the post, success line, card and dialog; no card names the paying wallet.

- Wallet wording (owner, 11 Dec 2026, replaces "never a wallet brand"): describe features and actions generically
  ("Tezos wallet", "EVM wallet", "connect your EVM wallet"). When the person picks from a list of installed or
  supported wallets, show each wallet's own name and icon (e.g. MetaMask, Rabby, Rainbow). Once connected, show
  the connected wallet's name too when it is known. The network follows from who pays and who is
  paid; users should not pick it (the old hidden `t` toggle for Shadownet still exists and is left alone).
- Be honest about what was verified and how: separate "seen on chain", "tested with a stub" and "reported".
- Tezos X defaults to **Tezos X Mainnet** (`TEZOSX_DEFAULT_KEY = 'etherlink'`); **Previewnet** and **Tezos X Shadownet** stay reachable via **`t`** → dropdown. The wallet still adds chain 42793 as Etherlink Mainnet, and Shadownet as Etherlink Shadownet Testnet.
  Real tez on Etherlink when that network is selected; L1 mainnet unchanged for all-`tz` gardens.
- Step by step: do one thing, show the result, stop. Ask before expanding scope.


### 22 Dec 2026: EVM route security review (`SECURITY_AUDIT.md`, "EVM wallet route")

- [x] Fixed (High): the send could go out on another chain if the wallet's network changed after the first check.
      The chain is now checked again right before `eth_sendTransaction`, and the transaction carries
      `chainId: 0x1f440`. Fixed (Low): a receipt whose `from`/`to` are not the sender and the gateway is never shown
      as success. 3 new tests in `test/evmsend.test.mjs`, 4 new mutation cases (123 in total).
- [x] Pushed; Run workflow: mutation check passed (owner, 22 Dec).
- [x] Live (owner, 22 Dec): Rabby (`0xe6f38beb…`), MetaMask (`0x03040e5e…`) and Rainbow (`0xbbc72f43…`) each sent with the
      `chainId` field. Rainbow only with testnet mode on: without it, Rainbow says "you need some Tezos X Previewnet"
      and offers only a close, which the page saw as a plain cancel. Now a cancel from Rainbow on the EVM route also
      shows RAINBOW_TIPS (`js/overlay.js`, `js/walletbar.js`). Confirmed live (owner, 22 Dec): the tip shows on cancel.
- [x] (22 Dec) `npm ci` in `test/` reported 2 high advisories (dev tooling only, not shipped). Not identified (no npm
      here); likely `ws`, pulled in by `ethers`. Bumped `ethers` 6.17.0 → 6.18.0 (latest; it pins `ws` 8.23.1, other
      dependencies unchanged) in `test/package.json` and `package-lock.json`, checksums from the npm registry. Push,
      then check the `npm ci` step. Closed: tests run #72 (commit `35c8631`): "found 0 vulnerabilities", tests passed.

### 22 Dec 2026: Etherlink Shadownet in the app (hidden test option)

- [x] Contract on Etherlink Shadownet: `KT1BnEzWJZeuUqNUuNCLDPPGHgjkxQUtHzea`, code matches the pin, contract tests 19/19
      (owner). Refusing `0x` there: `0x1433d0A331287b7ef693160dEF75800A7e3D53F6` (`contract Refuse {}`).
- [x] App (owner picked "hidden toggle"): `NETS['etherlink-shadownet']` in `js/config.js`; `TEZOSX_KEY` is now a live
      binding set by `setTezosxKey`, Previewnet by default. Press "t" in the dialog: under "Network" a new "Tezos X" row
      picks Previewnet or Etherlink Shadownet; an open dialog is rebuilt for the new network. Every "Tezos X Previewnet"
      in the UI now reads the chosen network's own name. The `0x` pre-check cache is per network (it was not: a
      Previewnet answer could have been reused). Tests in `config.test.mjs` and `evmcheck.test.mjs`, 2 mutation cases
      (125 in total). The row is in `index.html` (txRow, after netRow); browser suite `test/browser/ui-o.mjs`, and the
      browser stub now also fakes the Etherlink Shadownet EVM node.
- [x] Tests run #77 (commit `e2ac77a`, 22 Dec): 214 unit tests pass, every browser suite passes (ui-o.mjs: 11 checks),
      and `node mutate.mjs`: all 125 mutants caught. (Run #75 failed first: share.test.mjs evaluated the post text without
      `tezosxNet`, and the pushed deployments.json lacked the Shadownet entry. Both fixed.)
- [x] One row at a time (owner, 22 Dec: both rows after "t" was confusing): `applyNetRow()` in `js/overlay.js` now shows
      the Tezos X row only for a garden paid on Tezos X, and the payout Network row only for an L1 garden; `openOverlay()`
      calls it once the route is known. ui-o.mjs and ui-g.mjs each check that the other row stays hidden. Tests run #78
      (commit `6dc5d86`, 23 Dec) passed (unit and browser; the mutate job runs only by hand, so it was skipped). Owner checked by hand: only the matching row shows.
- [x] Live on Etherlink Shadownet (owner, 23 Dec; checked on TzKT and Blockscout):
      (1) Temple, Tezos account `tz1ghSu5zo6Z3W2n3z9fBBw9sCX9KF7Uc9xx`: op `oojVaQPS4S4LNRakXL1BS3LG22LDSgGjFqCvw19bZPYWEDRa8i9`,
      applied: 0.1 tez to `KT1BnEz…` `%split`, 0.05 to `tz2EUKZsvv2ksmkPXnvAwfcwA49ADkSWj7hC` and 0.05 via `%call_evm` to
      `0xE1d2eC2E7012EB6791B026BA700723AEF152B0BA`. Temple needs the custom network added first (Settings, Networks, RPC
      `https://michelson.etherlink.shadownet.octez.io`: a node address, not a page). Pitfall seen: Temple's built-in
      "Etherlink Shadownet Testnet" is its EVM network; its balance is the 0x account's, so the dialog rightly showed
      0 tez for the tz1 until it was funded through the bridge's Michelson tab.
      (2) MetaMask `0x012C6934d9e8e1422A48Af53948754b58F373169`: tx `0x33f8296d754c1953d3114ff1d3f1545e514f4c328afa5ada8f7d5ed166706df3`,
      status ok: 0.1 tez to the gateway `0xff…07`, calling `KT1BnEz…` `%split` with the same two recipients.
      (3) A garden with the Refuse address `0x1433…53F6` is blocked before any wallet opens.
- Known gap, accepted (owner, 23 Dec: the testnets are only for testing; the goal is that everything works on mainnet):
  Kukai web has no known Etherlink Shadownet build, so Kukai is not redirected there and will likely refuse. Not tested.
- [x] Where to get tez when the balance is short (owner, 23 Dec; CI not yet run): `fundLink()` and `shortNote()` in
      `js/tezosx.js`. A network can list a `bridge` and a `faucet` (js/config.js); a Tezos wallet is linked to the bridge,
      an EVM wallet to the faucet, else whichever exists, else no link. Etherlink Shadownet now has both (its faucet
      only funds 0x accounts); Previewnet has only its faucet. Tests run #82 (commit `8faec32`, 24 Dec) passed (unit and browser; mutate
      skipped, by hand only); owner checked the dialog by hand. For mainnet, give the Tezos X network its real bridge
      and no faucet, and reword "test XTZ". Tests in `tezosx-ui.test.mjs`, 2 mutation cases (127 in total).
      Layout (owner, 23 Dec: the link on the Balance row wrapped, in default blue; then "the balance should just be
      balance"): the row now shows only the balance, "3.895582 XTZ". What the send needs and where to get more moved
      into the note under the send button, which replaces the old "Add test XTZ to continue.": "This send needs about
      90.03 XTZ. Get test XTZ from the faucet." or, for a tz account sent to a bridge, "This send needs about 90.03 XTZ
      in this tz account. Add test XTZ with the bridge (Michelson tab). Your wallet's EVM balance doesn't count here."
      The amount is the balance check's `need` (pot plus fee reserve). `.note a` (css/style.css) keeps the note's
      lighter colour, underlined, darker on hover.
      Browser checks updated in ui-c, ui-h and ui-n (the link is in #confirmNote, none on #balVal).

### 24 Dec 2026: mainnet readiness (prepared, nothing live)

- [x] **Etherlink Mainnet checked, read-only**: `michelson.etherlink.mainnet.octez.io` answers chain id
      `NetXohUVN5QWR4f`, protocol `PsUshuai`, and the gateway `KT18oDJ…` that `sprinkler_tz.tz` hard-codes exists there
      with the same `%call_evm` type as on Shadownet. So the contract deploys unchanged.
- [x] **`NETS.etherlink` in `js/config.js`, switched off**: `enabled: false`, no `contract`, no faucet, `bridge` set,
      endpoints from docs.etherlink.com (Michelson and EVM network information). `TEZOSX_KEYS` now lists only enabled
      Tezos X networks, so it cannot be picked, and `routeFor` would block it anyway. Test in `config.test.mjs`.
- [x] **Mainnet wording on the Tezos X route** (it only ever said "test"): the ready note says "Your wallet signs. Your
      XTZ stays yours." (the L1 mainnet text), the low-balance note says "XTZ" not "test XTZ", and the post, the success
      line and the card name no network, as on L1 mainnet. **Bug fixed on the way:** the card said "ON TEZOS X
      PREVIEWNET" even on Etherlink Shadownet; it now names the chosen test network.
- [x] Stale mutation case fixed: the "just the balance" change on 23 Dec removed the line it targeted (it would have
      been SKIPPED, counted as survived). 3 new cases, 129 in total. Tests run #83 (commit `e64b32e`, 24 Dec): unit and
      browser passed. Tests run #84 (by hand, same commit, 24 Dec): unit, browser and mutate all passed, 129 mutants
      caught. `e64b32e` is the commit frozen for the audit (docs/AUDIT_BRIEF.md).
- [x] **`docs/AUDIT_BRIEF.md`**: scope, invariants, known gaps and how to run everything, for the auditor.
- [x] **Etherlink mainnet** (25 Dec 2026; audit recommended, not a gate):
      - Deploy + `--verify`: `KT1AEod8NZNXunVHFniau1V6kWXZsgeDMdST`, op
        `ooHYPDgc4tiBMEGEY9M9LFWMNNdhdCPdAg2k1BTV5k2kbfiJ5fy`; `deployments.json` + `js/config.js` enabled.
      - **Temple** → `0x`: [op `onwiZNsN…`](https://etherlink.tzkt.io/onwiZNsN5hW4LuCDXCD72kkgpq56kHqZfNCTqCDE3Bp69Eq6F7P) applied, 0.1 tez.
      - **MetaMask** → `tz`: [tx `0x0cfb…2bca2`](https://explorer.etherlink.com/tx/0x0cfb887ca8a147a156219e3f357359f29e9234553018d57f30a4d911add2bca2),
        gateway → `KT1AEod8…` `%split`.
      - Tezos X dev picker: `docs/prototypes/SprinklerX-Network-Prototype.html` → shipped as dropdown (`5081f3d`).
      - **Default Tezos X network (owner, 25 Dec):** **`TEZOSX_DEFAULT_KEY = 'etherlink'`** in `js/config.js` (production).
        Press **`t`** → dropdown to use Previewnet or Etherlink Shadownet with test tez.
      - **Rabby** mixed `tz`+`0x` on Etherlink (25 Dec): [tx
        `0x51bdb49…6cebe`](https://explorer.etherlink.com/tx/0x51bdb49cd987384d7b41b2f0a80abe8a62a70de3da6e47acc9750eac6446cebe),
        chain 42793, 0.1 XTZ → gateway → `KT1AEod8…` `%split` (Michelson `tz` + `0x` legs).
- [x] Real all-`tz` send on Tezos L1 mainnet (owner, 24 Dec 2026, "same as before when we ported from Sprinkler"):
      op `oojPm3cAwEwpX5dfmmZCA5TK5miCMaaXpCbqUBNYfX8ZKx55564`, level 16384734, applied: 0.1 tez from
      `tz1ghSu5…c9xx` to `tz2EUKZs…j7hC`, fee 642 mutez. One recipient, so one transfer in the batch; a multi-recipient
      L1 batch is the code inherited from Sprinkler, unchanged.

### 24 Dec 2026: fixes from the AI-assisted review (`docs/reviews/2026-12-24-ai-review-e64b32e.md`)

The review of `e64b32e` is preliminary and AI-assisted, not the independent audit. Owner's decisions
(24 Dec): saved lists and drafts pay the saved address and only look the name up for display, with a marker when it
changed (SX-03); a TTCrowd campaign in a garden that would go through Etherlink is blocked, and every combination
that does not work is blocked in one route check (SX-05); share links default to `?op=<hash>` (addresses only, equal
split, pot left to the reader), and hand-written `?to=` links keep working. Order: SX-01, SX-02 + SX-04, SX-03,
SX-05, `?op=`.

- [x] **SX-01, a second payment after an unclear send** (tests run #51690405874, 25 Dec: unit, browser and
      mutate all passed, 139 mutants caught):
  - `js/tezosx.js execute` and `js/evmsend.js executeEvm`: once the wallet has been asked, no hash or an error that
    does not say it came before broadcasting is `unknown`, not `error`. `refusedBeforeSending` (Tezos: wrong network,
    Beacon pre-broadcast error types, the node's simulation refusals) and `refusedBeforeSendingEvm` (EIP-1193 4200,
    4900, 4901, -32602, "insufficient funds") are the only ways to "nothing was sent". Both executors take
    `deps.beforeSign` (called right before the wallet prompt) and `deps.onSent(hash)`.
  - `js/pending.js` (new): the send is recorded in local storage (`sprinklerx-pending`, in memory if storage is off)
    before the wallet is asked, on all three routes, and cleared only on a definite outcome (`endsPending`). While it
    is there, every redraw of the dialog (`applyPendingGuard` in `js/overlay.js`) turns send off and says "Your last
    sprinkle (…) may have been sent, so sending is paused", with a link to the hash if there is one and an
    "I've checked: it wasn't sent" button. Closing, reconnecting and reloading do not clear it. With a hash, the
    network is asked once per dialog opening and an applied or failed answer ends the pause.
  - The L1 route had the same gap ("transaction failed — check your balance and try again" for any error, button
    back on): it now records the send too, and a lost response pauses it.
  - Tests: `tezosx.test.mjs` and `evmsend.test.mjs` (which errors are unknown vs refused; beforeSign/onSent order),
    `pending.test.mjs` (new), browser suite `ui-p.mjs` (new: lost response on Tezos X and L1, close, reopen, reload,
    a forced click, the override, a confirmed hash ending the pause, a refusal and a cancel not pausing). Mutation:
    4 stale cases rewritten, 10 added, 139 in total. Run #87 (commit `5deae4c`, by hand): unit and browser passed
    (ui-p.mjs included); mutate caught 138 of 139. Survivor: "store a hash of the wrong shape". The read-back check
    hid it, so pending.test.mjs now also checks what is written to storage.
- [x] **SX-02 + SX-04, bind the wallet to the reviewed payment and confirm the right send** (CI not yet run):
  - **SX-02:** `accountOnNet` rejects contradictory wallet network metadata (e.g. `mainnet` + `tezosx-previewnet`).
    `wallet.sendOperation` and `wallet.sprinkle` refuse to sign if the active account is no longer the payer the
    dialog showed (`ACCOUNT_CHANGED`, treated as refused-before-sending).
  - **SX-04:** Tezos X waits on TzKT only after verifying the applied group is a `%split` to the configured contract
    from the payer with the frozen plan (`js/chain.js`). EVM waits on a receipt whose `from`/`to` are present and
    match, then checks `eth_getTransactionByHash` value and calldata against the built transaction. A mismatch is
    `unknown-hash`, never success. L1 now waits for confirmation and checks the batch before the success screen; a
    non-hash wallet response no longer shows success.
  - Tests: `config.test.mjs`, `chain.test.mjs`, `tezosx.test.mjs`, `evmsend.test.mjs`, `payer.test.mjs`; mutation
    cases added (147 in total, local run).
- [x] **SX-03, saved lists and drafts pay the stored address** (commit `0612048`):
  - `js/pinned.js`: rebuild creators from stored `{ input, address, name }`; payment uses `address`, tokens are for
    display. `restoreRecipients()` in `search.js` replaces `addMany()` for list load and draft restore; `?to=` links
    still live-resolve via `addMany()`.
  - `js/api.js`: live lookup for `.tez` / campaign slug sets `_resolverDrift` when it differs from the pin; `addr` stays
    pinned. Garden tiles, confirm table and warning rows show a marker.
  - Tests: `pinned.test.mjs`, `ui-d.mjs` updated for pin-not-token behaviour.
- [x] **SX-05, block gardens that cannot work on the chosen route** (commit `59ce6c2`):
  - `js/route.js`: TTCrowd campaigns (`_slug`) are L1-only; if the garden would be paid through Tezos X (a 0x recipient
    or an EVM wallet), the route is refused with a plain reason. KT1-with-0x blocking stays in the same module.
  - `routeFor` passes the network label into the message. Tests in `route.test.mjs`.
- [x] **`?op=` share links** (commit `ec65e9e`, CI passed):
  - After a successful sprinkle, `setShareOpHash` makes `shareURL()` emit `?op=<hash>` instead of `?to=`. Loading
    `?op=` calls `loadFromOp()` (addresses from chain, equal split, pot blank). Hand-written `?to=` links unchanged.
  - `js/oplink.js`, `recipientsFromSplitOperation` / `recipientsFromL1Operation` in `js/chain.js`. Tests: `oplink.test.mjs`.
- [x] **SX-06, revalidate recipients in the frozen plan** (commit `9022533`, CI passed):
  - `js/plan.js` `validateRecipient()` at the end of `buildPlan()`: EIP-55 0x, tz/KT1 shape, no zero address, no
    duplicates after canonicalization. Tests in `plan.test.mjs`.
- [x] **SX-08, stale 0x pre-check on network/plan change** (commit `371c945`, CI not yet run):
  - `evmRecipientCheckTag()` and dialog generation in `js/overlay.js`; `recipientCheckView` ignores mismatched tags.
    Tests in `recipient-check-view.test.mjs`.
- [x] **SX-07, document SprinklerTz internal operation order** (commit `a07dfcc`):
  - Comments in `sprinkler_tz.tz` and `js/micheline.js`; `proofs/README.md`. Contract reject cases for refusing
    `0x` first vs second in the list (`contracts/cases.mjs`).
- [x] **SX-09, proof scope vs public invariants** (commit `6d36131`):
  - Table in `proofs/README.md`; clarified invariants in `docs/AUDIT_BRIEF.md` and `SECURITY_AUDIT.md`. Mainnet
    wording: audit recommended, not sole gate (`HANDOFF.md`).
- [x] **AI review queue** (SX-01–SX-09): complete on `main` as of 25 Dec 2026.
- **Mutation (25 Dec 2026, local):** 147 mutants, **5 survived** (`?op=` share default, `oplink` L1 import, two `api.js`
  pin-drift cases; etherlink-disabled case updated in `mutate.mjs` to match live config). Re-run via Actions `mutate` job.
