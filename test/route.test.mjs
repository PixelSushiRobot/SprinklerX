import test from 'node:test';
import assert from 'node:assert/strict';
import { chooseRoute, routeLabel, syncCampaignFaces, etherlinkXtzAddress, gardenPaysOnTezosX } from '../js/route.js';
import { buildPlan } from '../js/plan.js';

const KT_SPRINKLER = 'KT1PBUVW5Q1gSYHrGSoniYaAGy1BLoULZcyK';
const on = { enabled: true, contract: KT_SPRINKLER, label: 'Tezos X Previewnet' };
const camp = () => ({ kind: 'tz', addr: 'tz1VSUr8wwNhLAzempoch5d6hLRiTh8Cjcjb', name: 'My Campaign', _slug: 'my-campaign' });
const tz = (name = 'a') => ({ kind: 'tz', addr: 'tz1burnburnburnburnburnburnburjAYjjX', name });
const evm = () => ({ kind: 'evm', addr: '0xd8dA6BF26964aF9D7eEd9e03E53415D37aA96045', name: '0xd8dA…6045' });
const kt1 = () => ({ kind: 'tz', addr: 'KT18oDJJKXMKhfE1bSuAPGp92pYcwVDiqsPw', name: 'a DAO' });

test('all tz goes to the existing L1 route, whatever the Tezos X config says', () => {
  for (const cfg of [on, { enabled: false }, undefined, null]) {
    assert.deepEqual(chooseRoute([tz(), tz()], cfg), { route: 'l1' });
  }
});

test('a creator with no kind is treated as tz (older saved gardens)', () => {
  assert.deepEqual(chooseRoute([{ addr: 'tz1abc', name: 'x' }], on), { route: 'l1' });
});

test('any 0x sends the garden through SprinklerTz', () => {
  assert.deepEqual(chooseRoute([evm()], on), { route: 'tezosx', contract: KT_SPRINKLER });
  assert.deepEqual(chooseRoute([tz(), evm(), tz()], on), { route: 'tezosx', contract: KT_SPRINKLER });
});

test('0x with Tezos X unavailable is blocked, with a reason', () => {
  for (const cfg of [{ enabled: false, contract: KT_SPRINKLER }, undefined, null]) {
    const r = chooseRoute([evm()], cfg);
    assert.equal(r.route, null);
    assert.match(r.blocked, /not available/);
  }
});

test('0x with no contract deployed is blocked, with a reason', () => {
  const r = chooseRoute([evm()], { enabled: true, contract: null });
  assert.equal(r.route, null);
  assert.match(r.blocked, /not deployed/);
});

test('a KT1 contract cannot ride along with 0x recipients, and the reason names it', () => {
  const r = chooseRoute([tz(), evm(), kt1()], on);
  assert.equal(r.route, null);
  assert.match(r.blocked, /a DAO/);
  assert.match(r.blocked, /KT1/);
});

test('a KT1 in an all-tz garden is not this module\'s concern (the L1 route handles it)', () => {
  assert.deepEqual(chooseRoute([tz(), kt1()], on), { route: 'l1' });
});

test('routeLabel never names a wallet brand', () => {
  assert.equal(routeLabel('tezosx'), 'Tezos X Mainnet');
  assert.equal(routeLabel('l1'), 'Tezos');
  assert.equal(routeLabel(null), '');
  for (const r of ['tezosx', 'l1']) assert.doesNotMatch(routeLabel(r), /metamask|temple|kukai|umami/i);
});

test('an EVM wallet always pays through Tezos X, even for an all-tz garden', () => {
  assert.deepEqual(chooseRoute([tz(), tz()], on, 'evm'), { route: 'tezosx', contract: KT_SPRINKLER });
  assert.deepEqual(chooseRoute([evm()], on, 'evm'), { route: 'tezosx', contract: KT_SPRINKLER });
  assert.deepEqual(chooseRoute([tz(), tz()], on, 'tezos'), { route: 'l1' });
  assert.deepEqual(chooseRoute([tz(), tz()], on), { route: 'l1' });   // unknown payer: as before
});

