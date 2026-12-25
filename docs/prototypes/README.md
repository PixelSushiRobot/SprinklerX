# UI prototypes

Design mocks that are **not** wired into the live app until reviewed.

## Tezos X dev network picker (`t` row in confirm dialog)

**Canonical reference:** [`SprinklerX-Network-Prototype.html`](SprinklerX-Network-Prototype.html)

- **Ship target:** the **PROPOSED DROPDOWN** column (inverted trigger = current network; list with checkmarks; ~207px width; container query stacks on narrow widths).
- **Keep as-is:** L1 **NETWORK** row stays the two-button segmented control.

**In the app:** the hidden **Network** row (`#netRow`) in the confirm dialog. Tezos X uses the dropdown (`#txSwitcher`, `css/style.css` `.xnet-*`, `js/overlay.js` `buildTxTog`); L1 uses the two-button toggle. **Paying on** (`#payingVal`) is unchanged.

Open the mock locally:

```bash
open docs/prototypes/SprinklerX-Network-Prototype.html
```