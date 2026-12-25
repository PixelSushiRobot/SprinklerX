/* Which way a garden gets paid. Depends on who is paid and on who pays.

     Tezos wallet, all tz  ->  'l1'     the existing batched transfers on Tezos L1 (or Shadownet). Unchanged.
     Tezos wallet, any 0x  ->  'tezosx' one call to SprinklerTz on Tezos X Previewnet
     EVM wallet, anything  ->  'tezosx' an EVM wallet cannot pay on Tezos L1, so it always goes
                                        through the Tezos X gateway, even for an all-tz garden

   Refused in this one place (SX-05): KT1 with 0x or EVM payer; TTCrowd campaign (_slug) when the
   garden would go through Tezos X (campaigns pay on Tezos L1 only).

   Pure: takes the garden, the config and the kind of wallet paying ('tezos' when unknown), and
   returns a decision and, when it cannot proceed, a plain-language reason. It does not look at
   balances or wallets; those checks come after a route is chosen. */

/* creators: the garden. tezosx: { enabled, contract } from config. payer: 'tezos' | 'evm'. */
import { tezosxNet } from './config.js';
export function chooseRoute(creators, tezosx, payer = 'tezos') {
  const fromEvm = payer === 'evm';
  const hasEvm = creators.some(c => c.kind === 'evm');
  if (!hasEvm && !fromEvm) return { route: 'l1' };

  const why = fromEvm ? 'Paying from an EVM wallet' : 'Paying an EVM creator';
  if (!tezosx || !tezosx.enabled) {
    return { route: null, blocked: `${why} needs Tezos X, which is not available here yet.` };
  }
  if (!tezosx.contract) {
    return { route: null, blocked: 'The Tezos X splitter contract is not deployed on this network yet.' };
  }
  const kt = creators.find(c => c.addr && c.addr.startsWith('KT1'));
  if (kt) {
    // a KT1 on mainnet does not exist on Previewnet; paying it would fail or reach an unrelated contract
    return {
      route: null,
      blocked: fromEvm
        ? `${kt.name} is a contract (KT1) address from Tezos L1. An EVM wallet pays through Tezos X, where it does not exist. Remove it, or pay this garden from a Tezos wallet.`
        : `${kt.name} is a contract (KT1) address from Tezos L1. It does not exist on Tezos X, so a garden with EVM creators cannot include it. Remove it, or pay it in a separate all-Tezos garden.`,
    };
  }
  const camp = creators.find(c => c._slug);
  if (camp) {
    const where = (tezosx && tezosx.label) || 'Tezos X';
    const name = camp.name || camp._slug;
    return {
      route: null,
      blocked: fromEvm
        ? `${name} is a TTCrowd campaign, which is paid on Tezos L1. An EVM wallet sends through ${where}, so the campaign would not receive an L1 donation. Remove the campaign, or pay from a Tezos wallet in an all-Tezos garden on Tezos L1.`
        : `${name} is a TTCrowd campaign, which is paid on Tezos L1. This garden is paid through ${where}, so the campaign would not receive an L1 donation. Remove the campaign, or pay it alone from a Tezos wallet on Tezos L1.`,
    };
  }
  return { route: 'tezosx', contract: tezosx.contract };
}

export const routeLabel = route => route === 'tezosx' ? tezosxNet().label : route === 'l1' ? 'Tezos' : '';
