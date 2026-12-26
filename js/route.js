/* Which way a garden gets paid. Depends on who is paid and on who pays.

     Tezos wallet, all tz  ->  'l1'     the existing batched transfers on Tezos L1 (or Shadownet). Unchanged.
     Tezos wallet, any 0x  ->  'tezosx' one call to SprinklerTz on Tezos X Previewnet
     EVM wallet, anything  ->  'tezosx' an EVM wallet cannot pay on Tezos L1, so it always goes
                                        through the Tezos X gateway, even for an all-tz garden

   A TTCrowd campaign starts on its Tezos L1 wallet. When the garden is paid on Tezos X
   (a 0x recipient, or an EVM wallet), a campaign that published an Etherlink XTZ wallet
   switches to that 0x. Campaigns with no Etherlink wallet stay on L1 and are refused
   on the Tezos X route (SX-05).

   chooseRoute is pure: it takes the garden, the config and the kind of wallet paying
   ('tezos' when unknown), and returns a decision and, when it cannot proceed, a
   plain-language reason. It does not look at balances or wallets; those checks come
   after a route is chosen. syncCampaignFaces updates each campaign's address and kind
   first, so the grid's Tezos/EVM label and the payment use the same wallet. */

/* creators: the garden. tezosx: { enabled, contract } from config. payer: 'tezos' | 'evm'. */
import { tezosxNet } from './config.js';
import { checkEvmAddress } from './evm-address.js';

const EVM_ADDR = /^0x[0-9a-fA-F]{40}$/;

/* The Etherlink XTZ wallet TTCrowd will count, or null. Native XTZ only: USDC and the
   L1 wallets are ignored. A lowercase 0x from the API is stored in EIP-55 form. */
export function etherlinkXtzAddress(summary) {
  if (!summary || typeof summary !== 'object') return null;
  const targets = Array.isArray(summary.donation_targets) ? summary.donation_targets : [];
  const hit = targets.find(t => t && t.chain === 'etherlink_l2' && t.asset === 'XTZ' && (!t.standard || t.standard === 'native') && EVM_ADDR.test(String(t.recipient || '')));
  const raw = hit ? hit.recipient : ((summary.recipient_wallets || []).find(w => w && w.chain === 'etherlink_l2' && EVM_ADDR.test(String(w.address || ''))) || {}).address;
  if (!raw) return null;
  const checked = checkEvmAddress(String(raw));
  return checked.ok ? checked.address : null;
}

/* Tezos X when an EVM wallet is paying, or when the garden has a 0x that is not itself a
   switched campaign. A campaign's own switch to 0x must not keep the garden on Tezos X
   after the other 0x is removed. */
export function gardenPaysOnTezosX(creators, payer = 'tezos') {
  return payer === 'evm' || creators.some(c => c.kind === 'evm' && !c._slug);
}

/* Show and pay each campaign on the wallet this garden will use. */
export function syncCampaignFaces(creators, payer = 'tezos') {
  const onX = gardenPaysOnTezosX(creators, payer);
  for (const c of creators) {
    if (!c._slug || !c._l1Addr) continue;
    if (onX && c._xAddr) {
      c.kind = 'evm';
      c.addr = c._xAddr;
      c.checksummed = true;   // the address came from TTCrowd, not from a paste
    } else {
      c.kind = 'tz';
      c.addr = c._l1Addr;
    }
  }
}

export function chooseRoute(creators, tezosx, payer = 'tezos') {
  const fromEvm = payer === 'evm';
  const hasEvm = creators.some(c => c.kind === 'evm');
  if (!hasEvm && !fromEvm) return { route: 'l1' };

  const why = fromEvm ? 'Paying from an EVM wallet' : 'Paying an EVM creator';
  if (!tezosx || !tezosx.enabled) {
    return { route: null, blocked: `${why} needs Tezos X, which is not available here.` };
  }
  if (!tezosx.contract) {
    return { route: null, blocked: 'The Tezos X splitter is not deployed on this network yet.' };
  }
  const kt = creators.find(c => c.addr && c.addr.startsWith('KT1'));
  if (kt) {
    // a KT1 on mainnet does not exist on Previewnet; paying it would fail or reach an unrelated contract
    return {
      route: null,
      blocked: fromEvm
        ? `${kt.name} is a Tezos L1 contract (KT1). Remove it, or pay this garden from a Tezos wallet.`
        : `${kt.name} is a Tezos L1 contract (KT1) and cannot be paid in this garden. Remove it, or pay it in an all-Tezos garden.`,
    };
  }
  const waiting = creators.find(c => c._slug && c._xPending);
  if (waiting) {
    const name = waiting.name || waiting._slug;
    return { route: null, blocked: `Checking which wallet ${name} accepts.` };
  }
  const camp = creators.find(c => c._slug && c.kind !== 'evm');
  if (camp) {
    const name = camp.name || camp._slug;
    const nEvm = creators.filter(c => c.kind === 'evm' && !c._slug).length;
    const drop = nEvm === 1 ? 'Remove the 0x address' : 'Remove the 0x addresses';
    return {
      route: null,
      blocked: fromEvm
        ? `${name} only takes XTZ on Tezos L1. An EVM wallet cannot pay it. Remove the campaign, or connect a Tezos wallet and keep the garden all-Tezos.`
        : `${name} only takes XTZ on Tezos L1. ${drop} to sprinkle this garden.`,
    };
  }
  return { route: 'tezosx', contract: tezosx.contract };
}

export const routeLabel = route => route === 'tezosx' ? tezosxNet().label : route === 'l1' ? 'Tezos' : '';
