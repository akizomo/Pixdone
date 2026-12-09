#!/usr/bin/env node
/**
 * Render App Store creative assets (iOS 27+ product page header / search result)
 * into store-assets/ios/creative/{ja,en}/.
 *
 *   header.png : 21:9, 3840x1646 (PNG only, no alpha)
 *   search.png : 3:2,  3840x2560
 *
 * Spec: https://developer.apple.com/app-store/asset-best-practices/
 * Phone screen uses store-assets/raw/{lang}/smash.png (same as the screenshots).
 *
 * Usage: node scripts/store-creative/render.mjs [--guide]   (--guide draws the safe area)
 */

import { chromium } from 'playwright';
import { mkdir } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const APP_ROOT = path.resolve(__dirname, '..', '..');
const RAW_DIR = path.join(APP_ROOT, 'store-assets', 'raw');
const OUT_DIR = path.join(APP_ROOT, 'store-assets', 'ios', 'creative');
const TEMPLATE = pathToFileURL(path.join(__dirname, 'template.html')).href;
const guide = process.argv.includes('--guide');

const KINDS = {
  header: { width: 3840, height: 1646 },
  search: { width: 3840, height: 2560 },
};

async function main() {
  const browser = await chromium.launch();
  for (const lang of ['ja', 'en']) {
    await mkdir(path.join(OUT_DIR, lang), { recursive: true });
    const shot = [lang, 'ja'].map((d) => path.join(RAW_DIR, d, 'smash.png')).find((f) => existsSync(f));
    for (const [kind, size] of Object.entries(KINDS)) {
      const page = await browser.newPage({ viewport: size });
      const q = new URLSearchParams({
        kind,
        lang,
        shot: pathToFileURL(shot).href,
        sprites: pathToFileURL(path.join(APP_ROOT, 'public')).href,
        pink: pathToFileURL(path.join(RAW_DIR, 'creative', 'agent-pink.png')).href,
      });
      if (guide) q.set('guide', '1');
      await page.goto(`${TEMPLATE}?${q}`);
      await page.evaluate(() => document.fonts.ready);
      await page.waitForFunction(() => [...document.images].every((i) => i.complete));
      const out = path.join(OUT_DIR, lang, `${kind}${guide ? '-guide' : ''}.png`);
      await page.screenshot({ path: out, omitBackground: false });
      await page.close();
      console.log(`[creative] ${out}`);
    }
  }
  await browser.close();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
