# Spike scripts (reference only, not maintained)

These are the throwaway scripts used to find out how Tezos X behaves, saved so the next agent can see
exactly what was tried. **They are not wired to the repo and will not run as they are.** Results and
conclusions are in `docs/TEZOSX_SPIKES.md`; read that first. Copy an idea, not the file.

Why they do not run as-is:
- `lib.mjs` reads a key file at `/tmp/sprinklerx-spike/keys.json`, which was deliberately never committed
  (it holds the throwaway spike keys, see `docs/HANDOFF.md`). To reuse a script, create your own funded
  throwaway account and point `lib.mjs` at it.
- They import `ethers` and Taquito from a `node_modules` that lived next to them in `/tmp`, not from
  this repo. The versions used are in `contracts/package.json` and `test/package.json`.
- Several read `contracts/sprinkler_tz.tz.addr`, a file the early origination script wrote and that is now
  gitignored. The current address is in `contracts/deployments.json`.
- `t1.mjs` to `t9.mjs` and `probe.tz` / `mixed.tz` target **old prototype contracts**, not the deployed
  SprinklerTz v1. `evm-spike.mjs` is the exception: it targets the deployed v1.

| File | What it showed |
|---|---|
| `probe.tz`, `t1.mjs` | A Michelson contract can pay a `0x` through the gateway's `%call_evm`, with tez attached, no alias needed. A refusing `0x` fails the call. |
| `t2.mjs` | An EVM wallet can call `callMichelson` on `0xff...07` with value attached. The `data` is Micheline binary without the `0x05` pack tag. |
| `t4.mjs`, `t6.mjs`, `gw-probe.mjs` | Cost and limits of the EVM to Michelson route; what the gateway accepts as an address (wrong checksum, no `0x` and the zero address are all accepted). |
| `mixed.tz`, `t7.mjs`, `t8.mjs`, `t9.mjs` | A mixed `tz` + `0x` operation of 100 recipients works in one call; cost per recipient kind; the 100 cap. |
| `evm-spike.mjs` | EVM wallet to the deployed SprinklerTz v1: all `tz`, mixed, all `0x`, and a refusal that reverts on chain. |

The scripts that DO run and are maintained live in `contracts/` (`deploy.mjs`, `test.mjs`, `shape.mjs`, `e2e.mjs`)
and `test/` (unit tests and `test/browser/`).
