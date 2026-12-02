/* Every `import { x } from './y.js'` in js/ must name something y.js actually exports, and every
   module must parse. The site has no bundler to catch a typo here, so a broken import would only
   show up as a blank page in a browser. */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const JS = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../js');
const files = fs.readdirSync(JS).filter(f => f.endsWith('.js'));
const read = f => fs.readFileSync(path.join(JS, f), 'utf8');

const exportsOf = src => {
  const names = new Set();
  for (const m of src.matchAll(/export\s+(?:async\s+)?(?:function|const|let|class)\s+([A-Za-z_$][\w$]*)/g)) names.add(m[1]);
  for (const m of src.matchAll(/export\s*\{([^}]*)\}/g)) m[1].split(',').map(x => x.trim()).filter(Boolean).forEach(x => names.add(x.split(/\s+as\s+/).pop()));
  return names;
};

test('every named import resolves to a real export', () => {
  const exp = Object.fromEntries(files.map(f => [f, exportsOf(read(f))]));
  const problems = [];
  for (const f of files) {
    for (const m of read(f).matchAll(/import\s*\{([^}]*)\}\s*from\s*['"]\.\/([^'"]+)['"]/g)) {
      if (!exp[m[2]]) { problems.push(`${f}: imports from missing file ${m[2]}`); continue; }
      for (const n of m[1].split(',').map(x => x.trim()).filter(Boolean).map(x => x.split(/\s+as\s+/)[0])) {
        if (!exp[m[2]].has(n)) problems.push(`${f}: imports ${n} from ${m[2]}, which does not export it`);
      }
    }
  }
  assert.deepEqual(problems, []);
});

test('every module parses (theme-init.js is a classic script, not a module)', () => {
  for (const f of files) {
    if (f === 'theme-init.js') continue;
    try { execFileSync(process.execPath, ['--check', '--input-type=module'], { input: read(f), stdio: ['pipe', 'pipe', 'pipe'] }); }
    catch (e) { assert.fail(`${f} does not parse: ${String(e.stderr).split('\n').slice(0, 3).join(' ')}`); }
  }
});
