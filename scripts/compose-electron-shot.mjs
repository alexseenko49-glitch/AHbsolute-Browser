// Composites the chrome + active-tab captures written by `electron . --ahb-smoke=<dir>`
// into one window screenshot (the two are separate WebContentsViews).
//   node scripts/compose-electron-shot.mjs <dir> <name> <out.png>
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const [dir, name, out] = process.argv.slice(2);
const meta = JSON.parse(fs.readFileSync(path.join(dir, `${name}.json`), 'utf8'));
const b64 = (f) => `data:image/png;base64,${fs.readFileSync(path.join(dir, f)).toString('base64')}`;
const { width, height } = meta.size;
const i = meta.insets;
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: 2 });
await page.setContent(`<body style="margin:0;background:#070816">
  <img src="${b64(`${name}-chrome.png`)}" style="position:absolute;inset:0;width:${width}px;height:${height}px">
  <img src="${b64(`${name}-tab.png`)}" style="position:absolute;left:${i.left}px;top:${i.top}px;width:${width - i.left - i.right}px;height:${height - i.top - i.bottom}px;border-radius:${i.radius || 0}px">
</body>`);
await page.waitForTimeout(200);
await page.screenshot({ path: out });
await browser.close();
console.log(`wrote ${out}`);
