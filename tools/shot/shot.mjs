// Headless WebGPU screenshot of a dev page, for sessions with no visible
// browser (cloud containers). Software GPU (SwiftShader), so slow but faithful
// enough to judge layout, registration and ink. See webgpu-shim.js for why
// the canvas is captured offscreen. Captures the first WebGPU canvas only.
//
// Usage (dev server running):
//   node tools/shot/shot.mjs <url> <out.png> [readyExpr]
// readyExpr is polled until truthy (default: the globe/ink bench ready flags).
// Env: PLAYWRIGHT_MODULE (default: the global `playwright` install),
//      CHROMIUM (default /opt/pw-browsers/chromium), W/H (960x640).

import { execSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const [, , url, out, readyExpr = '(window.__globe?.frames ?? 0) > 3 || window.__ink?.ready === true'] = process.argv;
if (!url || !out) {
  console.error('usage: node tools/shot/shot.mjs <url> <out.png> [readyExpr]');
  process.exit(2);
}

const require = createRequire(import.meta.url);
const pwModule = process.env.PLAYWRIGHT_MODULE ?? join(execSync('npm root -g').toString().trim(), 'playwright');
const { chromium } = require(pwModule);

const browser = await chromium.launch({
  headless: true,
  executablePath: process.env.CHROMIUM ?? '/opt/pw-browsers/chromium',
  args: ['--enable-unsafe-webgpu', '--enable-features=Vulkan', '--use-angle=swiftshader', '--use-webgpu-adapter=swiftshader', '--ignore-gpu-blocklist'],
});
const page = await browser.newPage({ viewport: { width: Number(process.env.W ?? 960), height: Number(process.env.H ?? 640) } });
page.on('console', (m) => {
  if (m.type() === 'error' || m.type() === 'warning') console.log(`[${m.type()}] ${m.text()}`);
});
page.on('pageerror', (e) => console.log(`[pageerror] ${e.message}`));
await page.addInitScript({ path: join(dirname(fileURLToPath(import.meta.url)), 'webgpu-shim.js') });
await page.goto(url);
await page.waitForFunction(readyExpr, null, { timeout: 120_000 });
// Swap the read-back frame in for the canvas, then screenshot the page so
// DOM overlays (HUD, cards) are in the picture too.
await page.evaluate(async () => {
  const src = await window.__grab();
  for (const canvas of document.querySelectorAll('canvas')) {
    const img = new Image();
    img.src = src;
    await img.decode();
    img.style.cssText = getComputedStyle(canvas).cssText;
    img.style.width = `${String(canvas.clientWidth)}px`;
    img.style.height = `${String(canvas.clientHeight)}px`;
    img.style.display = 'block';
    canvas.replaceWith(img);
    break;
  }
});
writeFileSync(out, await page.screenshot());
console.log(`wrote ${out}`);
await browser.close();
