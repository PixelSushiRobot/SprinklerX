import './theme.js';
import { renderAll } from './grid.js';
import { addMany, loadFromOp } from './search.js';
import { restoreDraft, initDraftAutosave } from './draft.js';
import './presets.js';
import './overlay.js';
import './lists.js';

renderAll();
initDraftAutosave();

/* ?op=<hash> reloads recipients from a past sprinkle (addresses on chain, equal split,
   pot left blank). ?to=… still prefills through addMany (names and campaigns live-resolve).
   ?op= and ?to= win over the saved draft; otherwise restoreDraft(). */
const q = new URLSearchParams(location.search);
const op = q.get('op');
const to = q.get('to');
if (op) loadFromOp(op);
else if (to) addMany(to);
else restoreDraft();
