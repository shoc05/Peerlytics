// Compare two screenshot folders pixel by pixel: node e2e/visual/compare.mjs before after
// Only files present in both are compared (the student and lecturer screens); admin shots
// exist only in "after". Uses Playwright's Chromium to decode the PNGs, so no extra package.
// Exit code 1 when any pair differs.
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { chromium } from '@playwright/test';

const ROOT = 'visual-shots';
const [a = 'before', b = 'after'] = process.argv.slice(2);
const dirA = path.join(ROOT, a);
const dirB = path.join(ROOT, b);
const names = readdirSync(dirA).filter((n) => n.endsWith('.png'));
const inB = new Set(readdirSync(dirB));

const browser = await chromium.launch();
const page = await browser.newPage();
let failed = 0;
for (const name of names) {
  if (!inB.has(name)) {
    console.log(`MISSING  ${name} (not in ${b})`);
    failed += 1;
    continue;
  }
  const result = await page.evaluate(
    async ([x, y]) => {
      const load = (src) =>
        new Promise((resolve, reject) => {
          const img = new Image();
          img.onload = () => resolve(img);
          img.onerror = reject;
          img.src = src;
        });
      const [ia, ib] = await Promise.all([load(x), load(y)]);
      if (ia.width !== ib.width || ia.height !== ib.height) return { size: `${ia.width}x${ia.height} vs ${ib.width}x${ib.height}` };
      const read = (img) => {
        const c = new OffscreenCanvas(img.width, img.height);
        const ctx = c.getContext('2d');
        ctx.drawImage(img, 0, 0);
        return ctx.getImageData(0, 0, img.width, img.height).data;
      };
      const da = read(ia);
      const db = read(ib);
      let diff = 0;
      for (let i = 0; i < da.length; i += 4) {
        if (Math.abs(da[i] - db[i]) > 8 || Math.abs(da[i + 1] - db[i + 1]) > 8 || Math.abs(da[i + 2] - db[i + 2]) > 8) diff += 1;
      }
      return { diff, total: da.length / 4 };
    },
    [
      `data:image/png;base64,${readFileSync(path.join(dirA, name)).toString('base64')}`,
      `data:image/png;base64,${readFileSync(path.join(dirB, name)).toString('base64')}`,
    ]
  );
  if (result.size) {
    console.log(`SIZE     ${name}: ${result.size}`);
    failed += 1;
  } else if (result.diff > 0) {
    console.log(`DIFF     ${name}: ${result.diff} of ${result.total} pixels (${((result.diff / result.total) * 100).toFixed(3)}%)`);
    failed += 1;
  } else {
    console.log(`SAME     ${name}`);
  }
}
await browser.close();
console.log(`\n${names.length - failed} of ${names.length} screenshots identical.`);
process.exit(failed ? 1 : 0);
