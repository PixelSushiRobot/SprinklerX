# Tezos X Previewnet — spike results

Measured on Tezos X Previewnet (EVM chain 128064, Michelson `NetXY2oPPzkxUW1`,
protocol `PsUshuai`, EVM node 0.69), 30 Nov 2026. Throwaway accounts, faucet funds.
Reproduce before relying on any number here: Previewnet changes without notice. (Earlier note, out of date: mainnet ran an older kernel. Etherlink Shadownet and Mainnet read on 22 Dec 2026: Ganesha (7.0, 21 Aug 2026) put the Michelson interface and NAC on mainnet; both run protocol `PsUshuai`, and the gateway `KT18oDJ…` has the same `%call_evm` type SprinklerTz uses, plus `materialize_alias`. Nothing has been sent there yet.)

## Verified

| # | Question | Result |
|---|---|---|
| 1 | Does a Michelson contract paying through the gateway's `%call_evm` deliver attached tez to a `0x` address? | **Yes.** `%call_evm` with destination `0x…`, empty method signature, empty params and 1 tez attached credited the recipient exactly 10^18 wei. The recipient was a never-seen EOA, so **no alias is needed**. |
| 2 | Does a failing EVM recipient revert the whole Michelson operation? | **Yes.** Paying a contract with no `receive()` was rejected with `gateway_error … 400` and the recipient's balance stayed 0. The rejection came at simulation; I did not compare the sender's balance before and after. |
| 3 | Can a plain EVM wallet transaction call `callMichelson` on `0xff…07` with value attached? | **Yes.** `callMichelson(KT1, "split", micheline)` with `value = pot × 10^12` wei paid every Tezos recipient the exact mutez amount, and the contract kept 0. |
| 4 | Does a rejected payload revert atomically? | **Yes.** A deliberately wrong sum made the contract `FAILWITH`. The EVM transaction ended with status 0 and no recipient received anything. |
| 5 | Which bytes does the gateway want in `data`? | The Micheline binary encoding of the parameter **without** the `0x05` PACK tag: `packDataBytes(value, type).bytes.slice(2)`. Passing a type is required for `address` and `mutez` values. |

`contracts/sprinkler_tz.tz` (SprinklerTz v0) was originated on Previewnet at
`KT1VecUStuwjLaUjmhzWCMfNxCaGfb6QctzT` and passed: 3-way exact split, short sum, over
sum, zero amount, empty list, and a single 1-mutez recipient. Every rejection left
recipients and contract balance unchanged, and the contract balance stayed 0 throughout.
The size cap was exercised in step 2: 100 recipients passed and 101 was rejected with
`TOO_MANY` (see "Step 2 results" below).

## Measured costs (EVM wallet → gateway → SprinklerTz)

| Recipients | New accounts (EVM gas) | Existing accounts (estimate) | Result |
|---|---|---|---|
| 1 | 2.47 M | 2.21 M | |
| 10 | 6.87 M | 4.24 M | sent: 6.79 M used |
| 30 | 16.8 M | | sent: 16.5 M used |
| 50 | 26.5 M | 13.4 M | sent: 26.2 M used |
| 84 | 43.3 M | | sent: 42.7 M used |
| 85+ | **estimate fails: out of gas** | | not sent |
| 100 | fails (new accounts) | **25.0 M** (estimate) | not sent |

- Cost is roughly 2 M base plus about 0.23 M per existing recipient and about 0.49 M
  per recipient whose account must be created.
- Michelson-side (Tezos wallet calling SprinklerTz directly), 100 new recipients:
  estimate gas limit 212,651 (hard cap 660,000), storage 25,720 bytes (hard cap 60,000),
  suggested fee about 0.029 tez. This is only an estimate and was not sent.
- **Open:** the EVM route stops at 84 brand-new recipients. At 85 and above, the
  estimate fails with `OutOfGas(Basic)` and `total_gas_spent: 30000000`, even though 84
  recipients used 43 M. So the limit is not a simple 30 M cap, and I don't know what it
  is. The Michelson-side estimate above was made on the Tezos-wallet path, so it says
  nothing about the gateway path. Until this is understood, treat 80 as the safe
  ceiling for EVM → Tezos with new accounts, and test 100 with existing accounts by
  actually sending, not just estimating.

