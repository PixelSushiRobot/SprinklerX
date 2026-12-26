import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { NETS, TEZOSX_KEY, TEZOSX_DEFAULT_KEY, TEZOSX_KEYS, setTezosxKey, tezosxNet, accountOnNet } from '../js/config.js';
import { routeLabel } from '../js/route.js';
import { routeFor } from '../js/tezosx.js';

const deployments = JSON.parse(fs.readFileSync(new URL('../contracts/deployments.json', import.meta.url), 'utf8'));

test('the contract address in config.js is the deployed one in contracts/deployments.json', () => {
  assert.equal(NETS.previewnet.contract, deployments.networks.previewnet.address);
});

test('defaults: L1 mainnet and Tezos X Mainnet; testnets via `t`', () => {
  assert.equal(TEZOSX_DEFAULT_KEY, 'etherlink');
  assert.equal(TEZOSX_KEY, 'etherlink');
  assert.equal(tezosxNet(), NETS.etherlink);
  assert.equal(NETS.etherlink.testnet, false);
  assert.equal(NETS.previewnet.testnet, true);
  assert.equal(NETS.previewnet.tezosx, true);
  // the existing L1 networks are untouched and carry no Tezos X fields
  for (const k of ['mainnet', 'shadownet']) {
    assert.equal(NETS[k].tezosx, undefined);
    assert.equal(NETS[k].contract, undefined);
    assert.equal(NETS[k].kukaiLink, undefined);
  }
  assert.equal(NETS.shadownet.api, 'https://api.shadownet.tzkt.io/v1');
  assert.equal(NETS.mainnet.network, 'mainnet');
  assert.equal(NETS.mainnet.testnet, false);
  assert.equal(NETS.mainnet.label, 'Tezos Mainnet');
  assert.equal(NETS.shadownet.label, 'Tezos Shadownet');
  assert.equal(NETS.shadownet.networkName, 'Shadownet');   // wallet name, not the display label
});

test('Previewnet uses the wallet network that worked in Temple and Kukai web', () => {
  assert.equal(NETS.previewnet.network, 'custom');
  assert.equal(NETS.previewnet.networkName, 'tezosx-previewnet');
});

test('Previewnet endpoints are the ones recorded in docs/TEZOSX_SPIKES.md', () => {
  assert.equal(NETS.previewnet.rpc, 'https://michelson.previewnet.tezosx.nomadic-labs.com');
  assert.equal(NETS.previewnet.api, 'https://api.previewnet.tezosx.tzkt.io/v1');
  assert.equal(NETS.previewnet.kukaiLink, 'https://previewnet.tezosx.kukai.app');   // restored 17 Dec 2026
  assert.equal(NETS.previewnet.evmRpc, 'https://evm.previewnet.tezosx.nomadic-labs.com');
  assert.equal(NETS.previewnet.evmChainId, 128064);
  assert.equal(NETS.previewnet.evmChainName, 'Tezos X Previewnet');
  assert.equal(NETS.previewnet.evmExplorer, 'https://blockscout.previewnet.tezosx.nomadic-labs.com');
  assert.equal(NETS.previewnet.evmGateway, '0xff00000000000000000000000000000000000007');
  for (const k of ['mainnet', 'shadownet']) assert.equal(NETS[k].evmRpc, undefined);
  for (const k of ['mainnet', 'shadownet']) assert.equal(NETS[k].evmGateway, undefined);
});

test('accountOnNet accepts the forms the wallets reported, and nothing else', () => {
  const net = NETS.previewnet;
  assert.equal(accountOnNet({ network: { type: 'custom', name: 'tezosx-previewnet' } }, net), true);   // Temple
  assert.equal(accountOnNet({ network: { type: 'tezosx-previewnet' } }, net), true);                   // Kukai
  assert.equal(accountOnNet({ network: { type: 'custom', name: 'TezosX-Previewnet' } }, net), true);   // case-insensitive
  for (const wrong of [
    { network: { type: 'mainnet' } }, { network: { type: 'custom', name: 'Shadownet' } }, { network: { type: 'shadownet' } },
    { network: { type: 'custom' } }, { network: {} }, { network: null }, {}, null, undefined,
    { network: { type: 'tezosx-mainnet' } },
  ]) assert.equal(accountOnNet(wrong, net), false, JSON.stringify(wrong));
  assert.equal(accountOnNet({ network: { type: 'tezosx-previewnet' } }, NETS.mainnet), false);
  assert.equal(accountOnNet({ network: { type: 'tezosx-previewnet' } }, undefined), false);
  // SX-02: a contradictory descriptor must not pass just because one field matches
  assert.equal(accountOnNet({ network: { type: 'mainnet', name: 'tezosx-previewnet' } }, net), false);
  assert.equal(accountOnNet({ network: { type: 'tezosx-previewnet', name: 'not-a-real-network-id' } }, net), false);
});

