# Sprinkler X: audit brief

For an independent security review before Sprinkler X pays real tez on **Etherlink Mainnet**. Written 24 Dec 2026.
Everything here can be checked against the repository; where something is unknown, it says so.

**Scope is frozen at one commit:** `main` at `e64b32e3ac5c586adb487eb7988245d487b7b7d6` (24 Dec 2026). At that commit CI
passed in full (tests run #84: unit tests, browser suites, and all 129 mutants caught). Changes after that
commit, including later docs-only edits, are out of scope unless agreed.

## What it is

Sprinkler X (https://sprinklerx.psr.fyi) splits one tez donation across 1 to 80 recipients in a single transaction. The contract still accepts up to 100.
It is a static site (plain ES modules, no build step, no backend). Recipients can be Tezos (`tz…`) or EVM (`0x…`)
addresses. On Etherlink, which has a Michelson (Tezos) side and an EVM side that can call each other atomically, one
signature pays everyone, or no one.

There are three payment routes:

| Route | Who signs | What is called |
| --- | --- | --- |
| Tezos L1 (all-`tz` garden, Tezos wallet) | Tezos wallet | A batch of plain transfers on Tezos L1. No contract. Inherited from Sprinkler, which is live on mainnet. |
| Tezos X, Tezos wallet | Tezos wallet | `SprinklerTz %split` on the Michelson side. `0x` shares go through the gateway's `%call_evm`. |
| Tezos X, EVM wallet | EVM wallet | The NAC precompile `0xff…0007` (`callMichelson`), which calls `SprinklerTz %split`. |

## In scope

1. **The contract: `contracts/sprinkler_tz.tz`** (about 60 lines of Michelson). No storage, no admin and no other
   entrypoint. It enforces: 1 to 100 entries, every amount > 0, and the amounts sum to exactly `AMOUNT`. Code hash
   pinned in `contracts/deployments.json` (`sha256:164a64ee…2409`).
   It calls the gateway `KT18oDJJKXMKhfE1bSuAPGp92pYcwVDiqsPw` (hard-coded). On 24 Dec 2026, Etherlink Mainnet,
   Etherlink Shadownet and Tezos X Previewnet all had that address with the same `%call_evm` type, and protocol
   `PsUshuai`.
2. **How the contract is used through the gateway and NAC.** The contract was written against observed behaviour,
   not a specification. Is that behaviour safe to rely on?
   - **What `%call_evm` does with the empty method and data used here.** It credits the recipient's EVM balance with
     `mutez × 10^12` wei.
   - **Reverts.** Does a failing EVM recipient always revert the whole operation, including the `tz` transfers
     already emitted? Seen on test networks. Is it guaranteed?
   - **The gateway accepts bad `0x` input.** It takes a missing `0x`, any letter case, a wrong EIP-55 checksum and
     the zero address. The contract does not check these; the app is the only defence (`js/evm-address.js`).
   - **The garden cap is 80 on every route.** On Previewnet, 30 Nov 2026, gas estimation for 85 brand-new `tz`
     recipients ran out of gas, though 84 worked. On Etherlink Mainnet, 25 Dec 2026, 84 brand-new `tz` recipients
     failed and 83 succeeded. Measured, not explained.
3. **The app code that decides what gets signed.** This is the larger risk: the contract only checks that amounts
   sum to the pot, so a wrong split or a wrong address in the app is signed faithfully.
   - **`js/plan.js`** (113 lines): split math in BigInt mutez, rounding, the fee reserve and the balance check.
   - **`js/micheline.js`** (64): builds the `%split` parameter, and checks the operation against the plan just
     before signing.
   - **`js/route.js`, `js/tezosx.js`** (39, 239): choosing the route; the Tezos-wallet send, including the check
     that the garden did not change under the dialog.
   - **`js/evm-address.js`** (48): EIP-55 checksum, zero address and format.
   - **`js/evmtx.js`, `js/evmsend.js`** (159, 192): the EVM transaction (calldata, chain id, gas from
     `eth_estimateGas`), the chain re-check just before `eth_sendTransaction`, and receipt matching.
   - **`js/evmcheck.js`** (89): the pre-check that every `0x` can receive tez.
   - **`js/chain.js`** (59): operation-hash validation, balance reads and retries.
   - **`js/wallet.js`, `js/evmwallet.js`** (186, 226): wallet connection and the network
     check (`accountOnNet`).
   - **`js/config.js`** (112): network endpoints, the contract address, the gateway and chain ids.
   - **`js/overlay.js`** (633): the confirm dialog, which wires the above together.
4. **Rendering of third-party data** (names and avatars from TzKT, objkt and Tezos Domains). XSS was the critical
   finding in the inherited audit (`SECURITY_AUDIT.md` #1), now fixed. Please re-check it.

## Out of scope

- The Tezos X / Etherlink kernel, the gateway and the NAC precompile themselves. We rely on them, we don't own them.
  Please flag any assumption about them that looks unsafe.
- Wallet software (Temple, Kukai, MetaMask, Rabby, Rainbow, Phantom) and the Octez Connect SDK (pinned 5.0.5).
- Hosting (GitHub Pages) and DNS.

## The invariants we want confirmed

Each item is what we want a reviewer (human or tooling) to believe. The formal proof only covers the Michelson
lines marked **proved**; see `proofs/README.md` ("What users are promised vs what is proved").

1. Every recipient receives exactly the share shown in the dialog, and nobody else receives anything.
   **Proved (amounts only):** on success, one transfer per list entry and amounts sum to `AMOUNT`.
   **Not proved:** destination per entry, recipient balance deltas, gateway/EVM behaviour — checked by tests and e2e.
2. The contract never keeps tez from a successful sprinkle.
   **Proved:** no share of the attached `AMOUNT` stays in the payout loop on success.
   **Not proved:** contract balance never nonzero in all circumstances (e.g. origination); deploy/tests aim for zero.
3. One bad recipient means nobody is paid (all-or-nothing).
   **Partial:** refusals for bad list shape; failing evaluation does not return success. Atomic batch behaviour
   on chain is tested, not fully proved.
4. What the wallet is asked to sign always matches the garden on screen, on the network named on screen.
   **Not proved:** app/wallet binding (SX-02, SX-04, unit and browser tests).
5. Data from third parties (profiles, campaign lists, `?to=` links) cannot change an address or an amount without
   the change being visible in the dialog. **Not proved:** SX-03 pinning and UI markers; `?op=` loads from chain.

## What already exists (please use it, and check it)

- **Formal proofs** (Mi-Cho-Coq, `proofs/`, see `proofs/README.md`). Type-checking, conservation (one transfer per
  entry, **transfer amounts** sum to `AMOUNT`) and refusals (empty, more than 100, zero amount). They assume
  Mi-Cho-Coq matches the node, do not state transfer **destinations**, and say nothing about the gateway, the EVM
  side, the app, or gas. An independent audit is **recommended** before Etherlink mainnet but is not the only
  gate: CI, contract tests, e2e and testnet live sends are the current bar (`docs/HANDOFF.md`).
- **Earlier in-house reviews:** `SECURITY_AUDIT.md`, the inherited audit plus "Tezos X additions" (16 Dec) and "EVM
  wallet route" (22 Dec). These are self-reviews, not independent. Their residual-risk lists are a good starting
  point.
- **Tests** (CI: `.github/workflows/test.yml`):
  - About 220 unit tests: `cd test && npm ci && npm test`.
  - Headless-browser suites with a stubbed wallet: `npm run browser`.
  - 129 deliberate mutations, each of which must be caught: `node mutate.mjs` (all caught in run #84).
  - Contract tests on a live network: `contracts/test.mjs`, 19 cases, last run 19/19 on Etherlink Shadownet.
  - End-to-end checks against the chain: `contracts/e2e.mjs`.
- **Live sends on test networks**, from Temple, Kukai web, MetaMask, Rabby and Rainbow
  (`docs/HANDOFF.md`, "What works").

## Known gaps we already know about

- Nothing has been sent on Etherlink Mainnet. The mainnet entry in `js/config.js` exists but is switched off and has
  no contract.
- Which network name Tezos wallets report for Etherlink Mainnet is not yet confirmed.
- The page trusts its own config. A page served with a different contract address would send to it (the same trust
  class as the CDN pin).
- `tz` recipients on the Tezos X route are paid on Etherlink, not on Tezos L1. Mixed gardens say so in the confirm dialog.
- `js/kukai-link.js` patches `window.open` to send Kukai to the right network build. It is scoped and tested, but
  unusual.

## Deployed contracts (same code, test networks)

- Tezos X Previewnet: `KT1PBUVW5Q1gSYHrGSoniYaAGy1BLoULZcyK`
- Etherlink Shadownet: `KT1BnEzWJZeuUqNUuNCLDPPGHgjkxQUtHzea`

## What we'd like back

- Findings with severity, a reproduction and a suggested fix.
- A fix review after we patch.
- A report we may publish, with the reviewed commit stated.
- A clear line on any gateway or NAC assumption you consider unsafe to rely on for real funds.
