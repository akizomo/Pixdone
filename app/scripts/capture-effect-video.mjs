#!/usr/bin/env node
/**
 * Capture a transparent-background frame sequence of a single effect for promo
 * video use. Renders the effect on /__capture-effects and snapshots the whole
 * viewport at a fixed frame rate with `omitBackground: true`.
 *
 * Prereqs:
 *   1. `npm run dev` is running (default http://localhost:5173 or 5174)
 *   2. Chromium is installed: `npx playwright install chromium`
 *
 * Usage:
 *   node scripts/capture-effect-video.mjs [options]
 *     --effect <key>       Effect registry key (default: bomb)
 *     --fps <n>            Frames per second (default: 30)
 *     --duration <ms>      Capture window in ms (default: 3000)
 *     --size <px>          Square viewport size in px (default: 1080)
 *     --url <url>          Dev server base URL (auto-detected if omitted)
 *     --out <dir>          Output dir (default: store-assets/raw/effect-video/<effect>)
 *
 * Output:
 *   <out>/frames/frame_0001.png ...  PNG sequence with alpha
 *   <out>/meta.json                  fps / duration / size / effect
 *
 * Encoding to video (run manually after install):
 *   # WebM (VP9 + alpha) — for web embedding
 *   ffmpeg -framerate 30 -i frame_%04d.png \
 *          -c:v libvpx-vp9 -pix_fmt yuva420p -b:v 2M -auto-alt-ref 0 \
 *          bomb.webm
 *
 *   # ProRes 4444 (alpha) — for Premiere / Final Cut / DaVinci
 *   ffmpeg -framerate 30 -i frame_%04d.png \
 *          -c:v prores_ks -profile:v 4444 -pix_fmt yuva444p10le \
 *          bomb.mov
 *
 *   # Animated PNG (universal, large)
 *   ffmpeg -framerate 30 -i frame_%04d.png -plays 0 bomb.apng
 */

import { chromium } from 'playwright';
import { mkdir, rm, writeFile } from 'node:fs/promises';
import { Buffer } from 'node:buffer';
import { existsSync } from 'node:fs';
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, '..');

function parseArgs() {
  const args = process.argv.slice(2);
  const out = {
    effect: 'bomb',
    fps: 30,
    duration: 3000,
    size: 1080,
    url: null,
    outDir: null,
    bgColor: '0x7b61ff', // brand primary
    force: false,
  };
  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (a === '--effect') out.effect = args[++i];
    else if (a === '--fps') out.fps = Number(args[++i]);
    else if (a === '--duration') out.duration = Number(args[++i]);
    else if (a === '--size') out.size = Number(args[++i]);
    else if (a === '--url') out.url = args[++i];
    else if (a === '--out') out.outDir = args[++i];
    else if (a === '--bg') out.bgColor = args[++i].replace(/^#/, '0x');
    else if (a === '--force') out.force = true;
  }
  return out;
}

async function detectDevUrl(candidate) {
  if (candidate) return candidate;
  for (const port of [5173, 5174, 5175, 5176]) {
    const res = await fetch(`http://localhost:${port}/`, { method: 'HEAD' }).catch(() => null);
    if (res && res.ok) return `http://localhost:${port}`;
  }
  return 'http://localhost:5174';
}

