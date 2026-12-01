/* Which way a garden gets paid.

     all tz  ->  'l1'    the existing batched transfers on Tezos L1 (or Shadownet). Unchanged.
     any 0x  ->  'tezosx' one call to SprinklerTz on Tezos X Previewnet

   Pure: takes the garden and the config, returns a decision and, when it cannot proceed, a
   plain-language reason. It does not look at balances or wallets; those checks come after a
   route is chosen. */

/* creators: the garden. tezosx: { enabled, contract } from config. */
export function chooseRoute(creators, tezosx) {
  const hasEvm = creators.some(c => c.kind === 'evm');
  if (!hasEvm) return { route: 'l1' };

  if (!tezosx || !tezosx.enabled) {
    return { route: null, blocked: 'Sending to a 0x address needs Tezos X, which is not available here yet.' };
  }
  if (!tezosx.contract) {
    return { route: null, blocked: 'The Tezos X splitter contract is not deployed on this network yet.' };
  }
  const kt = creators.find(c => c.addr && c.addr.startsWith('KT1'));
  if (kt) {
    // a KT1 on mainnet does not exist on Previewnet; paying it would fail or reach an unrelated contract
    return { route: null, blocked: `${kt.name} is a contract (KT1) address from Tezos L1. It does not exist on Tezos X, so a garden with 0x recipients cannot include it. Remove it, or pay it in a separate all-Tezos garden.` };
  }
  return { route: 'tezosx', contract: tezosx.contract };
}

export const routeLabel = route => route === 'tezosx' ? 'Tezos X (test network)' : route === 'l1' ? 'Tezos' : '';
