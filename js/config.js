/* ── network config ──────────────────────────────────────────────────
   Search + resolution (objkt, hack.tez, teztree, Tezos Domains) only have
   data on MAINNET, so reads always hit mainnet. The PAYOUT network defaults
   to Mainnet; the confirm dialog's network toggle is a hidden setting,
   revealed with the "t" key for testing on Shadownet with faucet tez.      */
export const NETS = {
  // `ids` are the names a wallet may report for the account's network (lower case); the wallet
  // code uses them to refuse an account that is connected to a different network.
  shadownet: { network: 'custom', networkName: 'Shadownet', ids: ['shadownet'], label: 'Tezos Shadownet', rpc: 'https://rpc.shadownet.teztnets.com', api: 'https://api.shadownet.tzkt.io/v1', explorer: 'https://shadownet.tzkt.io', testnet: true },
  mainnet: { network: 'mainnet', networkName: 'Mainnet', ids: ['mainnet'], label: 'Tezos Mainnet', rpc: 'https://tezos-mainnet.octez.io', explorer: 'https://tzkt.io', testnet: false },
  /* Tezos X Previewnet (the Michelson side). Not a payout network you pick: a garden with a 0x
     recipient is routed here automatically (js/route.js). The wallet network is
     { type: 'custom', name: 'tezosx-previewnet' }: it worked in Temple and Kukai web, while the
     typed 'tezosx-previewnet' was rejected by Temple (docs/TEZOSX_SPIKES.md).
     `contract` is SprinklerTz; contracts/deployments.json is the source of truth and
     test/config.test.mjs fails if the two drift apart. */
  previewnet: {
    network: 'custom', networkName: 'tezosx-previewnet', ids: ['tezosx-previewnet'],
    label: 'Tezos X Previewnet',   // "Paying on" in the dialog (owner, 20 Dec 2026: the network's own name)
    rpc: 'https://michelson.previewnet.tezosx.nomadic-labs.com',
    api: 'https://api.previewnet.tezosx.tzkt.io/v1',
    explorer: 'https://tzkt.previewnet.tezosx.nomadic-labs.com',
    faucet: 'https://faucet.previewnet.tezosx.nomadic-labs.com',
    // The EVM side's JSON-RPC (sends Access-Control-Allow-Origin: *). Used only to pre-check that
    // each 0x recipient can receive tez before signing (js/evmcheck.js); never to send.
    evmRpc: 'https://evm.previewnet.tezosx.nomadic-labs.com',
    // For the EVM wallet route (js/evmtx.js): the chain an EVM wallet must be on, and the NAC
    // gateway precompile it calls (callMichelson), as used by docs/spike-scripts/evm-spike.mjs.
    evmChainId: 128064,
    evmChainName: 'Tezos X Previewnet',
    evmGateway: '0xff00000000000000000000000000000000000007',
    evmExplorer: 'https://blockscout.previewnet.tezosx.nomadic-labs.com',   // EVM transactions: /tx/<hash>
    // Kukai web's Previewnet wallet (given by the owner). js/kukai-link.js sends "Use Browser" here, because
    // Octez Connect 5.0.6 still opens the mainnet wallet for a custom network (restored 17 Dec 2026).
    kukaiLink: 'https://previewnet.tezosx.kukai.app',
    testnet: true,
    tezosx: true,
    enabled: true,
    contract: 'KT1PBUVW5Q1gSYHrGSoniYaAGy1BLoULZcyK'
  },
  /* Etherlink Shadownet Testnet (the Michelson side), the testnet that tracks the Etherlink Mainnet kernel. A hidden
     test option (owner, 22 Dec 2026): press "t", then the Tezos X dropdown (#txTogTrigger). Same SprinklerTz code
     (deployed 22 Dec, `--verify` matches the pin, contracts/test.mjs 19/19). Endpoints from docs.etherlink.com,
     network information (Michelson and EVM). No Kukai web build is known for it, so Kukai is not redirected. */
  'etherlink-shadownet': {
    network: 'custom', networkName: 'etherlink-shadownet', ids: ['etherlink-shadownet'],
    label: 'Tezos X Shadownet',   // dialog and dropdown, parallel to Tezos X Mainnet. Wallets still add the chain as Etherlink Shadownet Testnet.
    rpc: 'https://michelson.etherlink.shadownet.octez.io',
    api: 'https://api.shadownet.etherlink.tzkt.io/v1',
    explorer: 'https://shadownet.etherlink.tzkt.io',
    evmRpc: 'https://node.shadownet.etherlink.com',
    evmChainId: 127823,
    evmChainName: 'Etherlink Shadownet Testnet',
    evmGateway: '0xff00000000000000000000000000000000000007',
    evmExplorer: 'https://shadownet.explorer.etherlink.com',
    /* Where test tez comes from, by wallet kind (js/tezosx.js balanceView): the faucet pays out on the EVM side (a 0x
       account); a tz account is funded through the bridge's Michelson tab (owner, 22–23 Dec 2026: that is how both
       test accounts got theirs). */
    faucet: 'https://shadownet.faucet.etherlink.com/',
    bridge: 'https://shadownet.bridge.etherlink.com/tezos',
    testnet: true,
    tezosx: true,
    enabled: true,
    contract: 'KT1BnEzWJZeuUqNUuNCLDPPGHgjkxQUtHzea'
  },
  /* Etherlink Mainnet (the Michelson side): REAL tez. Live (25 Dec 2026): deployed, `--verify` matches pin.
     Production default (`TEZOSX_DEFAULT_KEY`). No faucet — bridge. Press `t` for test networks.
     Wallet `ids`: confirm on first connect (docs/ETHERLINK_MAINNET.md). */
  etherlink: {
    network: 'custom', networkName: 'etherlink-mainnet', ids: ['etherlink-mainnet', 'etherlink'],
    label: 'Tezos X Mainnet',   // dialog and dropdown, parallel to Tezos Mainnet. Wallets still add the chain as Etherlink Mainnet.
    rpc: 'https://michelson.etherlink.mainnet.octez.io',
    api: 'https://api.etherlink.tzkt.io/v1',
    explorer: 'https://etherlink.tzkt.io',
    evmRpc: 'https://node.mainnet.etherlink.com',
    evmChainId: 42793,
    evmChainName: 'Etherlink Mainnet',
    evmGateway: '0xff00000000000000000000000000000000000007',
    evmExplorer: 'https://explorer.etherlink.com',
    bridge: 'https://bridge.etherlink.com/tezos',
    testnet: false,
    tezosx: true,
    enabled: true,
    contract: 'KT1AEod8NZNXunVHFniau1V6kWXZsgeDMdST'
  }
};
/* Default Tezos X network for gardens with a 0x recipient (or an EVM payer). **Tezos X Mainnet** (real XTZ).
   Press **`t`** in the confirm dialog to pick Previewnet or Tezos X Shadownet for test tez. */
