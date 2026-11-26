// Builds engine.js, the browser script the Add On loads, from src/engine.ts (BreakChopper's
// audio engine, shared with the web app). Run after changing src/engine.ts: npm run engine
import { readFileSync, writeFileSync } from 'node:fs';
import ts from 'typescript';

const root = new URL('../', import.meta.url);
const source = readFileSync(new URL('src/engine.ts', root), 'utf8');
const exported = [...source.matchAll(/^export (?:async )?function (\w+)/gm)].map((m) => m[1]);
const { outputText } = ts.transpileModule(source, {
  compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext, removeComments: false },
});
const body = outputText.replace(/^export (async function|function|const|class) /gm, '$1 ').replace(/^export \{\};?\s*$/gm, '');
if (/^export /m.test(body)) throw new Error('engine.ts has an export this build does not handle');
writeFileSync(new URL('engine.js', root), `// Generated from src/engine.ts by tools/build-engine.mjs. Do not edit.
(() => {
${body.trim()}

globalThis.BreakChopperEngine = { ${exported.join(', ')} };
})();
`);
console.log(`engine.js: ${exported.length} functions (${exported.join(', ')})`);