## Operational findings

- `eth_estimateGas` works and includes the cross-runtime cost, but it simulates with
  the full fee budget, so the sending account needs balance ≥ pot + about 0.03 XTZ.
  Below that it fails with the unhelpful `missing revert data` and the real cause
  (`lack of funds`) is only in the nested error. The app must check the balance itself
  and say so plainly.
- Several early sends (10, 30 and 50 recipients) hung with no error and no receipt. In
  those runs the pot (100, 30 and 50 XTZ) was far larger than the account balance
  (about 4 XTZ), so insufficient funds is the likely cause, but I did not confirm it.
  The same calls with a 1 XTZ pot, signed locally with an explicit gas limit and sent
  via `eth_sendRawTransaction`, were mined in about 4 seconds at 30, 50 and 84
  recipients. The client must check the balance up front and show a timeout rather than
  wait forever on a send.
- The public Michelson RPC returns 503 under bursts of parallel balance reads. Reads
  should be sequential or retried.
- Tezos → `0x` (spike 1) means **mixed gardens need no alias handling** for plain EOAs.
  Step 2 confirmed this inside one atomic operation alongside `tz` recipients. Not yet
  tested: a `0x` that is a smart-contract wallet that does accept tez.

## Step 2 results: mixed `tz` + `0x` in one call, and the 100 cap

Run 30 Nov 2026 on Previewnet. The contract used for the mixed tests is a **throwaway
prototype kept outside the repo**, not SprinklerTz v1: `parameter (list (pair (or (address %tz)
(string %evm)) mutez))`, paying `tz` with a plain transfer and `0x` with one `%call_evm`
per recipient (empty method signature, empty params, the amount attached). The contract
was deployed at `KT1Ut3kLrRMAUzhwGNCL22bv8DQJTdHeRN9X`. Its only guards are no zero amounts
and `sum == AMOUNT`. The cap test used the real `contracts/sprinkler_tz.tz` (v0).

| Test | Result |
|---|---|
| 2 `tz` + 2 `0x`, exact split of 400,000 mutez | **Pass.** Every recipient got exactly its share (`0x` recipients 10^12 wei per mutez). Contract balance 0. |
| One `0x` recipient is a contract with no `receive()` | **Whole operation rejected** (`gateway_error … 400`). Neither `tz` recipient was paid, contract balance 0. The rejection came from the pre-send simulation, so the operation was never injected; this shows the failure is all-or-nothing in simulation, not an on-chain failed operation. |
| Sum does not equal the attached amount | **Rejected** (`SUM_MISMATCH`), also at simulation. Nothing paid. |
| 1 mutez to a `0x` | **Pass.** The recipient received exactly 10^12 wei, so a single mutez is representable. |
| **100 recipients, 50 `tz` + 50 `0x`, 1 mutez each, one operation** | **Pass.** 0 wrong shares: `tz` recipients got 50 mutez in total, `0x` recipients 5 × 10^13 wei. Contract balance 0. |
| SprinklerTz v0 with 100 recipients | **Pass.** |
| SprinklerTz v0 with 101 recipients | **Rejected** with `TOO_MANY`. The cap works. |

**Cost of one `0x` recipient vs one `tz` recipient** (Tezos wallet → prototype, from
`estimate.transfer`, so estimates, not sent operations). All recipients are brand-new
accounts, which is the worst case.

| Recipients | all `tz`: gas / storage | all `0x`: gas / storage | mixed 50/50: gas / storage |
|---|---|---|---|
| 1 | 3,410 / 277 | 2,380 / 0 | 3,410 / 277 |
| 10 | 22,436 / 2,590 | 12,138 / 0 | 17,287 / 1,305 |
| 50 | 106,997 / 12,870 | 55,510 / 0 | 81,253 / 6,445 |
| 100 | 212,699 / 25,720 | 109,723 / 0 | 161,211 / 12,870 |