export const TEZOSX_DEFAULT_KEY = 'etherlink';
/* `export let`: importers see live updates when setTezosxKey runs. */
export let TEZOSX_KEY = TEZOSX_DEFAULT_KEY;
export const TEZOSX_KEYS = Object.keys(NETS).filter(k => NETS[k].tezosx && NETS[k].enabled);
export const setTezosxKey = key => { if (TEZOSX_KEYS.includes(key)) TEZOSX_KEY = key; };
export const tezosxNet = () => NETS[TEZOSX_KEY];

/* Is a connected account on the network we expect? A wallet reports its network as `type`, and
   for a custom network also as `name`; Kukai answered with the typed form even when asked for the
   custom one (docs/TEZOSX_SPIKES.md), so either may carry the name. Checked for Tezos X only: the
   existing L1 flow is left exactly as it was. */
const KNOWN_NET_IDS = (() => {
  const s = new Set();
  for (const cfg of Object.values(NETS)) {
    if (cfg.ids) for (const id of cfg.ids) s.add(id.toLowerCase());
  }
  return s;
})();

/* Security review SX-02 (24 Dec 2026): accept an account only when every network field the wallet
   reports agrees it is this network, not when one field says previewnet and another says mainnet. */
export function accountOnNet(account, net) {
  const n = account && account.network;
  if (!n || !net || !Array.isArray(net.ids)) return false;
  const want = new Set(net.ids.map(x => x.toLowerCase()));
  const onNet = id => typeof id === 'string' && want.has(id.toLowerCase());
  const foreign = id => typeof id === 'string' && id.toLowerCase() !== 'custom' && KNOWN_NET_IDS.has(id.toLowerCase()) && !onNet(id);

  const type = typeof n.type === 'string' ? n.type : '';
  const name = typeof n.name === 'string' ? n.name : '';
  if (foreign(type) || foreign(name)) return false;

  if (type && name) {
    const t = type.toLowerCase();
    if (t === 'custom') return onNet(name);
    return onNet(type) && onNet(name);
  }
  if (type) return type.toLowerCase() === 'custom' ? false : onNet(type);
  if (name) return onNet(name);
  return false;
}
export const TZKT = 'https://api.tzkt.io';  // reads — always mainnet

let payNetKey = 'mainnet'; // default payout network

export const getPayNetKey = () => payNetKey;
export const setPayNetKey = key => { payNetKey = key; };
export const payNet = () => NETS[payNetKey];
