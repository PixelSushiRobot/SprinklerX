# Sprinkler X: MVP scope

> Working scope. The full plan is in `docs/PLAN.md`. Read it only when a step needs detail.
>
> **Status (2 Dec 2026): all eight steps below are done.** Start with `docs/HANDOFF.md`: it says what is
> verified, what is not, the traps, and what to do next. This file is kept as the record of the MVP scope.
>
> **Since then (18 Dec 2026):** some of the "Out of scope" list below has been built after the MVP: the EVM
> wallet routes (EIP-6963 discovery, `tz`, mixed and `0x` gardens through SprinklerTz, in `js/evm*.js`) and
> names for a pasted `0x` (`js/evmprofile.js`). The app stays on Octez Connect 5.0.5 with the Kukai link
> rewrite (`js/kukai-link.js`), because 5.0.6 did not fix Kukai web for this app.

## Goal

A Tezos wallet can pay a garden that includes `0x` recipients (mixed or all `0x`) on Previewnet, through SprinklerTz. The existing L1 flow for all-`tz` gardens stays exactly as it is.

## Settled decisions

| Topic          | Decision                                                                                                                                    |
| -------------- | ------------------------------------------------------------------------------------------------------------------------------------------- |
| Contract input | Exact `(recipient, amount)` pairs. Contract enforces `sum == pot`. Split math lives in JS.                                                  |
| Rounding       | Cumulative flooring in BigInt mutez, one shared function, so the confirm screen matches what gets paid.                                     |
| `0x` leg       | SprinklerTz pays each `0x` recipient directly with one `%call_evm`. Revisit a two-contract design only if spike 1.1 shows a large cost gap. |
| Units          | Mutez everywhere. EVM values are `mutez × 10¹²`.                                                                                            |
| Wallet library | Octez Connect 5.0.5 (5.0.6 was tried 16–18 Dec and rolled back), network `{ type: 'custom', name: 'tezosx-previewnet' }`: it worked in Temple and Kukai web, while the typed `tezosx-previewnet` failed in Temple. Kukai web needs the SDK's wallet link rewritten to `previewnet.tezosx.kukai.app` (`js/kukai-link.js`); 5.0.6 did not fix this for the app. No ECAD fork. |
| Wording        | "Tezos wallet" when describing features. Wallet pickers and the connected wallet use the wallet's own name (see PLAN.md).                   |
| Short balance  | Show the numbers and link to the faucet or bridge. No bridging inside the app.                                                              |
| Old routes     | L1 and Shadownet batch payouts stay available.                                                                                              |
| Recipient cap  | 100 per call on the SprinklerTz route.                                                                                                      |

## Steps

Do one at a time. Stop after each and show the result.

1. **Housekeeping.** Add a `.gitignore` (spike keys, tooling output) and commit the current state: rebrand, contract, docs, meta description.
2. **Spikes 1.1 and 1.4.** First, a mixed `tz` + `0x` payment in one SprinklerTz call: is it atomic, and what does each `0x` recipient cost? Then a 101-recipient call to confirm the cap of 100 rejects it. Record both results in `docs/TEZOSX_SPIKES.md`.
3. **Wallet smoke test (needs me).** Connect Kukai (web and mobile), Temple and Umami on `tezosx-previewnet`. If Kukai fails, note the failure and move on.
4. **SprinklerTz v1.** Add the `0x` leg. Input type follows the spike result. Repeatable deploy script, pinned code hash, tests for the revert cases (failing recipient, wrong total).
5. **Client modules.**
   - `plan.js`: frozen snapshot with exact mutez amounts.
   - `micheline.js`: encoder, checked against Taquito's `packDataBytes` in dev only.
   - `route.js`: all `tz` goes to the L1 batch payout; anything with `0x` goes to SprinklerTz. Explain any blocked case.
   - `0x` handling: EIP-55 checksum, plus a `kind` on each creator.
   - No new runtime dependencies beyond a vendored, pinned keccak (for the checksum).
6. **UI.** Accept a pasted `0x` address as a recipient. Add a "Paying on: …" line, confirm and success screens for the SprinklerTz route, a balance check with faucet link, and a `previewnet` profile in `config.js`.
7. **End-to-end on Previewnet.** All-`tz` through the old route (unchanged), mixed, all-`0x`, and the revert cases. Storage, `?to=` links, saved lists and the garden card must carry `0x` recipients correctly.
8. **Docs.** README status section and a Tezos X section in `SECURITY_AUDIT.md`. Leave the site description alone until EVM routes ship.

## Parked (do not start)

- EVM wallet routes (EVM → `tz`, mixed, EVM → `0x`), including `evm.js` and EIP-6963 discovery.
- Formal proof of SprinklerTz (Mi-Cho-Coq), SprinklerEvm, Foundry fuzzing, SMT checks.
- EVM identity lookups and name resolution.
- The 85-recipient limit investigation on the EVM → `tz` route.
- Etherlink mainnet, USDC, exact social-handle lookups.

## Working rules

- One step per task. Start a fresh task for each.
- Pipe long command output through `| tail -50`.
- Throwaway spike keys never get committed.
- If a step needs something not listed here, ask before expanding scope.
