# Sprinkler X

**Live:** https://sprinklerx.psr.fyi/

Pour one pot of tez across a garden of creators — anywhere from one to 100 — in a
single batched transaction. Pick your people, choose how to split, connect a
wallet, sign once — everyone gets watered, and you get a shareable garden card.

Plain static site — `index.html`, `css/style.css`, and a handful of native ES
modules under `js/`. No bundler, no build step: every `js/*.js` file is
loaded directly by the browser via `<script type="module">` / `import`. The
wallet forges and signs; Sprinkler X never touches the funds.

## Status: work in progress

Sprinkler X is a port of Sprinkler to [Tezos X](https://previewnet.tezosx.nomadic-labs.com/),
so a Tezos wallet can pay `0x` recipients and an EVM wallet can pay `tz` recipients in one
all-or-nothing transaction, using native atomic composability (NAC). **None of that is wired
into the UI yet.** The app as it stands behaves like the original Tezos-only Sprinkler:
Tezos wallet, `tz` recipients, one batched transfer on Tezos L1 (or Shadownet).

**Goal**
- Tezos wallet to `tz` recipients: unchanged, stays on L1.
- Tezos wallet to `0x`, and EVM wallet to `tz`: one transaction on Tezos X, no bridge.
- Mixed gardens of `tz` and `0x` recipients, and EVM wallet to `0x`.
- Everything that already works stays: the five split methods, name search, TTCrowd
  campaigns, `?to=` links, saved lists and the garden card.
- Previewnet (free test tez) first; Etherlink mainnet later, once the contracts are verified.

**Done**
- Rebrand to Sprinkler X (names, storage keys, events, domain).
- `contracts/sprinkler_tz.tz` (SprinklerTz v1): a Michelson contract with one entrypoint,
  `%split`, taking a list of `(tz address or 0x string, mutez)`. `tz` recipients get a plain
  transfer; `0x` recipients get one `%call_evm` on the Tezos X gateway, with no alias needed.
  The attached tez is the pot. It fails unless the amounts sum to the pot exactly, so it keeps
  nothing. No storage, no admin, 1 to 100 recipients, no zero amounts. A failing recipient
  reverts the whole call.
- Deployed on Previewnet at `KT1PBUVW5Q1gSYHrGSoniYaAGy1BLoULZcyK` (see
  `contracts/deployments.json`). The deploy script refuses to deploy unless the source matches
  a pinned code hash, and `npm run deploy -- previewnet --verify` checks a deployment against it.
  `contracts/test.mjs` passes 19 cases against it: real sends (all `tz`, mixed, all `0x`, 100
  recipients) and refused calls (wrong total, zero amount, empty list, 101 recipients, a
  failing `0x`, malformed `0x`). The refused calls are checked in simulation, so they show the
  call is rejected before sending, not that an injected operation fails on chain.
- Spikes on Previewnet, written up in [`docs/TEZOSX_SPIKES.md`](docs/TEZOSX_SPIKES.md), using
  throwaway accounts:
  - An EVM transaction to the NAC gateway, with the pot attached, ran the earlier `tz`-only
    version of the contract and paid every recipient the exact amount. Not re-run on v1.
  - A mixed `tz` + `0x` operation of 100 recipients worked.
  - Temple and Kukai web connected and signed on Previewnet through Octez Connect 5.0.5.
    Temple needs `{ type: 'custom', name: 'tezosx-previewnet' }`. Kukai web works with either,
    but only if the SDK's Kukai link is rewritten to `previewnet.tezosx.kukai.app`.

- Client modules for the Tezos X route, in `js/`, **written and tested but not used by the
  app yet** (nothing imports them except each other and the tests):
  - `plan.js`: the frozen payout plan, with exact BigInt mutez and cumulative-flooring rounding.
  - `micheline.js`: builds the `%split` operation for the wallet, and checks it against the
    plan before signing.
  - `route.js`: all-`tz` gardens go to the existing L1 route, anything with a `0x` goes to
    SprinklerTz, and a `KT1` mixed with `0x` is refused with a reason.
  - `evm-address.js` and `keccak.js`: EIP-55 checksum validation, and the rules the chain does
    not enforce (a wrong checksum, a missing `0x` and the zero address are all refused).
  - `state.js` has a `kind` on each creator and a `makeEvmCreator()` that nothing calls yet.
- `test/` has 43 unit tests (`npm test` in that folder) that check these modules against
  reference libraries, and `node test/mutate.mjs` breaks the code 20 ways on purpose to confirm
  the tests catch it. `npm run shape` in `contracts/` asks the node whether an operation built by
  the app's own modules is accepted by the deployed contract (5 of 5 passed).

**Not done**
- The amounts are computed by the client, so the contract proves the shares add up to the pot
  but not that the split is fair. The split math is tested for exactness, not for fairness.
- Solidity splitter (for EVM to EVM).
- Formal verification of the contracts. Nothing is verified yet.
- Everything in the UI: pasting a `0x` address, the "Paying on" line, the confirm and success
  screens for the Tezos X route, the balance check, and a `previewnet` profile in `config.js`.
  The wallet changes also wait for that step (the `custom` network, the Kukai link rewrite).
- Wallet tests: Kukai mobile and Umami.
- Anything on Etherlink mainnet.

**Known limits**
- EVM wallet to `tz` recipients stopped working at 85 brand-new recipients (gas estimation
  fails; the cause is not known). 80 is the safe ceiling for now.
- Previewnet changes without notice, and Etherlink mainnet runs an older kernel, so these
  results are for Previewnet only.

```
index.html        markup only
css/style.css      all styles
contracts/
  sprinkler_tz.tz  Michelson splitter: pays tz and 0x recipients exact amounts, keeps nothing
  deployments.json pinned code hash and the deployed address per network
  hash.mjs         print or pin the contract's code hash
  deploy.mjs       originate it (needs SPRINKLERX_TZ_KEY), or --verify a deployment
  test.mjs         the test runner; cases.mjs holds the cases
  shape.mjs        checks the app's own operation against the deployed contract (simulation)
  lib.mjs          shared helpers (networks, hashing, retrying RPC reads)
  package.json     dev tooling only: Taquito, pinned. The site ships none of this
test/              unit tests for the js/ modules above (dev tooling only, like contracts/)
docs/
  TEZOSX_SPIKES.md measured Tezos X Previewnet results and open questions
js/
  plan.js          payout plan: exact mutez shares, frozen (not used by the app yet)
  micheline.js     builds and checks the SprinklerTz operation (not used by the app yet)
  route.js         L1 vs Tezos X, with the reason when blocked (not used by the app yet)
  evm-address.js   0x validation: EIP-55 checksum, zero address, missing 0x
  keccak.js        small Keccak-256, only for the EIP-55 checksum
  config.js        network config (Shadownet / Mainnet), active payout network
  theme-init.js    applies the saved theme before first paint (classic script in <head>)
  theme.js         the light / dark / system toggle
  dom.js           tiny $(id) helper
  state.js         the garden's creators, grid columns, split method, split math
  avatar.js        identicon generation (rng + SVG/canvas)
  escape.js        escapeHTML — for any third-party profile data going into innerHTML
  base58check.js   Tezos address checksum validation
  api.js           TzKT / objkt / hack.tez / Teztree / TTCrowd resolution & search
  grid.js          the "your garden" grid, drag-to-reorder, method picker, share link
  search.js        the search box, campaign browse & results dropdown
  presets.js       the 9 / 90 / 900 / Custom pot chips
  garden.js        the shareable "garden" canvas card
  overlay.js       confirm dialog, hidden network toggle, sprinkle flow
  wallet.js        Octez Connect (tzip-10) integration
  main.js          bootstraps everything else
```

`wallet.js` catches its own CDN-load failure internally (`walletReady()` /
`walletLoadError()`) rather than throwing, so a bad CDN response degrades to
a clear in-app error instead of breaking the rest of the module graph — same
isolation goal as before, without needing a separate script tag or a
`window`-global bridge. See `SECURITY_AUDIT.md` for a from-an-attacker's-view
review of this codebase (now fully remediated).

## What it does

1. **Pick your people.** Search by name or paste addresses — anywhere from one to
   100, ready to sprinkle at any count. Up to twelve the garden is a grid that picks
   its columns from the count (a short last row centres itself on the card); past
   twelve it becomes a scrolling list, with a numbers card instead of a grid.
2. **Pick a pot.** Any amount of tez, with 9 / 90 / 900 presets.
3. **Choose how to sprinkle.** Five split methods (below).
4. **Sprinkle.** Connect a Tezos wallet and sign one batched payout — every
   transfer in a single operation, amounts computed in exact mutez so the
   shares sum precisely to the pot.
5. **Share.** A generated "garden" card with everyone's avatar, a link to the
   transaction, and share buttons for X, Farcaster and Bluesky. Each post carries the
   garden's `?to=` link (or just the homepage on Bluesky / Farcaster when a long
   list won't fit their length limits). Where the browser can copy images
   (desktop), sharing also copies the card so it can be pasted into the post; where
   it can share files (phones), **Share card** opens the system share sheet with the
   image. **Download card** works everywhere, and the footer has **copy list link**
   and **save as list**. Link previews use a static `og-image.png`.

## The five ways to split

Every method clears a small floor first, so nobody gets dust and no two shares
tie. Then the remainder is distributed by the method's weights:

- **Everyone Eats** — equal pour for everyone.
- **I Am The Boss** — drag to rank; #1 gets the biggest pour.
- **Big Tree Energy** — more to the most active onchain (by transaction count).
- **Save The Ants** — more to the least-funded (by current wallet balance).
- **YOLO** — weighted random, with a Jackpot mode that can swing big.

## What you can add

- **TTCrowd campaigns** — focus the empty search box to browse active
  crowdfunding campaigns on [TTCrowd](https://crowd.thetezos.com), or type to
  filter them alongside creator results. Each row shows the campaign, its
  percent raised, and its steward(s) — resolved to an objkt name where one
  exists — with a link out to the campaign page. "Fill all" seeds the grid from
  the active list. Adding a campaign uses its onchain recipient wallet; a
  campaign closed to donations is flagged and skipped.
- **Names** — type a partial name to search three live directories at once:
  objkt aliases, hack.tez builders, and Teztree handles. Results are deduped by
  wallet and tagged by source; hack.tez rows also show builder status and
  project count.
- **`.tez` names** — any Tezos Domains name, including subdomains like
  `name.hack.tez`. Resolved via TzKT. When a wallet owns several names, the
  display name prefers its reverse (primary) record, then the shortest top-level
  name.
- **Raw addresses** — any `tz1` / `tz2` / `tz3` wallet. Paste one, or paste a
  whole list at once (newline / comma / space separated).
- **`KT1` contracts** — smart-contract donation addresses (e.g. a DAO or
  multisig) work **on mainnet**, as long as the contract can receive a plain tez
  transfer. They can't be used on a testnet — see limitations.

### Prefill from a link

`?to=` takes the same list you could paste — wallets, `.tez` names, and TTCrowd
campaign slugs, comma / space / semicolon separated — and runs it through the
paste path:

```
https://sprinklerx.psr.fyi/?to=alice.tez,8scribo,tz1…
```

Each token is tried as a wallet, then a `.tez` name, then a campaign slug
(resolved against the campaign list, with a `/summary` fallback). The garden
fits however many come through; extras past 100, duplicates, closed
campaigns and invalid entries are dropped and counted in the status line. Only
recipients are settable — no names, avatars, pot, split, network, or wallet
action come from the URL, so a link can't label an address or move money.

The **copy link** button under *sprinkle it* does the reverse: it
serializes your current garden back into a `?to=` URL — emitting a campaign slug,
then a `.tez`, then the raw wallet, whichever is cleanest per recipient — in the
order you've arranged them.

For display, a creator's name prefers a clean username (objkt alias, then
Teztree handle) over a raw `.tez` domain. Avatars come from each source's own
image service, so most recipients show a real picture.

## Networks

Search and resolution only have data on **mainnet** — objkt, hack.tez, Teztree,
and Tezos Domains are all mainnet catalogs. So search always runs against
mainnet.

Payouts **default to Mainnet** — real tez, real transfers. The Shadownet test
network is still built in, but the network toggle is a **hidden setting**: press
**`t`** (anywhere outside a text field) to reveal the *Shadownet · test /
Mainnet · real* toggle in the confirm dialog. Switching rebuilds the wallet
client and drops the current session, so you reconnect on the newly selected
network; the success link and footer follow the choice automatically.

To test on Shadownet, press `t`, switch to Shadownet, point your wallet at the
custom RPC `https://rpc.shadownet.teztnets.com`, and fund it from
`https://faucet.shadownet.teztnets.com`. The default payout network is the
`payNetKey` value at the top of `js/config.js`.

## Data / API stack

- **[Octez Connect](https://github.com/trilitech/octez.connect)**
  (`@tezos-x/octez.connect-sdk@5.0.5`, pinned in `js/wallet.js`, the tzip-10 wallet standard, formerly Beacon)
  — wallet connect + the batched payout. No Taquito: the wallet forges and signs,
  so there's no forging/bignumber dependency. Loaded via dynamic `import()` from
  esm.sh so a CDN failure surfaces an error instead of hanging.
- **[TzKT](https://api.tzkt.io)** — `.tez` name resolution (forward + reverse),
  account activity (`numTransactions`) and balance for the weighting methods, and
  the transaction explorer links.
- **[objkt](https://data.objkt.com/v3/graphql)** — alias search and clean display
  names (GraphQL); `avatar.objkt.com/v1/{address}` for avatars (custom if set,
  generated default otherwise).
- **hack.tez** — builder search (`/api/v1/members?q=`, substring over
  name/bio/skills/projects); `urls.avatar` for custom-or-generated hackatars.
- **Teztree** — handle directory (`/api/v1/handles/recent`, fetched once and
  filtered locally, since Teztree has no search endpoint).

Mainnet RPC is `https://tezos-mainnet.octez.io` (official Octez node). Avoid
`*.ecadinfra.com` — ECAD's free public RPC was retired 2026-05-31, and Ghostnet
is gone; Shadownet replaces it.

## Limitations

- **KT1 contracts are mainnet-only.** A smart contract has to be originated on
  the network you're sending on, so a mainnet contract doesn't exist on
  Shadownet — a test payout to it fails simulation. Sprinkler X blocks this with a
  clear message and asks you to switch to mainnet. Also, not every KT1 can
  receive a plain transfer; contracts without a payable default entrypoint will
  fail even on mainnet.
- **"Save The Ants" uses current balance** as a funding proxy, not lifetime tez
  received. A wallet that earned a lot and spent it reads as "needy." Good
  enough as a signal; swap for a true total-received query to make it precise.
- **Search is mainnet-only.** On a testnet, name search returns little — use raw
  addresses there.
- **Garden card avatars need CORS.** The card exports via canvas, so an avatar
  only draws onto it if the image loads CORS-clean; otherwise that tile falls
  back to a monochrome identicon (so a cross-origin image can never taint the
  canvas and break the PNG export). The on-page tiles always show the avatar.
- **Custom testnets can be finicky.** Shadownet is a custom Beacon network; some
  wallets are picky about adding one.

## Deploy

Copy the whole repo (`index.html`, `css/`, `js/`, the icon files and `og-image.png`) to any
static host — it's served as-is, no build step. Note that wallet connect and
the live API calls only work from a real host, not a sandboxed preview (CSP
blocks the CDN import and external
fetches).
