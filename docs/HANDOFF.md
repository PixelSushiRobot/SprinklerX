# Handoff: where Sprinkler X stands, and how to continue

Written for the next agent (or person). Read this first, then `docs/MVP.md` (the scope that was worked),
then `docs/TEZOSX_SPIKES.md` (every measured result). `docs/PLAN.md` is the older, wider plan.
Last updated 2 Dec 2026. Everything here is a **test-network prototype**: nothing has touched Etherlink
mainnet, and the contract is not formally verified or audited.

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
| An EVM wallet can pay `tz`, mixed and `0x` gardens through the gateway | **Script only, not the app:** 4 sends from a throwaway key, `docs/TEZOSX_SPIKES.md` ("EVM wallet -> SprinklerTz v1"). |
| Names and avatars for a pasted `0x` | Unit tests plus stubbed-browser checks. Not seen on the live site. |

## What does NOT exist yet (so you do not assume it)

- **No EVM wallet route in the app.** The spike proved it can work; there is no `evm.js` and no EIP-6963 picker.
- **SprinklerTz is not formally verified.** It enforces `sum == pot`, 1 to 100 recipients and no zero amounts.
  The planned Mi-Cho-Coq proof was never started (Mi-Cho-Coq looked maintained in Nov 2026, Coq 9.2).
- **Nothing on Etherlink mainnet.** Mainnet runs an older kernel: no `materialize_alias`, and `tz1` EVM aliases
  derive differently. Do not assume Previewnet results hold there.
- **Typed EVM names** (`vitalik.eth` to an address) are not supported, only a pasted `0x`. Prefix search was
  deliberately rejected as unreliable and dangerous (look-alike names).
- **Kukai mobile, Umami, a `0x` smart-contract wallet that accepts tez**: untested.
- **The 85-recipient limit on the EVM to Tezos route is unexplained.** At 85 or more brand-new `tz` recipients
  the gas estimate fails with out-of-gas, though 84 worked (43M gas). Use 80 as the ceiling until understood.
- **The fixed refusal message has not been seen in a real wallet.** It names the failing `0x` for Temple's
  error and says "didn't say why" for Kukai's. It is tested against Temple's real pasted error only.
- **Nobody has looked at the dialog's layout.** Only the logic was tested.

## Where things are

```
index.html, css/, js/        the app. js/ = native ES modules, loaded directly by the browser
  plan.js micheline.js route.js tezosx.js chain.js token.js evm-address.js keccak.js evmprofile.js
  kukai-link.js              the Tezos X route (README.md has one line on each)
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
npm test                  # 127 unit tests
npm run browser           # 9 suites, ~100 checks, stubbed wallet; needs Chrome: npx playwright-core install chromium
node mutate.mjs           # 56 deliberate code breakages; every one should be CAUGHT (slow: ~4 min)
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
2. ~~**Kukai web opens the mainnet wallet**~~ (fixed by Octez Connect 5.0.6, 16 Dec; see "Queued 16 Dec 2026") because 5.0.5's wallet list had no
   Previewnet link. `js/kukai-link.js` rewrites that one URL to `previewnet.tezosx.kukai.app`. It is a
   **temporary hack on `window.open`**. Octez Connect 5.0.6 was planned for 9 Dec 2026 (rc.1 did NOT fix it).
   Check whether it adds the link, then delete `kukai-link.js`, its import in `wallet.js` and `kukaiLink` in
   `config.js`. Do not switch to the ECAD Beacon fork: ECAD is unfunded, and the owner chose Octez Connect.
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

1. **Pre-check `0x` recipients against the EVM node, before asking the wallet to sign (small, high value).**
   Why: when a `0x` recipient cannot receive tez, SprinklerTz does not fail. It runs fine and is `backtracked`
   when the gateway's `call_evm` to that address returns `400 Bad Request:` with an empty reason (the EVM node
   itself says only `execution reverted`, `data: 0x`). There is no hidden message to recover, and Temple shows
   its generic error because it does not know that error type. Kukai shows only `PARAMETERS_INVALID`. So the
   app cannot rely on any wallet to explain it. Measured on Previewnet, 2 Dec 2026, `eth_estimateGas` with
   `to` = the recipient and `value` = its share (mutez x 10^12, hex), no `from` needed:
   an ordinary account succeeds (about 0x98496 gas); a contract with `receive()` (WXTZ
   `0x1044A5bE914BFDcbEc905223E7dE4063b663A1F3`) succeeds; a contract without one
   (`0x2306c83638bECFf7F567d5b330602D0dDb5780af`, 1627 bytes of code) fails with `execution reverted`.
   The EVM RPC `https://evm.previewnet.tezosx.nomadic-labs.com` sends `Access-Control-Allow-Origin: *`, so
   the page can call it. Plan: a small `js/evmcheck.js` that runs one estimate per `0x` recipient (a few at a
   time, cached like `js/evmprofile.js`), and the dialog names any refusing address and disables sending.
   Rules: a failed or slow lookup means "unknown", never "refuses" (a flaky node must not block a valid
   garden); it is advisory, since state can change before the send, so keep `explainSendError` as the
   fallback; put the node URL in `js/config.js` (`evmRpc`); test with the real responses above, plus a browser
   suite. After building it, do a real-wallet check: Temple and Kukai with the refusing address, and confirm
   the app names it BEFORE the wallet opens.
