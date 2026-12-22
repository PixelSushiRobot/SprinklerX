# Sprinkler X plan

> Full plan. Current working scope is in docs/MVP.md.
>
> **Status (18 Dec 2026):** this is the original plan, kept as the record of the decisions. Much of it is
> now built: the Tezos wallet route to `0x` (MVP, 2 Dec), the `0x` pre-check (10 Dec), and the EVM wallet
> route in the app for `tz`, mixed and `0x` gardens through SprinklerTz (13–14 Dec; Rainbow, Rabby and
> MetaMask paid from the live site). Not built: SprinklerEvm, the proofs, Etherlink mainnet. For what is
> verified and what to do next, read `docs/HANDOFF.md`, not this file.

This is the full plan as it stood on 2 Dec, with every decision and spike result folded in. The route table
below has a "Now" column; the rest of the text is unchanged.

## Goal

Sprinkler keeps working exactly as it does for Tezos wallets paying `tz` recipients. On top of that, Tezos X adds:

- Tezos wallets paying `0x` addresses.
- EVM wallets paying `tz` addresses.
- Mixed gardens of both.
- EVM wallets paying `0x`, to round out the set.

The network follows from who is paying and who is being paid; it's not a setting. Previewnet comes first. Etherlink mainnet follows once the contracts are verified.

## Done

- **Rebrand to Sprinkler X**, live at https://sprinklerx.psr.fyi/. The new meta description is still only in the working copy.
- **README** now has a status section.
- **`contracts/sprinkler_tz.tz`** pays exact amounts to a list of `tz` recipients. On Previewnet it passed 6 cases and is deployed at `KT1VecUS…ctzT` for testing.
- **`docs/TEZOSX_SPIKES.md`** records what the spikes established:
  - A Michelson contract can pay a plain `0x` address through `%call_evm`, with no alias needed.
  - An EVM wallet can reach SprinklerTz through the gateway (`0xff…07`) with the pot attached.
  - A failing recipient or a wrong total reverts the whole transaction.
  - The EVM → `tz` route stops at 84 new recipients, for a reason not yet identified.

## Decisions already made

| Topic          | Decision                                                                                                                                                          |
| -------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Contract input | Exact `(recipient, amount)` pairs. The contract enforces `sum == pot`, and the split math lives in JS.                                                            |
| Rounding       | Cumulative flooring in BigInt mutez, one shared function, so the confirm screen shows exactly what gets paid.                                                     |
| Units          | Everything is computed in mutez. EVM values are `mutez × 10¹²`, so nothing gets truncated.                                                                        |
| Wallet library | Stay on Octez Connect 5.0.5 with network type `tezosx-previewnet`, not the ECAD fork.                                                                             |
| Kukai          | Supported on L1. Previewnet support is to be tested; if it fails, open a pull request upstream and point users to Temple, Umami or an EVM wallet in the meantime. |
| Wallet wording | "Tezos wallet" and "EVM wallet" when describing features. A list of wallets to pick from shows each one's own name and icon, and a connected wallet shows its name when known. EVM wallets are discovered through EIP-6963. |
| Funding        | When a balance is short, show the numbers and link to the faucet or bridge. No bridging inside the app.                                                           |
| EVM names      | Web3.bio without a key: exact names and pasted `0x`, a forward check on reverse names, alias detection via RPC, and recent recipients. No prefix search.          |
| Old routes     | L1 and Shadownet batch payouts stay available, chosen automatically or under advanced settings.                                                                   |

## Routes

| Wallet | Recipients    | Path                                                        | Status (2 Dec)                                       | Now (18 Dec)                                                              |
| ------ | ------------- | ----------------------------------------------------------- | ---------------------------------------------------- | ------------------------------------------------------------------------- |
| Tezos  | all `tz`      | Today's L1 batch payout                                     | Works today                                          | Works                                                                     |
| EVM    | all `tz`      | Gateway → SprinklerTz                                       | Proven in a spike                                    | In the app; paid from the live site                                       |
| Tezos  | includes `0x` | SprinklerTz pays `tz` directly and `0x` through `%call_evm` | Each half proven; the combined operation is untested | In the app; Temple and Kukai web paid, on chain                           |
| EVM    | mixed         | Depends on spike 1.2. Parked.                               | Untested                                             | In the app through SprinklerTz; Rainbow paid, `e2e.mjs` confirmed (14 Dec) |
| EVM    | all `0x`      | SprinklerEvm (Solidity), or a plain batch                   | Not built                                            | Works through SprinklerTz (no SprinklerEvm); costly in gas                |

