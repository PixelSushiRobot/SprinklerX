/* storage-agnostic persistence — everything saved locally goes through here, so
   swapping localStorage for wallet-sync (or IndexedDB) later only touches this
   file. Fails quiet: private-mode / disabled storage just means nothing persists,
   and the app keeps working with no saved state. */

const KEY = {
  draft: 'sprinklerx-draft',
  lists: 'sprinklerx-lists',          // named saved lists
  wallet: 'sprinklerx-wallet',        // the last wallet choice: { kind: 'tezos' | 'evm', evm: rdns or id }
  pending: 'sprinklerx-pending',      // a send that may be in flight (js/pending.js)
  // history: 'sprinklerx-history',   // your sprinkles — later slice
};

function read(k) { try { const s = localStorage.getItem(k); return s ? JSON.parse(s) : null; } catch (e) { return null; } }
function write(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch (e) { return false; } }
function wipe(k) { try { localStorage.removeItem(k); } catch (e) { } }

/* only a choice is remembered, never an address: anything else read back is ignored */
function readWallet() {
  const v = read(KEY.wallet);
  if (!v || (v.kind !== 'tezos' && v.kind !== 'evm')) return null;
  const evm = typeof v.evm === 'string' && /^[\w.-]{1,100}$/.test(v.evm) ? v.evm : null;
  return { kind: v.kind, evm };
}

export const store = {
  draft: {
    get: () => read(KEY.draft),
    set: v => write(KEY.draft, v),
    clear: () => wipe(KEY.draft),
  },
  lists: {
    all: () => read(KEY.lists) || [],
    save: arr => write(KEY.lists, arr),
  },
  wallet: {
    get: readWallet,
    set: ({ kind, evm = null }) => write(KEY.wallet, { kind, evm }),
  },
  pending: {
    get: () => read(KEY.pending),
    set: v => write(KEY.pending, v),
    clear: () => wipe(KEY.pending),
  },
};