test('SX-05: a TTCrowd campaign with only a Tezos L1 wallet cannot be paid through Tezos X', () => {
  const mixed = chooseRoute([camp(), evm()], on);
  assert.equal(mixed.route, null);
  assert.match(mixed.blocked, /My Campaign/);
  assert.match(mixed.blocked, /Tezos L1/);
  assert.match(mixed.blocked, /0x address/);
  const fromEvm = chooseRoute([camp(), tz()], on, 'evm');
  assert.equal(fromEvm.route, null);
  assert.match(fromEvm.blocked, /EVM wallet/);
  assert.match(fromEvm.blocked, /Tezos L1/);
  assert.deepEqual(chooseRoute([camp()], on, 'tezos'), { route: 'l1' });
  assert.deepEqual(chooseRoute([camp(), tz()], on, 'tezos'), { route: 'l1' });
});

const XTZ_0X = '0x2fabcc0c96a0a12dd64e1a16d2dbafbed8866c46';
const xCamp = () => ({ ...camp(), _l1Addr: camp().addr, _xAddr: XTZ_0X });

test('a campaign stays on its Tezos L1 wallet until the garden pays on Tezos X', () => {
  const garden = [xCamp(), tz()];
  syncCampaignFaces(garden, 'tezos');
  assert.equal(garden[0].kind, 'tz');
  assert.equal(garden[0].addr, garden[0]._l1Addr);
  assert.equal(gardenPaysOnTezosX(garden, 'tezos'), false);
  assert.deepEqual(chooseRoute(garden, on, 'tezos'), { route: 'l1' });
});

test('adding a 0x switches a campaign with an Etherlink wallet to that 0x, and the plan pays it', () => {
  const garden = [xCamp(), evm()];
  syncCampaignFaces(garden, 'tezos');
  assert.equal(garden[0].kind, 'evm');
  assert.equal(garden[0].addr.toLowerCase(), XTZ_0X);
  assert.deepEqual(chooseRoute(garden, on, 'tezos'), { route: 'tezosx', contract: KT_SPRINKLER });
  const { plan } = buildPlan(garden.map(c => ({ ...c, _loading: false })), [50, 50], '1');
  assert.equal(plan.recipients[0].kind, 'evm');
  assert.equal(plan.recipients[0].addr.toLowerCase(), XTZ_0X);
  garden.pop();
  syncCampaignFaces(garden, 'tezos');
  assert.equal(garden[0].kind, 'tz');
  assert.equal(garden[0].addr, garden[0]._l1Addr);
});

test('an EVM wallet switches a campaign with an Etherlink wallet, and still cannot pay an L1-only campaign', () => {
  const payable = [xCamp()];
  syncCampaignFaces(payable, 'evm');
  assert.equal(payable[0].kind, 'evm');
  assert.deepEqual(chooseRoute(payable, on, 'evm'), { route: 'tezosx', contract: KT_SPRINKLER });
  const l1Only = [camp()];
  syncCampaignFaces(l1Only, 'evm');
  assert.equal(chooseRoute(l1Only, on, 'evm').route, null);
});

test('a campaign still looking up its Etherlink wallet is not paid on Tezos X yet', () => {
  const garden = [{ ...xCamp(), _xAddr: null, _xPending: true }, evm()];
  const r = chooseRoute(garden, on, 'tezos');
  assert.equal(r.route, null);
  assert.match(r.blocked, /Checking which wallet My Campaign accepts/);
});

test('etherlinkXtzAddress reads the native Etherlink XTZ target and ignores USDC', () => {
  assert.equal(etherlinkXtzAddress({
    donation_targets: [
      { chain: 'tezos_l1', asset: 'XTZ', standard: 'native', recipient: camp().addr },
      { chain: 'etherlink_l2', asset: 'USDC', standard: 'erc20', recipient: XTZ_0X },
      { chain: 'etherlink_l2', asset: 'XTZ', standard: 'native', recipient: XTZ_0X },
    ],
  }).toLowerCase(), XTZ_0X);
  assert.equal(etherlinkXtzAddress({ donation_targets: [{ chain: 'tezos_l1', asset: 'XTZ', recipient: camp().addr }] }), null);
  assert.equal(etherlinkXtzAddress([]), null);
});

test('an EVM wallet with Tezos X off, or a KT1 in the garden, is blocked with its own wording', () => {
  const off = chooseRoute([tz()], { enabled: false }, 'evm');
  assert.equal(off.route, null); assert.match(off.blocked, /Paying from an EVM wallet needs Tezos X/);
  const k = chooseRoute([tz(), kt1()], on, 'evm');
  assert.equal(k.route, null); assert.match(k.blocked, /a DAO/); assert.match(k.blocked, /from a Tezos wallet/);
});
