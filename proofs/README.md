# Formal verification of SprinklerTz

Machine-checked statements about `contracts/sprinkler_tz.tz`, using
[Mi-Cho-Coq](https://gitlab.com/nomadic-labs/mi-cho-coq), Nomadic Labs' formal semantics of Michelson in Coq.
They run in GitHub Actions (`.github/workflows/proof.yml`), when the contract or this folder changes, or by hand.

The checks are about the deployed file itself: `gen.sh` embeds the exact text of `sprinkler_tz.tz` into Coq, and
Mi-Cho-Coq's own parser and type checker read it. Nothing is retyped by hand.

## Status

| Step | Statement | State |
| --- | --- | --- |
| 1 | Mi-Cho-Coq parses and type-checks `sprinkler_tz.tz` (`Typecheck.v`) | **Passed** 21 Dec 2026 (proof run 5): lexing, parsing, macro expansion, arity check and type checking all OK |
| 2 | If a call succeeds, it emits exactly one transfer per listed entry, each carrying that entry's amount, and the amounts sum to exactly `AMOUNT`, so the contract keeps nothing (`Conservation.v`) | **Passed** 22 Dec 2026 (proof run 17): theorem `conservation`, for every AMOUNT, every `CONTRACT` result and any fuel. Emitted internal operations are in **reverse input list order** (`List.rev` in the theorem); amounts still pair with the matching list entry. `Print Assumptions` lists only Rocq's 63-bit integer primitives and Mi-Cho-Coq's abstract BLS12-381 operations (unused by this contract); nothing from this project and no admitted steps |
| 3 | A call fails if the list is empty, has more than 100 entries, or has a zero amount (`Refusals.v`) | **Passed** 22 Dec 2026 (proof run 19): `success_requires` and its corollaries `refuses_empty`, `refuses_too_many`, `refuses_zero`, for every AMOUNT, every `CONTRACT` result and any fuel. Same assumptions as step 2; no admitted steps |

## What a proof here does and does not cover

- Covers: the contract's Michelson code, under Mi-Cho-Coq's model of Michelson.
- Assumes: that Mi-Cho-Coq's semantics matches the Tezos X node, which this project does not check. Mi-Cho-Coq
  leaves some context axiomatised (`AMOUNT`, `CONTRACT`), so the proof says nothing about what a looked-up
  contract or the Tezos X gateway then does.
- Does not cover: the gateway's `%call_evm`, the EVM side, the app's split math (`js/plan.js`), or gas.

## What users are promised vs what is proved (SX-09)

The site's story is: everyone in the garden gets the shown share, nobody else is paid, and one bad recipient
means the whole sprinkle fails. The proof and the rest of the project split that promise as follows.

| Claim | Michelson proof (`Conservation.v` / `Refusals.v`) | Elsewhere |
| --- | --- | --- |
| Empty list, more than 100 entries, or a zero mutez in the list is refused | Yes (`Refusals.v`) | — |
| On **successful** evaluation, one internal transfer is emitted per list entry and those transfer **amounts** sum to `AMOUNT` | Yes: `transfer_of` only checks each op is a transfer whose amount equals that entry's mutez (`Conservation.v`) | — |
| Each transfer goes to the **address or gateway argument** from that list entry | No: destinations and gateway parameters are not in `transfer_of` | Manual review of `sprinkler_tz.tz`; contract tests and `e2e.mjs` on testnets |
| Recipients' **balances** increased by those amounts | No | `contracts/test.mjs`, `contracts/e2e.mjs` |
| Internal ops run in **reverse list order** but still match each entry's amount | Yes (`List.rev` in the theorem) | Comment in `sprinkler_tz.tz` (SX-07) |
| A failed call (e.g. refusing `0x`) pays nobody | Not a separate theorem; failed evaluation emits no successful result | Simulation in `contracts/test.mjs`; live refuses on testnets |
| The **app** builds the same shares the dialog shows | No | `js/plan.js`, overlay freeze, SX-04 on-chain checks after sign |
| `%call_evm` / EVM crediting behaves as intended | No | Spikes, live sends, `e2e.mjs` |

"Successful evaluation keeps nothing from the pot" is **not** the same as "the contract account can never hold
tez": origination balance and protocol behaviour are outside the proof. Deploy uses a fresh contract; contract
tests assert balance 0 after sends.

Do not read the proof as end-to-end assurance that a named creator received funds on the chain the user thinks
they used. It is assurance about the **Michelson** payout loop's arithmetic and refusals, under Mi-Cho-Coq's
model, with runtime behaviour checked separately.

## Running it

From the Actions tab: "proof", then "Run workflow". The run builds Mi-Cho-Coq from source; about 3 minutes in all (21 Dec 2026). It
uses a pinned commit of Mi-Cho-Coq's dev branch (`ci.sh`), because its only release (1.0.0, 2021) lacks
instructions this contract uses (`DUP n`, `UNPAIR`, `CONTRACT %entrypoint`).