- A `0x` recipient costs about half the Michelson gas of a new `tz` recipient (roughly
  1.1 k vs 2.1 k per recipient), and needs **no storage**, so no account-creation burn.
  A `tz` recipient needs 257 bytes of storage for the new account.
- A 100-recipient mixed operation (the one that was actually sent) fits well inside the
  Michelson limits: 161 k of 660 k gas, 12.9 k of 60 k storage.
- These are Michelson-side figures for a Tezos wallet. The EVM wallet → gateway route
  has different, much larger EVM-gas costs (see above), and the EVM → `tz` ceiling of 84
  new recipients is **not** about this path.

**Conclusion for the design:** the single-contract approach in `docs/MVP.md` (SprinklerTz
paying each `0x` with one `%call_evm`) works and is cheap, with no sign of the "large
cost gap" that would justify a two-contract design.

## Step 3 results: wallet smoke test (Temple and Kukai web done)

Run 30 Nov 2026 with a throwaway page (Octez Connect from esm.sh, not in the repo),
against Previewnet. **Temple** and **Kukai web** have been tried. Kukai mobile and Umami are
still untested.

| Test | Result |
|---|---|
| Connect with network `{ type: 'tezosx-previewnet' }` | **Failed in Temple:** `PARAMETERS_INVALID_ERROR`. This is the encoding `docs/MVP.md` assumed. |
| Connect with network `{ type: 'custom', name: 'tezosx-previewnet' }` | **Worked.** The account came back with network `custom / tezosx-previewnet` and scopes `operation_request`, `sign`. |
| Send 1 mutez to a `tz1` through the wallet | **Applied.** Operations: reveal + transaction, both `applied`. |
| Mixed call through the wallet (1 mutez to a `tz1` + 1 mutez to a `0x`, via the step 2 prototype contract) | **Applied.** TzKT shows the transaction to the prototype, the `call_evm` to the gateway, and the `tz1` transfer, all `applied`. The `0x` recipient's EVM balance rose by exactly 10^12 wei (1 mutez), checked against the balance from step 2. |

- **The network encoding is wallet-dependent.** The typed `tezosx-previewnet` encoding was
  rejected at connect and the `custom` encoding with that name worked. I saw this once, in
  one wallet, and did not retry the typed encoding, so the cause is not confirmed.
  Kukai's own code accepts either form, according to its source, but that is also
  untested here.
- A wallet-signed, wallet-injected operation (not a local key) paid a `tz1` and a `0x`
  correctly from one call, so the mixed route works end to end with a real wallet.
- Fees on these two operations were about 1.2k to 1.4k mutez, with gas used of 2.1k and
  1.2k + 5.1k + 2.1k. These are what TzKT reports, not estimates.
- The throwaway page logged an uncaught `metrics not found` error from the SDK on
  connect in a headless browser. It did not stop the Temple flow. Not investigated.

### Kukai web: fails with Octez Connect 5.0.5

| Test | Result |
|---|---|
| Connect with `{ type: 'tezosx-previewnet' }` | **Failed:** `NETWORK_NOT_SUPPORTED` |
| Connect with `{ type: 'custom', name: 'tezosx-previewnet' }` | **Failed:** `NETWORK_NOT_SUPPORTED` |

**Cause (observed in a headless browser, same flow as the manual test):** the SDK opens
`https://wallet.kukai.app?type=tzip10&data=…` for Kukai's "Use Browser", in both 5.0.5 and
5.0.6-rc.1 and with the typed network. `wallet.kukai.app` is the mainnet wallet. In the SDK
source the web link is looked up as `links[networkType]` with a fallback to `links.mainnet`,
and Kukai's entry only has `mainnet` and `shadownet`.

**The correct Kukai host is `https://previewnet.tezosx.kukai.app`** (given by the project
owner). It resolves to the same Cloudflare addresses and serves the same bundle
(`main.197a410a3068cbaf.js`) as `tezosx-previewnet.kukai.app`, and a different bundle from
`wallet.kukai.app`.

