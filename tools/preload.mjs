// Writes <link rel="modulepreload"> for every module a page needs, so that the browser fetches them side by side instead of one import level after another.
// Run after adding or renaming modules: node tools/preload.mjs
import fs from 'node:fs'; import path from 'node:path';
const root = path.resolve(new URL('..', import.meta.url).pathname), pages = [['cartoon/index.html', 'cartoon/src/main.js', ['cartoon/src/engine/sim.js', 'cartoon/src/input/keyboard.js', 'cartoon/src/input/remote.js', 'cartoon/src/view/real/athlete.js']], ['first-person/index.html', 'first-person/src/main.js', []]];
for (const [html, main, extra] of pages) {
  const seen = new Set(), walk = (f) => { if (seen.has(f)) return; seen.add(f); if (f.includes('/vendor/') || f.startsWith('vendor/')) return; const s = fs.readFileSync(path.join(root, f), 'utf8'); for (const m of s.matchAll(/^\s*(?:import|export)\s[^'"]*?from\s*['"]([^'"]+)['"]/gm)) walk(m[1] === 'three' ? 'vendor/three/three.module.min.js' : path.normalize(path.join(path.dirname(f), m[1]))); };
  walk(main); extra.forEach(walk); const dir = path.dirname(html), tags = [...seen].map((f) => `<link rel="modulepreload" href="${path.relative(dir, f)}">`).join('\n'), p = path.join(root, html); let s = fs.readFileSync(p, 'utf8').replace(/<!-- preload -->[\s\S]*?<!-- \/preload -->\n?/, ''); s = s.replace('</head>', `<!-- preload -->\n${tags}\n<!-- /preload -->\n</head>`); fs.writeFileSync(p, s); console.log(html, seen.size, 'modules');
}