/* Etherlink Shadownet Testnet, a hidden test choice for the Tezos X route (owner, 22 Dec 2026). */
test('Etherlink Shadownet: deployed contract, its own chain, and the endpoints from docs.etherlink.com', () => {
  const n = NETS['etherlink-shadownet'];
  assert.equal(n.contract, deployments.networks['etherlink-shadownet'].address);
  assert.equal(n.tezosx, true); assert.equal(n.testnet, true); assert.equal(n.enabled, true);
  assert.equal(n.label, 'Tezos X Shadownet');
  assert.equal(n.evmChainName, 'Etherlink Shadownet Testnet');   // the name wallets still publish for chain 127823
  assert.equal(n.network, 'custom'); assert.deepEqual(n.ids, ['etherlink-shadownet']);
  assert.equal(n.rpc, 'https://michelson.etherlink.shadownet.octez.io');
  assert.equal(n.api, 'https://api.shadownet.etherlink.tzkt.io/v1');
  assert.equal(n.evmRpc, 'https://node.shadownet.etherlink.com');
  assert.equal(n.evmChainId, 127823);
  assert.equal(n.evmGateway, NETS.previewnet.evmGateway);
  assert.equal(n.evmExplorer, 'https://shadownet.explorer.etherlink.com');
  assert.equal(n.kukaiLink, undefined);   // no Kukai web build known for it
  assert.notEqual(n.contract, NETS.previewnet.contract);
  assert.notEqual(n.evmChainId, NETS.previewnet.evmChainId);
});

test('the Tezos X network: Etherlink by default, switchable to any enabled Tezos X network', () => {
  assert.deepEqual(TEZOSX_KEYS, ['previewnet', 'etherlink-shadownet', 'etherlink']);
  try {
    setTezosxKey('etherlink-shadownet');
    assert.equal(TEZOSX_KEY, 'etherlink-shadownet');   // a live binding: importers see the switch
    assert.equal(tezosxNet(), NETS['etherlink-shadownet']);
    assert.equal(routeLabel('tezosx'), 'Tezos X Shadownet');
    setTezosxKey('etherlink');
    assert.equal(tezosxNet(), NETS.etherlink);
    assert.equal(routeLabel('tezosx'), 'Tezos X Mainnet');
    for (const bad of ['mainnet', 'shadownet', 'nope', undefined]) {
      setTezosxKey(bad);
      assert.equal(tezosxNet(), NETS.etherlink, String(bad));   // ignored: not a Tezos X network
    }
  } finally { setTezosxKey('etherlink'); }
  assert.equal(tezosxNet(), NETS.etherlink);
  assert.equal(routeLabel('tezosx'), 'Tezos X Mainnet');
});

test('Tezos X Mainnet: deployed contract, endpoints, pickable when enabled (25 Dec 2026)', () => {
  const n = NETS.etherlink;
  assert.equal(n.contract, deployments.networks.etherlink.address);
  assert.equal(n.tezosx, true); assert.equal(n.testnet, false); assert.equal(n.enabled, true);
  assert.equal(n.label, 'Tezos X Mainnet');
  assert.equal(n.evmChainName, 'Etherlink Mainnet');   // the name wallets still publish for chain 42793
  assert.equal(n.network, 'custom'); assert.deepEqual(n.ids, ['etherlink-mainnet', 'etherlink']);
  assert.equal(n.rpc, 'https://michelson.etherlink.mainnet.octez.io');
  assert.equal(n.api, 'https://api.etherlink.tzkt.io/v1');
  assert.equal(n.evmRpc, 'https://node.mainnet.etherlink.com');
  assert.equal(n.evmChainId, 42793);
  assert.equal(n.evmGateway, '0xff00000000000000000000000000000000000007');
  assert.equal(n.faucet, undefined);
  assert.match(n.bridge, /^https:\/\/bridge\.etherlink\.com\//);
  assert.ok(TEZOSX_KEYS.includes('etherlink'));
  try {
    setTezosxKey('etherlink');
    assert.equal(tezosxNet(), NETS.etherlink);
  } finally { setTezosxKey('etherlink'); }
  const r = routeFor([{ kind: 'evm', addr: '0xd8dA6BF26964aF9D7eEd9e03E53415D37aA96045', name: 'a' }], n, 'tezos');
  assert.equal(r.route, 'tezosx');
});
