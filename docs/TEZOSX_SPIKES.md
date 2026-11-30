# Tezos X Previewnet — spike results

Measured on Tezos X Previewnet (EVM chain 128064, Michelson `NetXY2oPPzkxUW1`,
protocol `PsUshuai`, EVM node 0.69), 30 Nov 2026. Throwaway accounts, faucet funds.
Reproduce before relying on any number here: Previewnet changes without notice, and
Etherlink mainnet runs an older kernel (it has no `materialize_alias` entrypoint and
derives `tz1` EVM aliases differently).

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
The `100` size cap is in the source but has not been exercised with 101 entries yet.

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
  Not yet tested: a `0x` that is a smart-contract wallet, and the `0x` leg paying from
  inside one atomic operation together with `tz` recipients.

## Not yet tested

- Octez Connect 5.0.5 with `tezosx-previewnet` on Kukai, Temple and Umami (needs real
  wallets).
- Michelson → EVM leg of a mixed garden in one operation (SprinklerTz calling
  SprinklerEvm), and EVM → Michelson → EVM.
- Any of this on Etherlink mainnet.
- Web3.bio behaviour under load.
