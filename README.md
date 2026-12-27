# Sprinkler X

**Live:** https://sprinklerx.psr.fyi/

Sprinkler X pours one pot of tez from any wallet to any wallet, in a single transaction. Pay from a Tezos wallet or an EVM wallet, and send to Tezos addresses, `0x` addresses, names, and campaigns in the same garden. Pick who to support, choose how to split, connect a wallet, and sign once. Everyone gets their share, and you get a garden card to share.

A garden holds 1 to 80 people. Sprinkler X never holds the funds. Your wallet signs the payment.

## How it works

1. **Pick your people.** Search a name, paste a wallet, or drop in a whole list.
2. **Pick a pot.** Use 10, 100, or 1000 XTZ, or type your own amount.
3. **Choose how to sprinkle.** Five split methods are listed below.
4. **Sprinkle.** Review the shares, connect a wallet, and sign once.
5. **Share.** Download or share the garden card, copy the garden link, or post to X, Farcaster, or Bluesky.

## Who you can add

- **Tezos wallets** — `tz1`, `tz2`, and `tz3` addresses.
- **EVM wallets** — `0x` addresses.
- **Names** — `.tez` names, plus exact ENS, Basename, Lens, and Farcaster names such as `vitalik.eth`.
- **Search** — type part of a name to find people from objkt, hack.tez, and Teztree.
- **TTCrowd campaigns** — browse active campaigns on [TTCrowd](https://crowd.thetezos.com), or type to filter them. A campaign that is closed to donations is skipped.

You can paste one address or a whole list, separated by commas, spaces, or new lines.

Each tile shows whether that person is paid as Tezos or EVM.

## Wallets

Connect a Tezos wallet such as Temple or Kukai, or an EVM wallet such as MetaMask, Rainbow, or Rabby.

- A garden of only Tezos addresses, paid from a Tezos wallet, is paid on Tezos Mainnet.
- A garden that includes a `0x` address, or a payment from an EVM wallet, is paid on Tezos X Mainnet.

The confirm dialog shows which network the payment uses, the wallet, and each share before you sign.

## Campaigns

A campaign starts on its Tezos wallet. If the garden also has a `0x` address, a campaign that accepts Tezos X donations switches to its `0x` wallet, and the tile shows EVM.

A campaign that only accepts Tezos donations can be paid in an all-Tezos garden. In a garden with a `0x` address, remove that `0x` or the campaign before sprinkling.

## The five ways to split

- **Everyone Eats** — an equal share for everyone.
- **I Am The Boss** — drag to rank. First place gets the biggest share.
- **Big Tree Energy** — more to the people who are most active on chain.
- **Save The Ants** — more to the people with the smallest current balance.
- **YOLO** — a weighted random split, with a Jackpot mode that can swing big.

## Lists and links

Save a garden as a list and load it again later. **Copy link** makes a `?to=` link that opens the same garden:

```
https://sprinklerx.psr.fyi/?to=alice.tez,8scribo,tz1…
```

A link can fill the garden. It cannot set the pot, the split, or the wallet.

## Good to know

- Payments use real tez on Tezos Mainnet or Tezos X Mainnet.
- A Tezos contract address (`KT1`) can be paid in an all-Tezos garden on Tezos Mainnet, when that contract accepts a plain tez transfer.
- Name search uses mainnet names.
- Up to twelve people, the garden is a grid. Past twelve, it becomes a list.