**5.0.6-rc.1 does not fix this.** The Tezos Agora post of 27 Nov says 5.0.6 covers "Tezos X
Previewnet compatibility", but in rc.1 the Kukai wallet-list entry is unchanged
(`mainnet` and `shadownet` only), and the only Previewnet change since 5.0.5 that I found
is commit #64, which maps the Previewnet network type to its genesis id in `core`. The
post's schedule is rc.2 on 3 Dec and the final 5.0.6 on 9 Dec, with "the remaining fixes"
in rc.2. I don't know whether those include a Kukai link, so recheck rc.2 and 5.0.6.

**Final 5.0.6 (16–18 Dec 2026), in the app: did not work, rolled back to 5.0.5.** Its wallet list (v1.0.7)
gives Kukai a Previewnet link, but keyed `tezosx-previewnet` (the typed network) and pointing at
`previewnet.kukai.app`, while the app connects with `custom`. With the rewrite removed, Kukai web opened
`wallet.kukai.app` and answered `NETWORK_NOT_SUPPORTED` (owner). The app is back on 5.0.5 with the original
`js/kukai-link.js`, and Kukai web opens `previewnet.tezosx.kukai.app` and connects again (owner, 18 Dec).

### Kukai web: works with the link rewritten

Rewriting the SDK's `window.open` target from `wallet.kukai.app` to
`previewnet.tezosx.kukai.app` (a switch on the throwaway page, not in the app) made Kukai
web connect and sign. The wallet was a `tz2` account, so this also covers a second key
curve. The SDK version is not recorded in the log; the page defaults to 5.0.5.

| Test | Result |
|---|---|
| Connect with `{ type: 'tezosx-previewnet' }` | **Worked.** Account came back with network `tezosx-previewnet`, scopes `operation_request`, `sign`, wallet name "Kukai Wallet". |
| Connect with `{ type: 'custom', name: 'tezosx-previewnet' }` | **Worked.** Account came back with network `custom / tezosx-previewnet`. |
| Send 1 mutez to a `tz1`, typed encoding, funded wallet | **Applied** (reveal + transaction), checked on TzKT. |
| Mixed call (1 mutez to a `tz1` + 1 mutez to a `0x`), typed encoding | **Applied.** TzKT shows the call into the prototype, the `call_evm` to the gateway, and the `tz1` transfer, all `applied`. The `0x` recipient's EVM balance rose by exactly 10^12 wei. |
| Send 1 mutez to a `tz1`, `custom` encoding, funded wallet | **Applied**, checked on TzKT. |
| Mixed call, `custom` encoding, funded wallet | **Applied**, same three operations as above. The `0x` recipient's balance rose by exactly 10^12 wei again. |

- **`PARAMETERS_INVALID_ERROR` on a send came from an unfunded wallet.** Every send attempted
  before the wallet was funded failed with it, in both encodings. After funding, the same
  calls worked. I infer the cause from that sequence, not from an error message that says
  so. Temple's earlier `PARAMETERS_INVALID_ERROR` was at **connect**, not at send, so this
  does not explain it. The app should check the balance first and say so plainly, rather
  than pass this error through.
- **The encoding that works depends on the wallet, and `custom` is the one that worked in
  both.** Temple rejected the typed encoding at connect and accepted `custom`. Kukai web
  accepted both and completed sends with both. Each result was seen once, and the reason
  for Temple's rejection is unknown. So `{ type: 'custom', name: 'tezosx-previewnet' }` is
  the safe default for the app, with no fallback logic needed for the wallets tried so far.
- **The link rewrite is the only thing keeping Kukai working.** Without it the SDK opens
  `wallet.kukai.app` and fails with `NETWORK_NOT_SUPPORTED`. Remove the rewrite once the SDK's
  Kukai entry has a Previewnet link.

## Step 4 results: SprinklerTz v1

