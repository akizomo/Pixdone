#!/usr/bin/env node
/**
 * Compose App Store screenshots (iPhone 6.9": 1320x2868) from raw simulator
 * captures in store-assets/raw/ and write them to store-assets/ios/{ja,en}/.
 *
 * Raw captures come from the iPhone 17 Pro Max simulator (1320x2868), one set
 * per app language; en/ falls back to ja/ for any file it lacks:
 *   xcrun simctl io booted screenshot store-assets/raw/ja/smash.png
 *
 * Usage: node scripts/store-screenshots/render.mjs
 */

import { chromium } from 'playwright';
import { mkdir } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const APP_ROOT = path.resolve(__dirname, '..', '..');
const RAW_DIR = path.join(APP_ROOT, 'store-assets', 'raw');
const OUT_DIR = path.join(APP_ROOT, 'store-assets', 'ios');
const TEMPLATE = pathToFileURL(path.join(__dirname, 'template.html')).href;

// Mirrors the web promo set. `img` lists raw files; three make the fanned layout.
const SHOTS = [
  {
    name: '01-smash',
    img: ['smash.png'],
    ja: '「終わった」を、\n一番気持ちいい瞬間に。',
    en: 'Make smashing tasks\nthe best part of your day.',
  },
  {
    name: '02-effects',
    // Peak frames from the effect gallery demos, cropped to 1320x900.
    img: ['fx-bomb.png', 'fx-rainbow.png', 'fx-punch.png', 'fx-neonbigbang.png', 'fx-freeze.png', 'fx-tree.png'],
    labels: ['Bomb|EPIC', 'Rainbow Smash|EPIC', 'Fighter / Punch|RARE', 'Neon Big Bang|EPIC', 'Freeze|EPIC', 'Giant Tree Grow|EPIC'],
    ja: '30種類以上のピクセル演出。\n完了するたび、ちがう快感。',
    en: '30+ pixel effects.\nEach one feels different.',
  },
  {
    name: '03-themes',
    img: ['theme-synthwave.png', 'theme-arcade.png', 'theme-forest.png'],
    ja: 'テーマを変えれば、\n世界が変わる。',
    en: 'Different themes.\nDifferent worlds.',
  },
  {
    name: '04-focus',
    img: ['focus.png'],
    ja: 'レトロなピクセルの\nポモドーロタイマーで集中。',
    en: 'Stay focused with a\nretro pixel Pomodoro timer.',
  },
];

async function main() {
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1320, height: 2868 } });

  for (const lang of ['ja', 'en']) {
    await mkdir(path.join(OUT_DIR, lang), { recursive: true });
    for (const shot of SHOTS) {
      const rawPath = (f) => [lang, 'ja'].map((d) => path.join(RAW_DIR, d, f)).find((p) => existsSync(p));
      const missing = shot.img.filter((f) => !rawPath(f));
      if (missing.length) {
        console.warn(`[store] skip ${shot.name}: missing ${missing.join(', ')}`);
        continue;
      }
      const imgs = shot.img.map((f) => pathToFileURL(rawPath(f)).href);
      const q = new URLSearchParams({ lang, caption: shot[lang], img: imgs.join(',') });
      if (shot.labels) q.set('labels', shot.labels.join(','));
      await page.goto(`${TEMPLATE}?${q}`);
      await page.evaluate(() => document.fonts.ready);
      await page.waitForFunction(() => [...document.images].every((i) => i.complete));
      const out = path.join(OUT_DIR, lang, `${shot.name}.png`);
      await page.screenshot({ path: out });
      console.log(`[store] ${out}`);
    }
  }
  await browser.close();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
