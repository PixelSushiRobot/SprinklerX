/* The token a creator is saved and shared as: campaign slug > .tez name > wallet. Kept free of the
   DOM (grid.js, where it used to live, touches the page when it loads) so it can be unit-tested;
   grid.js re-exports it, so draft.js, lists.js and the share link keep importing it from there.
   Re-parsing a saved token goes back through makeCreator(), so a 0x is re-checked on every load. */
export function shareToken(c) {
  if (c._slug) return c._slug;
  if (c._input && /\.tez$/i.test(c._input)) return c._input;
  return c.addr;   // a 0x creator ends up here too: its addr is the EIP-55 form, re-checked when re-parsed
}
/* Saved lists and drafts keep the campaign's Tezos L1 wallet. The grid may be showing the
   Etherlink 0x while a 0x recipient is in the garden; that face is chosen again on load. */
export const savedAddress = c => (c && c._slug && c._l1Addr) ? c._l1Addr : (c && c.addr);