2. **Re-test the refusal in a real wallet** (after 1, the page should now stop it before the wallet). Temple, a
   garden of 1 `tz` plus `0x2306c83638bECFf7F567d5b330602D0dDb5780af`. If you test the older fallback path,
   note the owner's earlier run hit the previous deployed code, so the improved message had not been seen.
3. **Check Octez Connect 5.0.6** (`npm view @tezos-x/octez.connect-sdk dist-tags`; on 2 Dec `latest` was 5.0.5 and
   `rc` 5.0.6-rc.1). If Kukai has a Previewnet link, remove `kukai-link.js`. Bump `SDK_VERSION` in `js/wallet.js`
   deliberately and re-test Temple and Kukai by hand.
4. **EVM wallet route** (the headline goal; not started in the app). The spike script is
   `docs/spike-scripts/evm-spike.mjs`. Needed: EIP-6963 wallet discovery; `wallet_switchEthereumChain` to chain
   128064 (`0x1f440`); a binary-Micheline encoder in the browser (mirror `js/micheline.js`, or pack with the
   parameter type as `evm-spike.mjs` does, dropping the `0x05` tag); a gas estimate; a receipt poll with a
   timeout and no second send; a balance check on the EVM side; and a "Tezos wallet / EVM wallet" choice in the
   dialog with wallet-neutral wording. Cap this route at 80 recipients. Reuse `js/tezosx.js` `execute()` (it
   already enforces plan = operation) by giving it an EVM `sendOperation`. Verify with `contracts/e2e.mjs`.
5. **Formal verification of SprinklerTz.** State: the emitted transfers sum to exactly `AMOUNT`, and the contract
   keeps nothing. Try Mi-Cho-Coq. If it will not build or lacks an instruction, say so and fall back to a
   mechanised proof of the arithmetic plus the existing tests, labelled honestly.
6. **A Solidity splitter**, only if EVM wallet to `0x` recipients should not route through Michelson.
7. **Etherlink mainnet**, only after 5 and an independent audit, and after its own compatibility spike.
8. **Smaller:** ~~make the old L1 route use the new rounding~~ (done 14 Dec, see "Queued 14 Dec 2026" below);
   typed EVM names; Kukai mobile and Umami tests; update the site description once EVM wallets work.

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
- Known gaps: a Tezos wallet's brand is not shown once connected (the SDK does not hand it over here); the share card
      still says "creators" and has no EVM wording.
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
- [ ] Live: Phantom's icon shows after the trim. 16 Dec (owner): the log said "not a base64 image" with a line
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
- [ ] CI after deleting the two files.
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
- [ ] Live: Temple on Previewnet and on Shadownet (all-tz garden) still connect and send.

## The owner's standing preferences

- Wallet wording (owner, 11 Dec 2026, replaces "never a wallet brand"): describe features and actions generically
  ("Tezos wallet", "EVM wallet", "connect your EVM wallet"). When the person picks from a list of installed or
  supported wallets, show each wallet's own name and icon (e.g. MetaMask, Rabby, Rainbow). Once connected, show
  the connected wallet's name too when it is known. The network follows from who pays and who is
  paid; users should not pick it (the old hidden `t` toggle for Shadownet still exists and is left alone).
- Be honest about what was verified and how: separate "seen on chain", "tested with a stub" and "reported".
- Previewnet is free and the default for Tezos X while testing; real tez only on the old L1 route.
- Step by step: do one thing, show the result, stop. Ask before expanding scope.