async function main() {
  const opts = parseArgs();
  const baseUrl = await detectDevUrl(opts.url);
  const outDir = opts.outDir ? path.resolve(opts.outDir)
    : path.join(REPO_ROOT, 'store-assets', 'raw', 'effect-video', opts.effect);
  const framesDir = path.join(outDir, 'frames');

  const frameCount = Math.ceil((opts.duration / 1000) * opts.fps);
  const frameIntervalMs = 1000 / opts.fps;

  console.log('[capture-video] Settings:');
  console.log(`  dev URL   : ${baseUrl}`);
  console.log(`  effect    : ${opts.effect}`);
  console.log(`  fps       : ${opts.fps}`);
  console.log(`  duration  : ${opts.duration}ms`);
  console.log(`  frames    : ${frameCount}`);
  console.log(`  size      : ${opts.size}x${opts.size}`);
  console.log(`  out       : ${outDir}`);

  if (existsSync(framesDir)) {
    await rm(framesDir, { recursive: true, force: true });
  }
  await mkdir(framesDir, { recursive: true });

  const browser = await chromium.launch({ headless: true });
  const context = await browser.newContext({
    viewport: { width: opts.size, height: opts.size },
    deviceScaleFactor: 1,
    colorScheme: 'dark',
  });
  const page = await context.newPage();

  // Slowdown factor: animations run SLOW× slower so we have real time to
  // screenshot each frame. At SLOW=6, bomb's 2700ms timeline plays over 16.2s
  // and our 33ms frame interval becomes 198ms — enough room for screenshots.
  const SLOW = 6;

  page.on('pageerror', (err) => console.warn('[page error]', err.message));
  page.on('console', (msg) => {
    if (msg.type() === 'error') console.warn('[console]', msg.text());
  });

  const captureUrl = `${baseUrl}/__capture-effects`;
  console.log(`[capture-video] Navigating to ${captureUrl}`);
  await page.goto(captureUrl, { waitUntil: 'domcontentloaded' });

  await page.waitForFunction(
    () => !!window.__lpCapture && !!window.taskAnimationEffects,
    null,
    { timeout: 15_000 },
  );

  // Verify effect exists (unless --force; some engine-only keys like fighterLv2
  // are not in EFFECTS_REGISTRY but the vanilla engine accepts them).
  const effects = await page.evaluate(() => window.__lpCapture.effects);
  const found = effects.find((e) => e.key === opts.effect);
  if (!found && !opts.force) {
    console.error(`[capture-video] Unknown effect "${opts.effect}". Available: ${effects.map((e) => e.key).join(', ')}`);
    console.error(`[capture-video] Pass --force to fire an engine-only key anyway.`);
    await browser.close();
    process.exit(1);
  }

  // Reset combo state (combo banners bleed into frames).
  await page.evaluate(() => {
    const fx = window.taskAnimationEffects?.comicEffects;
    if (fx) {
      fx.comboCount = 0;
      if (fx.comboTimeout) { clearTimeout(fx.comboTimeout); fx.comboTimeout = null; }
    }
    document.body.classList.remove('smash-combo-active');
    document.documentElement.classList.remove('smash-combo-active');
  });

  // Remove the capture-page footer text so it doesn't bleed into frames.
  await page.evaluate(() => {
    document.querySelectorAll('div').forEach((el) => {
      if (el.textContent?.startsWith('Effect capture')) el.remove();
    });
  });

  console.log(`[capture-video] Firing "${opts.effect}" with ${SLOW}× slowdown, capturing ${frameCount} frames...`);

  // Slow down all timers + running/future CSS animations so each frame has
  // real wall-clock headroom for the screenshot. Page.captureScreenshot at
  // 1080×1080 @1x takes ~50ms; at SLOW=6 our frame interval is ~198ms wall.
  await page.evaluate((slow) => {
    const origTimeout = window.setTimeout.bind(window);
    const origInterval = window.setInterval.bind(window);
    window.setTimeout = (cb, ms, ...args) => origTimeout(cb, (Number(ms) || 0) * slow, ...args);
    window.setInterval = (cb, ms, ...args) => origInterval(cb, (Number(ms) || 0) * slow, ...args);

    const slowAnimations = () => {
      for (const anim of document.getAnimations()) {
        if (anim.playbackRate !== 1 / slow) anim.playbackRate = 1 / slow;
      }
    };
    slowAnimations();
    const mo = new MutationObserver(slowAnimations);
    mo.observe(document.documentElement, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ['style', 'class'],
    });
  }, SLOW);

  // CDP lets us force a transparent compositor background.
  const client = await context.newCDPSession(page);
  await client.send('Emulation.setDefaultBackgroundColorOverride', {
    color: { r: 0, g: 0, b: 0, a: 0 },
  });

  // Fire without awaiting — resolves at engine cleanup (2700ms × SLOW).
  const firePromise = page.evaluate((key) => window.__lpCapture.fire(key), opts.effect).catch(() => {});

  const slowFrameIntervalMs = frameIntervalMs * SLOW;
  const wallStart = Date.now();

  for (let i = 0; i < frameCount; i++) {
    const targetAt = wallStart + i * slowFrameIntervalMs;
    const wait = targetAt - Date.now();
    if (wait > 0) await page.waitForTimeout(wait);

    const frameFile = path.join(framesDir, `frame_${String(i + 1).padStart(4, '0')}.png`);
    // CDP direct: faster than page.screenshot and doesn't enforce rAF wait.
    const { data } = await client.send('Page.captureScreenshot', {
      format: 'png',
      captureBeyondViewport: false,
    });
    await writeFile(frameFile, Buffer.from(data, 'base64'));

    if (i % 15 === 0 || i === frameCount - 1) {
      const virtualMs = Math.round(i * frameIntervalMs);
      const wallSec = ((Date.now() - wallStart) / 1000).toFixed(1);
      process.stdout.write(`\r  frame ${i + 1}/${frameCount} (anim t=${virtualMs}ms, wall=${wallSec}s)   `);
    }
  }
  process.stdout.write('\n');

  await firePromise;
  await browser.close();

  const meta = {
    effect: opts.effect,
    fps: opts.fps,
    durationMs: opts.duration,
    frames: frameCount,
    size: opts.size,
    slowdown: SLOW,
    capturedAt: new Date().toISOString(),
    captureMode: 'slowdown',
    wallClockSeconds: Number(((Date.now() - wallStart) / 1000).toFixed(1)),
  };
  await writeFile(path.join(outDir, 'meta.json'), JSON.stringify(meta, null, 2), 'utf8');

  console.log(`[capture-video] Done in ${meta.wallClockSeconds}s wall time.`);
  console.log(`[capture-video] PNG sequence: ${framesDir}`);

  // Auto-encode via ffmpeg-static if installed.
  let ffmpegPath = null;
  try {
    ffmpegPath = require('ffmpeg-static');
  } catch {
    /* not installed */
  }

  if (ffmpegPath) {
    const framePattern = path.join(framesDir, 'frame_%04d.png');
    const apngOut = path.join(outDir, `${opts.effect}.apng`);
    const movOut = path.join(outDir, `${opts.effect}.mov`);
    const brandMp4Out = path.join(outDir, `${opts.effect}-brand.mp4`);
    const brandColor = opts.bgColor;

    // APNG for web embedding (all modern browsers, alpha native).
    // Note: libvpx-vp9 WebM alpha is unreliable in this ffmpeg-static build
    // (silently drops alpha), so APNG is the web-friendly alpha output.
    await runFfmpeg(ffmpegPath, [
      '-y',
      '-framerate', String(opts.fps),
      '-i', framePattern,
      '-plays', '0',
      '-f', 'apng',
      apngOut,
    ], `APNG (alpha, all browsers)`);

    // ProRes 4444 MOV for video-editor import (Premiere/FCP/DaVinci/CapCut).
    await runFfmpeg(ffmpegPath, [
      '-y',
      '-framerate', String(opts.fps),
      '-i', framePattern,
      '-c:v', 'prores_ks',
      '-profile:v', '4444',
      '-pix_fmt', 'yuva444p10le',
      movOut,
    ], `ProRes 4444 MOV (alpha, editor-ready)`);

    // H.264 MP4 with brand-primary background baked in — for direct promo use
    // without needing an alpha-aware player.
    await runFfmpeg(ffmpegPath, [
      '-y',
      '-f', 'lavfi', '-i', `color=c=${brandColor}:s=${opts.size}x${opts.size}:r=${opts.fps}`,
      '-framerate', String(opts.fps), '-i', framePattern,
      '-filter_complex', '[0:v][1:v]overlay=shortest=1:format=auto',
      '-c:v', 'libx264',
      '-pix_fmt', 'yuv420p',
      '-crf', '18',
      '-preset', 'medium',
      '-movflags', '+faststart',
      '-frames:v', String(frameCount),
      brandMp4Out,
    ], `MP4 (bg ${brandColor})`);

    console.log(`[capture-video] Video outputs:`);
    console.log(`  ${apngOut}`);
    console.log(`  ${movOut}`);
    console.log(`  ${brandMp4Out}`);
  } else {
    console.log('');
    console.log('ffmpeg-static not installed. Encode manually:');
    console.log('  npm install --save-dev ffmpeg-static   # (or brew install ffmpeg)');
  }

  console.log('');
  console.log('Next: encode to video with ffmpeg');
  console.log('  brew install ffmpeg  # if missing');
  console.log('');
  console.log(`  cd "${framesDir}"`);
  console.log(`  ffmpeg -framerate ${opts.fps} -i frame_%04d.png \\`);
  console.log('         -c:v libvpx-vp9 -pix_fmt yuva420p -b:v 2M -auto-alt-ref 0 \\');
  console.log(`         ../${opts.effect}.webm`);
  console.log('');
  console.log(`  ffmpeg -framerate ${opts.fps} -i frame_%04d.png \\`);
  console.log('         -c:v prores_ks -profile:v 4444 -pix_fmt yuva444p10le \\');
  console.log(`         ../${opts.effect}.mov`);
}

function runFfmpeg(ffmpegPath, args, label) {
  return new Promise((resolve, reject) => {
    process.stdout.write(`[ffmpeg] encoding ${label}... `);
    const proc = spawn(ffmpegPath, args, { stdio: ['ignore', 'pipe', 'pipe'] });
    let stderr = '';
    proc.stderr.on('data', (d) => { stderr += d.toString(); });
    proc.on('close', (code) => {
      if (code === 0) {
        console.log('OK');
        resolve();
      } else {
        console.log('FAIL');
        console.error(stderr.split('\n').slice(-20).join('\n'));
        reject(new Error(`ffmpeg exit ${code}`));
      }
    });
    proc.on('error', reject);
  });
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