`contracts/sprinkler_tz.tz` now has the `0x` leg: `%split : list (pair (or (address %tz)
(string %evm)) mutez)`. It is the step 2 prototype plus the size cap and a `0x`-aware
header comment, and no other behaviour. It is deployed on Previewnet at
`KT1PBUVW5Q1gSYHrGSoniYaAGy1BLoULZcyK` (`contracts/deployments.json`), with code hash
`sha256:164a64ee…2409` pinned and re-checked against the on-chain script by
`npm run deploy -- previewnet --verify`. The earlier `KT1VecUStuwjLaUjmhzWCMfNxCaGfb6QctzT`
(v0, `tz` recipients only) and the step 2 prototype are no longer the contract to use.

`npm test` in `contracts/` passed 19 of 19 on 1 Dec 2026: the pin check, six real sends,
eleven refused calls and the zero-balance check. The real sends were all `tz`, mixed, all `0x`,
1 mutez to a `0x`, one `tz`, and 100 mixed recipients. Each one checks that every recipient
got exactly its share and the contract's balance did not change.

**What the gateway accepts as an EVM address.** Probed with `estimate.transfer` (simulation,
so nothing was sent), 15 inputs:

| Input | Result |
|---|---|
| lowercase `0x` + 40 hex | accepted |
| uppercase hex | accepted |
| valid EIP-55 mixed case | accepted |
| mixed case with a **wrong checksum** | **accepted** |
| 39 or 41 hex characters, a non-hex character | rejected (`Invalid EVM address`) |
| no `0x` prefix | **accepted** |
| `0X` prefix (capital X) | rejected |
| empty string | rejected (`Missing address`) |
| trailing space | rejected (`invalid uri character`) |
| a `tz1` or `KT1` address in the EVM slot | rejected |
| the gateway precompile `0xff…07` | rejected (`invalid input encoding`) |
| the zero address | **accepted** |

So the chain does not check the EIP-55 checksum, it does accept an address with no `0x`, and
it will pay the zero address. The contract does not add any check of its own. **The client
must validate the checksum, reject a missing `0x`, and decide what to do about the zero
address.**

**Limits of these tests.**
- The refused-call cases run in simulation, so they show the call is rejected before it is
  sent. They do not show an injected operation failing on chain.
- I did not mutation-test the suite (for example, by removing the sum check and confirming
  a test fails). An attempt to build a mutant did not produce one, so there is no evidence
  yet that the tests would catch a broken contract.
- `0x` recipients were fresh random EOAs. A `0x` contract that accepts tez was not tested.
- Nothing was run through a browser wallet against v1, and the EVM-wallet route has not been
  re-run on v1.

## Step 7 results: the app with real Tezos wallets (EVM wallets: see docs/HANDOFF.md, 13–14 Dec)

Run 1-2 Dec 2026 against the live site (https://sprinklerx.psr.fyi/; 16 of its files were byte-identical
to commit `e4c68cd` when compared). Sends were made by the project owner from Temple and Kukai web;
results were checked on chain with `contracts/e2e.mjs` (read-only) and TzKT.

**Refused send: a 0x recipient that cannot receive tez.** Test garden: 1 fresh `tz` recipient plus
`0x2306…80af`, a contract with no `receive()`. Pot 1 tez, so 0.5 each.

| Wallet | What the wallet did |
|---|---|
| Temple | Refused during its own fee estimation and returned the node's simulation: the call to the `tz` recipient was `backtracked`, and the `call_evm` to `0x2306…80af` was `failed` with `gateway_error … 400 Bad Request`. |
| Kukai web | Refused with `PARAMETERS_INVALID` and no detail. |

