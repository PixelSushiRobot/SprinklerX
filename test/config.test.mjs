import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { NETS, TEZOSX_KEY, TEZOSX_KEYS, setTezosxKey, tezosxNet, accountOnNet } from '../js/config.js';
import { routeLabel } from '../js/route.js';

const deployments = JSON.parse(fs.readFileSync(new URL('../contracts/deployments.json', import.meta.url), 'utf8'));

test('the contract address in config.js is the deployed one in contracts/deployments.json', () => {
  assert.equal(NETS.previewnet.contract, deployments.networks.previewnet.address);
});

test('config.js never points the app at a mainnet or other network by accident', () => {
  assert.equal(TEZOSX_KEY, 'previewnet');
  assert.equal(tezosxNet(), NETS.previewnet);
  assert.equal(NETS.previewnet.testnet, true);
  assert.equal(NETS.previewnet.tezosx, true);
  // the existing L1 networks are untouched and carry no Tezos X fields
  for (const k of ['mainnet', 'shadownet']) {
    assert.equal(NETS[k].tezosx, undefined);
    assert.equal(NETS[k].contract, undefined);
    assert.equal(NETS[k].kukaiLink, undefined);
  }
  assert.equal(NETS.mainnet.network, 'mainnet');
  assert.equal(NETS.mainnet.testnet, false);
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
});

/* Etherlink Shadownet Testnet, a hidden test choice for the Tezos X route (owner, 22 Dec 2026). */
test('Etherlink Shadownet: deployed contract, its own chain, and the endpoints from docs.etherlink.com', () => {
  const n = NETS['etherlink-shadownet'];
  assert.equal(n.contract, deployments.networks['etherlink-shadownet'].address);
  assert.equal(n.tezosx, true); assert.equal(n.testnet, true); assert.equal(n.enabled, true);
  assert.equal(n.label, 'Etherlink Shadownet');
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

test('the Tezos X network: Previewnet by default, switchable only to another Tezos X network', () => {
  assert.deepEqual(TEZOSX_KEYS, ['previewnet', 'etherlink-shadownet']);
  try {
    setTezosxKey('etherlink-shadownet');
    assert.equal(TEZOSX_KEY, 'etherlink-shadownet');   // a live binding: importers see the switch
    assert.equal(tezosxNet(), NETS['etherlink-shadownet']);
    assert.equal(routeLabel('tezosx'), 'Etherlink Shadownet');
    for (const bad of ['mainnet', 'shadownet', 'nope', undefined]) {
      setTezosxKey(bad);
      assert.equal(tezosxNet(), NETS['etherlink-shadownet'], String(bad));   // ignored: not a Tezos X network
    }
  } finally { setTezosxKey('previewnet'); }
  assert.equal(tezosxNet(), NETS.previewnet);
  assert.equal(routeLabel('tezosx'), 'Tezos X Previewnet');
});