## Phases

Parked for the MVP (see docs/MVP.md): Phase 3 (proofs), Phase 5 (EVM identity), all EVM-wallet routes (including evm.js, SprinklerEvm, spike 1.2 and the EVM-wallet part of spike 1.5), and the 85-recipient investigation (spike 1.3).

**Phase 0: housekeeping.** Commit the current state (rebrand, contract, docs, description). Add a `.gitignore` before any tooling arrives.

**Phase 1: remaining spikes on Previewnet.** These decide the contract design.

1. A mixed `tz` + `0x` payment in one SprinklerTz call. Is it atomic, and what does each `0x` cost?
2. EVM → Michelson → EVM with value: is the round trip atomic? (This sets the design for mixed gardens from an EVM wallet.)
3. The 85-recipient limit: find the real cause, and send 100 to existing accounts rather than only estimating.
4. A 101-recipient call: confirm the cap rejects it.
5. Wallets: connect Kukai (web and mobile), Temple and Umami on `tezosx-previewnet`, and an EVM wallet on chain 128064. This needs your browser and wallets.

**Phase 2: contracts.**

- SprinklerTz v1 adds the `0x` leg. The input type is settled once the spikes report.
- SprinklerEvm is a thin Solidity splitter for `0x` recipients. It checks the sum and the 10¹² multiple, has no storage or owner, and reverts if anything fails.
- Both get repeatable deploy scripts and pinned code hashes.

**Phase 3: verification.**

- SprinklerTz gets a Mi-Cho-Coq proof that it conserves funds: nothing is retained and nothing is lost.
- SprinklerEvm gets Foundry invariant fuzzing plus an SMT check, labeled as such.
- If Mi-Cho-Coq doesn't cover an instruction we need, the fallback is a "proven model, tested implementation" result, also labeled.

**Phase 4: client modules.** No new runtime dependencies beyond a vendored, pinned keccak.

- `plan.js`: a frozen snapshot with exact mutez amounts.
- `micheline.js`: the encoder, tested against Taquito's `packDataBytes` in dev only.
- `evm.js`: EIP-6963 discovery, chain-ID check, explicit gas, receipt polling, a timeout, and balance checks.
- `route.js`: picks the route from the wallet and recipients, and explains anything it blocks.
- `0x` handling: an EIP-55 checksum and a `kind` on each creator.

**Phase 5: EVM identity.**

- `evmprofile.js`, mirroring `api.js`: batched, cached and throttled lookups.
- Rows in search for `.eth` / `.base.eth` / Farcaster / Lens names and pasted `0x`.
- Aliases come from the RPC or gateway views and are cached per network.

**Phase 6: UI.**

- A wallet chooser, plus a "Paying on: …" line that replaces the hidden `t` key.
- Confirm and success screens for each route, including "what your wallet will show" for EVM calls.
- Balances on the chain the route uses, a "paid on Tezos X" label, and the advanced network override.
- `config.js` gets profiles for `l1`, `shadownet`, `previewnet` and `etherlink`. `etherlink` is defined but disabled.

**Phase 7: end-to-end on Previewnet.**

- Every route, with identical payouts for the same garden.
- Reverts work.
- Storage, `?to=` links, lists and the garden card all carry `0x` recipients correctly.

**Phase 8: docs.** Update the README, add a Tezos X section to `SECURITY_AUDIT.md`, and switch the description to "…Pay from a Tezos or EVM wallet." once EVM routes ship.

**Later:** an Etherlink mainnet spike and enablement, USDC on mainnet (ERC-20 to `0x` recipients first), and exact social-handle lookups.

## Decisions

1. **How Tezos pays `0x` recipients:** (a), SprinklerTz pays each `0x` directly with one `%call_evm` per recipient. One contract, one proof. Revisit (b) only if spike 1.1 shows a big cost gap.
2. **Recipient cap per route:** cap the EVM → `tz` route at 80 until the 85-recipient limit is understood, and show the reason in the UI. Keep 100 on the other routes.

## Risks

- Previewnet resets or kernel upgrades could change behaviour. Deploy scripts must be repeatable, and contract addresses live in config.
- Kukai on Tezos X may depend on an upstream Octez Connect fix.
- Etherlink Mainnet has had the Michelson interface and NAC since Ganesha (21 Aug 2026), with the same gateway types as Previewnet (checked 22 Dec 2026). Nothing here is proven on mainnet.

## First steps

See docs/MVP.md. In short: .gitignore and commit, spikes 1.1 and 1.4, then a Tezos-wallet smoke test (spike 1.5, Tezos wallets only).