`contracts/e2e.mjs verify refuse --nothing` then showed both recipients, the `tz` one and the `0x`,
held exactly 0. Neither wallet injected an operation: Temple's error is from its estimation step, and
the Kukai wallet has no operation to SprinklerTz at all. So **the whole garden was refused and nothing
was paid**, as designed. This is the same all-or-nothing result as the simulated refusal in step 4,
now seen through two real wallets. (Which wallet produced the Kukai error is taken from the project
owner's report: "kukai"; I assumed the web wallet.)

What the app said at the time was wrong for this case (an old message told the user to check their
account and fund it). Fixed afterwards: Temple's nested error is now parsed to name the failing `0x`
address, and Kukai's bare code is reported honestly as "didn't say why". The fix is tested against
the real Temple error pasted from this run (`test/send-error.test.mjs`), but **has not been re-run in
a real wallet**.

**Kukai gives no usable reason.** `PARAMETERS_INVALID` is also what an unfunded wallet returned in
step 3, so the same code covers at least two different causes. The app cannot tell them apart from
Kukai's error alone, and its message says so.

**Sends that were applied (found on chain while checking).** Three sends of 1 tez each from the
Temple account to SprinklerTz are on chain, all applied. I did not see them being made, so I do not
know that each one went through the app's page; they are in the app's `%split` format and amounts.
Verified against TzKT:

- 1 tez to one `0x` (`0x012C…3169`): both entries applied, the shares summed to the pot.
- 1 tez to five recipients, two `tz` and three `0x`, 0.2 each: all six entries applied, the shares
  summed to the pot, and the two fresh `tz` and two fresh `0x` recipients got exactly 0.2 XTZ each
  (`0x` credited as 2×10^17 wei).
- A third, to three fresh `0x` at 0.333333, 0.333333 and 0.333334, passed every `e2e.mjs` check:
  applied, shares sum to the pot, each recipient got exactly its signed share and no one else was
  paid, and SprinklerTz held 0 afterwards. (The odd last share is the cumulative-flooring remainder.)

The five-recipient send also paid a fifth recipient, `0x012C…3169`, that was not in the prepared
set, so `verify` reported 1 failed check ("no one else") for it. The signed operation contains that
address, so it was in the garden when sent; it is most likely an address the tester added. It holds
11.2 XTZ, which is more than the 1.2 XTZ these two sends account for, so something else funded it
(possibly a faucet drip; not checked). The failed line comes from the test set-up, and is recorded here
so it is not mistaken for a defect in the app. Because that address was not "fresh", this send did not
prove its share was exactly 0.2 XTZ; the four fresh recipients did.

**Kukai web through the app (confirmed 2 Dec, 06:36 UTC).** Operation
`oofiL3Ad7qTQWdLhm4ca9pXNwzqzHrAhYEjXxj2tcthx6avqEdp`, sent from the Kukai account
`tz2D6CBZpnmwdpSURANB7Cq8gG4ViSmEYeyP`: a `%split` call to SprinklerTz carrying a pot of 0.01 XTZ, with one
`tz` and two `0x` recipients from the prepared "kukai" set. `contracts/e2e.mjs verify` passed every check:
all four entries applied, shares 0.003333 + 0.003333 + 0.003334 = the pot exactly, each fresh recipient got
exactly its signed share (the `0x` ones credited in wei), no one else was paid, and SprinklerTz held 0.
This is the first Kukai send of the app's own call. Until it, the Kukai account had only sent to the earlier
test-page contract: an earlier version of these notes took Kukai working from a verbal report, and checking
the chain showed no such send, which is why this one was asked for. The page that made the send was the
live site; the link rewrite in `js/kukai-link.js` is in the deployed code (commit `e4c68cd`, 1 Dec), though
I did not watch the send or see which network setting Kukai used.

**The second Temple refusal (re-run, pot 0.01).** The error had the same content but a different shape: the
details were under a top-level `error` key holding two copies, where the first was under `errors`. The
parser the live site had at the time returned the generic message for it. Fixed afterwards (commit
`d02c70c`) to follow any key that holds an error and to skip the operation dump; tested against that exact
pasted error. **The fixed message has still not been seen in a real wallet.**

**Not yet done in step 7:** a `0x`-only garden through Kukai, the all-`tz` route on mainnet (real tez, so
deliberately skipped), the fixed refusal message in a real wallet, and a layout review of the dialog by a
person.

## EVM wallet -> SprinklerTz v1 (2 Dec 2026, throwaway EVM key, no app code)

A throwaway script, not in the repo, sent from an EVM key (`0xcDf6…2cBA`) straight to the gateway
`0xff…07` with `callMichelson(KT1PBUVW…, "split", micheline)` and the pot as `value` (mutez × 10^12 wei),
into the **deployed v1 contract**. Recipients were fresh random addresses and balances were read before and
after, so each change is exactly what was paid. Pots were 1000 mutez per recipient.

| Case | Result |
|---|---|
| A. all `tz` (2) | **Success.** Each recipient got exactly its share. Gas used 2.94 M. |
| **B. mixed, 2 `tz` + 2 `0x`** | **Success.** Each of the four got exactly its share. Gas used 3.43 M. This is EVM -> Michelson -> EVM, which had not been tested before. |
| C. all `0x` (2) | **Success.** Gas used 2.46 M. |
| D. 1 `tz` + a `0x` contract that refuses tez | **Reverted on chain** (receipt status 0, gas used 2.28 M). Neither recipient was paid. The gas estimate failed with `execution reverted`, so the send was forced with a fixed gas limit to get a real on-chain failure. |

SprinklerTz held 0 after every case.

**What this shows:** the contract and gateway work from an EVM wallet for `tz`, `0x` and mixed gardens, and a
refused recipient reverts the whole transaction, with no one paid. D is the first refusal seen as an
**on-chain** failed transaction; the earlier refusals (steps 4 and 7) were simulations or wallet-side.

**What this does not show:**
- Four small sends, 2 to 4 recipients each. Nothing about the 85-recipient limit, which is still unexplained.
- A real EVM wallet in a browser. This used a script key, so wallet UX, chain switching and how a wallet
  displays a call to a precompile are untested.
- Gas for larger gardens. At 2 to 4 recipients the cost is already 2.3 to 3.4 M gas; a wallet default of
  21,000 would fail, so any app route must set gas explicitly from an estimate.
- The `0x` shares are credited to the recipient's EVM balance, as on the Tezos wallet route.

## Pre-checking a `0x` recipient (2 Dec 2026; behind `js/evmcheck.js`)

Moved here from `docs/HANDOFF.md` on 18 Dec 2026, when the step that planned it was done.

When a `0x` recipient cannot receive tez, SprinklerTz does not fail by itself: it runs and is `backtracked` when
the gateway's `call_evm` to that address returns `400 Bad Request:` with an empty reason (the EVM node says only
`execution reverted`, `data: 0x`). There is no hidden message to recover. Temple shows its generic error, Kukai
only `PARAMETERS_INVALID`, so no wallet explains it.

