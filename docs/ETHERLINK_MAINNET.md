# Etherlink Mainnet: turn Sprinkler X on (owner runbook)

Real XTZ on the Michelson side. Gardens with a `0x` recipient (or an EVM payer) default to **Etherlink Mainnet** after deploy and config are in place. An independent audit is **recommended**, not a gate.

**Repo state (25 Dec 2026):** SprinklerTz on Etherlink Mainnet at **`KT1AEod8NZNXunVHFniau1V6kWXZsgeDMdST`** (`--verify` OK). `NETS.etherlink.enabled` is true. **`TEZOSX_DEFAULT_KEY` is `etherlink`** (production). Press **`t`** in the confirm dialog to pick Previewnet or Etherlink Shadownet for test tez. Smokes: Temple (`0x`), MetaMask (`tz`), Rabby (mixed).

---

## Phase A — Automated checks (you or CI)

From the repo root:

```bash
cd contracts
npm ci
npm run preflight -- etherlink
```

Expect: chain `NetXohUVN5QWR4f`, gateway `KT18oDJJKXMKhfE1bSuAPGp92pYcwVDiqsPw` has `%call_evm`, EVM chain id **42793**.

Optional: confirm the pinned source still matches Shadownet:

```bash
npm run deploy -- etherlink-shadownet --verify
```

---

## Phase B — Fund a deployer (manual)

1. **Create or pick a throwaway `tz` account** you will use only for deploy (Temple, Kukai, or a fresh key). Never commit `edsk…`.
2. **Get Michelson-side XTZ on Etherlink Mainnet** (there is no faucet):
   - Open [Etherlink bridge](https://bridge.etherlink.com/tezos) (Michelson / Tezos tab).
   - Bridge a small amount from Tezos L1 mainnet (or another supported path) to your `tz` address on **Etherlink Mainnet**.
3. **Balance target:** deploy needs **≥ 0.3 XTZ** (300_000 mutez) on the Michelson account for origination fees and storage; keep a bit extra for one test sprinkle later.

---

## Phase C — Deploy SprinklerTz (manual, uses secret key)

Only on a machine you trust. The key is read from the environment once and never written to disk by these scripts.

```bash
cd contracts
export SPRINKLERX_TZ_KEY='edsk…'   # your funded Etherlink Michelson key
npm run deploy -- etherlink
npm run deploy -- etherlink --verify
```

On success:

- `contracts/deployments.json` gains `networks.etherlink` with `address` and `operation`.
- TzKT link is printed; open it and confirm the contract is **originated**.

**Do not** paste the secret key into chat, commits, or CI logs.

---

## Phase D — Enable the app (manual edit + deploy site)

1. Open `js/config.js`, find `etherlink: { … }`.
2. Set **`contract`** to the KT1 from `deployments.json` → `networks.etherlink.address` (must match `test/config.test.mjs` expectations once enabled).
3. Set **`enabled: true`**.
4. Commit and push (or deploy your static host the way you usually ship Sprinkler X).

The hidden Tezos X toggle (`t` in the confirm dialog) will show **Etherlink** automatically (`js/overlay.js` builds buttons from `TEZOSX_KEYS`).

**Default network:** `TEZOSX_KEY` starts as **`etherlink`** (`TEZOSX_DEFAULT_KEY`). To test on Previewnet or Shadownet without changing code, press **`t`** and use the Tezos X dropdown.

---

## Phase E — Confirm wallet network names (manual, before real sends)

`js/config.js` expects Michelson wallet metadata like:

- `networkName: 'etherlink-mainnet'`
- `ids: ['etherlink-mainnet', 'etherlink']`

Temple ships Etherlink as a default network (v2.0.18+). **You must confirm** what Beacon reports after connect:

1. Host the enabled build (or run locally: `npx serve .` from repo root).
2. Add a **single `tz` test recipient** and a tiny pot (e.g. 0.001 XTZ). Use a garden **without** `0x` if you want to stay on L1 first; for Tezos X, add one `0x` or connect an EVM wallet so the route is Tezos X.
3. For Tezos X, the dialog should already say **Tezos X Mainnet**; use **`t`** only if you need a test network. The EVM wallet still lists the chain as Etherlink Mainnet.
4. Connect **Temple** (or Kukai) on Etherlink Michelson.
5. If the dialog shows a **network mismatch**, open the browser console and inspect the connected account’s `network` object (type/name). If the wallet uses a string not in `ids`, add it to `etherlink.ids` in `js/config.js` (lowercase) and redeploy.

**Kukai:** Previewnet uses a custom host (`kukaiLink`). There is no known Etherlink-mainnet Kukai URL in config yet; if Kukai fails with `NETWORK_NOT_SUPPORTED`, treat Temple-first as the gate and file the Kukai URL when you find it.

**EVM wallets:** Switch the wallet to **Etherlink Mainnet**, chain id **42793**, RPC `https://node.mainnet.etherlink.com` (see [Etherlink EVM docs](https://docs.etherlink.com/evm/get-started/network-information/)).

---

## Phase F — Smoke sends (manual, real funds)

Use **small amounts**. Record hashes in `docs/HANDOFF.md` when done.

| # | Route | Wallet | Garden | Pass criteria |
|---|--------|--------|--------|----------------|
| 1 | Tezos X | Temple (tz) | 1× `tz` recipient | Applied op; TzKT shows `%split` to your KT1; success screen; pending clears |
| 2 | Tezos X | Temple (tz) | 1× `tz` + 1× `0x` | Both legs applied; `0x` balance +10¹² wei per mutez |
| 3 | Tezos X | Rainbow/Rabby/MetaMask | 1× `tz` or mixed | Receipt matches plan; `e2e.mjs verify`-style checks in the UI success path |

If anything fails **before** broadcast, note the message (refusal vs unknown pending). If hash is lost, use the pending pause flow (SX-01) and TzKT/explorer to confirm.

---

## Phase G — After smoke tests

- [ ] Check off **Etherlink mainnet** in `docs/HANDOFF.md`.
- [ ] Decide whether `TEZOSX_KEY` default should be `etherlink`.
- [ ] Optional: run `contracts/e2e.mjs` against mainnet with a funded key (same env var pattern as deploy) for scripted verification.

---

## Quick reference

| Item | Value |
|------|--------|
| Michelson RPC | `https://michelson.etherlink.mainnet.octez.io` |
| Michelson chain id | `NetXohUVN5QWR4f` |
| TzKT API | `https://api.etherlink.tzkt.io/v1` |
| EVM RPC | `https://node.mainnet.etherlink.com` |
| EVM chain id | 42793 (`0xa729`) |
| Gateway (hard-coded in contract) | `KT18oDJJKXMKhfE1bSuAPGp92pYcwVDiqsPw` |
| EVM gateway precompile | `0xff00000000000000000000000000000000000007` |
| Bridge | `https://bridge.etherlink.com/tezos` |