# Sprinkler X

**Live:** https://sprinklerx.psr.fyi/

Pour one pot of tez across a garden of creators — anywhere from one to 80 — in a
single batched transaction. Pick your people, choose how to split, connect a
wallet, sign once — everyone gets watered, and you get a shareable garden card.

Plain static site — `index.html`, `css/style.css`, and a handful of native ES
modules under `js/`. No bundler, no build step: every `js/*.js` file is
loaded directly by the browser via `<script type="module">` / `import`. The
wallet forges and signs; Sprinkler X never touches the funds.

## Status: work in progress

Sprinkler X is a port of Sprinkler to [Tezos X](https://previewnet.tezosx.nomadic-labs.com/),
so a Tezos wallet can pay `0x` recipients and an EVM wallet can pay `tz` recipients in one
all-or-nothing transaction, using native atomic composability (NAC).

**What works today** (updated 18 Dec 2026), on **Tezos X Previewnet, a test network** (free test tez):
- A Tezos wallet (Temple, Kukai web) pays a garden that includes `0x` addresses, in one transaction.
- An EVM wallet (Rainbow, Rabby) pays `tz`, mixed and `0x` gardens, in one transaction through the
  Tezos X gateway. MetaMask works too, after one disconnect and reconnect (a MetaMask bug).
- A garden of only `tz` addresses, paid from a Tezos wallet, is paid exactly as the original Sprinkler
  did, on Tezos L1.

Everything here is a test-network prototype, not audited. SprinklerTz's Michelson is formally verified (Mi-Cho-Coq, `proofs/`): one transfer per entry, amounts sum to the pot, and empty, oversized or zero-amount lists are refused.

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
    but only with the SDK's Kukai link pointing at `previewnet.tezosx.kukai.app`, which the app
    rewrites (`js/kukai-link.js`). Octez Connect 5.0.6 did not fix this for the app (18 Dec 2026), so the
    app stays on 5.0.5 with the rewrite.

- **A Tezos wallet can pay a garden that includes `0x` addresses, on Tezos X Previewnet, in the
  app.** Paste a `0x` address like any other recipient. A garden with no `0x` is paid exactly as
  before (one batch of plain transfers on Tezos L1). A garden with a `0x` is paid by one call to
  SprinklerTz on Tezos X, and the confirm dialog says "Paying on: Tezos X (test network)".
  - It reads the wallet's Tezos X balance into a row under the wallet, with a faucet link if it is
    short, and does not send if the balance can't be read.
  - It signs one operation built from the plan the dialog showed, and refuses to sign if the
    garden changed after the dialog opened or the operation does not match the plan.
  - It only shows success once the network reports the operation applied. A failed one is
    reported as failed. If confirmation times out, it says so and offers no second send, so
    nobody is paid twice.
  - Wallet network is `{ type: 'custom', name: 'tezosx-previewnet' }`. A wallet account on any
    other network is refused for this route. Kukai web is sent to its Previewnet build by
    `js/kukai-link.js` (a temporary rewrite of the SDK's mainnet Kukai link).
- **An EVM wallet can pay any garden, on Tezos X Previewnet, in the app.** The wallet list finds
  installed EVM wallets (EIP-6963) and shows each by its own name and icon. Connecting adds and switches
  to Tezos X Previewnet (chain 128064). The payment is one EVM transaction to the Tezos X gateway, which
  calls SprinklerTz with the same `%split` list a Tezos wallet sends, so `tz` and `0x` recipients are
  paid in one all-or-nothing call (`js/evmtx.js`, `js/evmsend.js`).
  - It checks the EVM balance, estimates gas from the node and sets it explicitly, and waits for the
    receipt, with no second send on a timeout.
  - The route is capped at 80 recipients, the same garden limit as the other routes.
  - Before the wallet opens, every `0x` recipient is checked against the EVM node (`js/evmcheck.js`), and
    a `0x` that can't receive tez is named in the dialog and blocks sending. A failed or slow check
    counts as unknown and never blocks.
  - Rainbow: a mixed garden (2 `tz` + 2 `0x`) paid from the live site, and `contracts/e2e.mjs verify`
    confirmed every share (14 Dec 2026). Rabby and MetaMask: paid from the live site (14 Dec). MetaMask 13.55
    refuses the first send on a network a site added ([issue #47773][mm47773]); the app asks for a fresh
    connection and, if that fails, tells the user to disconnect the site in MetaMask and connect again, which works.
- **The header wallet button** shows the connected wallet's own name, icon and short address, for Tezos
  and EVM wallets, with "use another wallet" and disconnect. The confirm dialog's "From" shows the same.

[mm47773]: https://github.com/MetaMask/metamask-extension/issues/47773
- **Names and avatars for `0x` addresses** (`js/evmprofile.js`): a pasted `0x` is looked up on
  [Web3.bio](https://api.web3.bio) (ENS, Basenames, Lens, Farcaster; no key). A name is shown only if
  the profile's **own address equals the pasted one**, so an account that merely links to it is ignored.
  Names are stripped of direction overrides and zero-width characters, avatars must be `https`, and
  everything is escaped where drawn. It is display only: a miss, a failure or a slow answer leaves the
  short address and never blocks sending. An exact name such as `vitalik.eth`, `jesse.base.eth`,
  `vitalik.lens`, or `dwr.farcaster` is looked up the same way: identity and platform must match,
  the search row shows the resolved `0x` before add, and that address is what gets paid. Prefix
  and look-alike search are not done.
- `js/` modules behind that: `plan.js` (exact BigInt mutez, cumulative-flooring rounding),
  `micheline.js` (builds and re-checks the operation), `route.js` and `tezosx.js` (route and
  send flow), `chain.js` (balance and operation status), `evm-address.js` and `keccak.js` (EIP-55,
  and the rules the chain does not enforce), `token.js` (the saved and shared form of a recipient),
  `evmwallet.js` `evmtx.js` `evmsend.js` `evmcheck.js` (the EVM wallet route), `session.js` and
  `walletbar.js` (one wallet session for both kinds, and the header button).
- `test/` has about 150 unit tests (`npm test` in that folder), and `node test/mutate.mjs` breaks the code
  on purpose, about 125 ways, to confirm the tests catch it (see `docs/HANDOFF.md` for the last run). `npm run shape` in
  `contracts/` asks the node whether the app's own operation is accepted by the deployed contract.
  `contracts/e2e.mjs` checks a real send against the chain: it makes fresh recipients and then confirms
  each was paid exactly its signed share and no one else was.
- `test/browser/` (`npm run browser` in `test/`, needs Chrome) drives the real page in a headless browser
  with a **stub in place of the wallet** and every outside API stubbed (`test/browser/ui-*.mjs`, one suite
  per file). It covers the dialog, the refusals, the balance row and the exact operation handed
  to the wallet. It does not show that a real wallet accepts it.
- **Picking this up?** Start with [`docs/HANDOFF.md`](docs/HANDOFF.md): state, what is and isn't verified,
  traps, and next steps in order.
- **Real wallets, on Previewnet (see `docs/TEZOSX_SPIKES.md`):**
  - **Kukai web:** one send through the app (1 `tz` + 2 `0x`, pot 0.01) is on chain and applied, and
    `e2e.mjs` confirmed every recipient got exactly its signed share and no one else was paid.
  - **Temple:** three sends to SprinklerTz are on chain and applied, in the app's `%split` format,
    and `e2e.mjs` confirmed the fresh recipients got exactly their shares. I did not watch them being
    made, so I can't say each went through the app's page.
  - Both wallets refused a garden containing a `0x` contract that rejects tez, and nothing was paid.
  - **EVM wallets:** see the EVM wallet section above (Rainbow confirmed end to end, Rabby paid,
    MetaMask paid after one disconnect and reconnect).

**Not done**
- The `0x` pre-check has stopped a refusing address before the wallet opened with Rainbow and Rabby,
  but has **not been re-checked with Temple or Kukai**. If it is skipped, the wallet's own explanation is
  the fallback: Temple's is parsed to name the bad `0x`, Kukai gives only a code.
- The amounts are computed by the client, so the contract proves the shares add up to the pot
  but not that the split is fair. The split math is tested for exactness, not for fairness.
- A Solidity splitter, so an EVM wallet paying only `0x` recipients doesn't route through Michelson
  (it works today, but costs millions of gas even for 2 recipients).
- Formal verification beyond SprinklerTz's Michelson: the gateway, the EVM side and the split math are not covered (`proofs/README.md`).
- Wallet tests: Kukai mobile, Umami, and MetaMask without the reconnect once its bug is fixed.
- Prefix or look-alike search for EVM names. Exact names such as `vitalik.eth` do resolve.
- Anything on Etherlink mainnet.

**Known limits**
- EVM wallet to `tz` recipients stopped working at 85 brand-new recipients on Previewnet
  (gas estimation failed; the cause is not known; measured 30 Nov 2026). On Etherlink Mainnet,
  25 Dec 2026, 84 brand-new `tz` recipients failed the same estimate and 83 succeeded. The
  product cap is 80 for every garden. The limit for `0x` recipients has not been measured.
- Previewnet changes without notice, and these results are for Previewnet only. Etherlink Shadownet and Mainnet
  have the same gateway since August 2026 (checked 22 Dec), but nothing has been sent there yet.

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
  plan.js          payout plan: exact mutez shares, frozen; balance check; fee reserve
  micheline.js     builds and re-checks the SprinklerTz operation
  route.js         L1 vs Tezos X, with the reason when blocked
  tezosx.js        the Tezos X send flow, with no DOM: plan, check, send, report
  chain.js         Tezos X balance and operation-status reads
  token.js         the saved / shared form of a recipient (used by grid.js, lists.js, draft.js)
  evmprofile.js    Web3.bio names for a 0x, and exact-name lookup to a resolved 0x
  evm-address.js   0x validation: EIP-55 checksum, zero address, missing 0x
  keccak.js        small Keccak-256, only for the EIP-55 checksum
  config.js        network config (Shadownet / Mainnet / Tezos X Previewnet), active payout network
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
  kukai-link.js    temporary: sends Kukai web to its Previewnet build on the Tezos X route
  evmwallet.js     EVM wallet discovery (EIP-6963), connect, switch to Tezos X, account grant
  evmtx.js         builds the EVM transaction to the gateway (packed %split parameter), 80-recipient cap
  evmsend.js       EVM send flow: balance, gas estimate, sign, receipt wait, no second send
  evmcheck.js      pre-checks each 0x recipient can receive tez (eth_estimateGas)
  session.js       the one connected wallet, Tezos or EVM, with its name and icon
  walletbar.js     the header wallet button and menu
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
   80, ready to sprinkle at any count. Up to twelve the garden is a grid that picks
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
  campaign closed to donations is flagged and skipped. A campaign starts on its
  Tezos L1 wallet. If the garden also has a `0x`, a campaign that published an
  Etherlink XTZ wallet switches to that `0x` and the tile shows EVM. A campaign
  with only a Tezos L1 wallet cannot be sprinkled in that garden until the `0x`
  is removed.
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
fits however many come through; extras past 80, duplicates, closed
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

Payouts **default to Tezos Mainnet** — real tez, real transfers. Gardens with a **`0x`
recipient** (or an **EVM payer**) go through Tezos X on **Tezos X Mainnet** by
default (`TEZOSX_DEFAULT_KEY` in `js/config.js`). The wallet still adds that chain
under the name it publishes today, Etherlink Mainnet.

Tezos Shadownet is still built in for L1, but the network toggle is a
**hidden setting**: press **`t`** (anywhere outside a text field) to reveal the
**Network** row in the confirm dialog — *Tezos Shadownet / Tezos Mainnet* for
all-`tz` gardens, or the Tezos X dropdown (Tezos X Previewnet, Tezos X Shadownet,
Tezos X Mainnet) when the route is Tezos X. The wallet still adds Shadownet under
the name it publishes today, Etherlink Shadownet Testnet. Switching rebuilds the wallet client and drops
the current session, so you reconnect on the newly selected network; the success
link and footer follow the choice automatically.

To test on Tezos Shadownet, press `t`, switch to Tezos Shadownet, point your wallet at the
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