`eth_estimateGas` with `to` = the recipient and `value` = its share (mutez x 10^12, hex), no `from` needed:
- an ordinary account succeeds (about `0x98496` gas);
- a contract with `receive()` (WXTZ `0x1044A5bE914BFDcbEc905223E7dE4063b663A1F3`) succeeds;
- a contract without one (`0x2306c83638bECFf7F567d5b330602D0dDb5780af`, 1627 bytes of code) fails with
  `execution reverted`. Recorded 14 Dec (owner, browser Network tab): `{ code: -32005, message: "execution
  reverted", data: "0x" }`.

The EVM RPC `https://evm.previewnet.tezosx.nomadic-labs.com` sends `Access-Control-Allow-Origin: *`, so the page
can call it. The check is advisory (state can change before the send) and a failed or slow lookup counts as
unknown, never as a refusal.

## Not yet tested

- Octez Connect with `tezosx-previewnet` on Kukai mobile and **Umami**. Temple works, and
  Kukai web works with the link rewrite, see above.
- A newer Octez Connect than 5.0.6: check whether Kukai web opens its Previewnet build on the app's
  `custom` network without the rewrite (5.0.6 did not, see above).
- The EVM route's recipient limit for `0x` recipients (80 is the cap, measured with `tz` only). Mixed
  gardens from an EVM wallet now work in the app (Rainbow, 14 Dec, confirmed by `contracts/e2e.mjs`).
- A `0x` smart-contract wallet that does accept tez, and a `0x` recipient whose receive
  logic uses a lot of gas.
- The 100-recipient mixed operation with a Tezos wallet in a real wallet (these ran with
  a local key through Taquito, not through Octez Connect).
- Any of this on Etherlink mainnet.
- Web3.bio behaviour under load.
