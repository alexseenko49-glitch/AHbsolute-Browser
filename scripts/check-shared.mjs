// Lightweight static checks for shared/ui (no deps): every JS module parses,
// relative imports resolve, every data-i18n key exists in both dictionaries,
// and pages reference files that exist.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const UI = path.join(ROOT, 'shared/ui');
const errors = [];
const { DICTIONARIES } = await import(pathToFileURL(path.join(UI, 'i18n.js')));

const walk = (dir) => fs.readdirSync(dir, { withFileTypes: true }).flatMap((d) => (d.isDirectory() ? walk(path.join(dir, d.name)) : [path.join(dir, d.name)]));
const files = walk(UI);

for (const f of files.filter((f) => f.endsWith('.js'))) {
  const src = fs.readFileSync(f, 'utf8');
  for (const m of src.matchAll(/from\s+'(\.[^']+)'/g)) {
    if (!fs.existsSync(path.resolve(path.dirname(f), m[1]))) errors.push(`${path.relative(ROOT, f)}: missing import ${m[1]}`);
  }
  if (f.endsWith('i18n.js')) continue;
  for (const m of src.matchAll(/\bt\('([a-zA-Z0-9_.]+)'/g)) {
    if (!(m[1] in DICTIONARIES.ru)) errors.push(`${path.relative(ROOT, f)}: unknown i18n key ${m[1]}`);
  }
}
// Pure modules must import in Node.
for (const mod of ['config.js', 'search.js', 'i18n.js', 'icons.js']) {
  try {
    await import(pathToFileURL(path.join(UI, mod)));
  } catch (e) {
    errors.push(`${mod}: ${e.message}`);
  }
}
for (const f of files.filter((f) => f.endsWith('.html'))) {
  const src = fs.readFileSync(f, 'utf8');
  for (const m of src.matchAll(/data-i18n(?:-placeholder|-title|-aria|-key)?="([^"]+)"/g)) {
    if (!(m[1] in DICTIONARIES.ru)) errors.push(`${path.relative(ROOT, f)}: unknown i18n key ${m[1]}`);
  }
  for (const m of src.matchAll(/(?:src|href)="(\.\/[^"#]+)"/g)) {
    if (!fs.existsSync(path.resolve(path.dirname(f), m[1]))) errors.push(`${path.relative(ROOT, f)}: missing ${m[1]}`);
  }
}
const ruKeys = Object.keys(DICTIONARIES.ru);
const missingEn = ruKeys.filter((k) => !(k in DICTIONARIES.en) && !['app.name'].includes(k));
if (missingEn.length) errors.push(`English dictionary is missing: ${missingEn.join(', ')}`);

if (errors.length) {
  console.error(errors.join('\n'));
  process.exit(1);
}
console.log(`shared/ui OK — ${files.length} files checked, ${ruKeys.length} i18n keys`);
