// Audio graph test in headless Chromium (todo M2 "Web Audio bus", D-016).
// Transpiles src/audio/*.ts to plain ES modules, serves them with
// tools/audio/offline.html + offline.js from http://localhost, and runs the
// real bus graph in OfflineAudioContexts: 1,000 impacts in 10 s (ceiling,
// voice cap, bed tracking the rate), mute, aftermath, ring level, HRTF
// direction, determinism, the sound-off-until-gesture contract, and a stored
// "on" (consent.ts) waiting for the first gesture.
//
// Needs Playwright with its Chromium (not a project dependency: it is
// resolved from the environment, e.g. NODE_PATH). Transpiles with the
// project's `typescript`, else the one installed beside this node binary.
// Usage: node tools/audio/browser.mts   (npm run audio:browser)
//   AUDIO_BUILD_DIR=<dir>  where the transpiled modules go (default: OS temp)
//   AUDIO_KEEP_OPEN=1      print the URL and keep serving (manual listening)

import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { mkdirSync, readFileSync, readdirSync, writeFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, extname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

interface TsApi {
  transpileModule(input: string, options: { compilerOptions: Record<string, unknown>; fileName?: string }): { outputText: string };
  ModuleKind: { ESNext: number };
  ScriptTarget: { ES2022: number };
}
interface PwPage {
  goto(url: string): Promise<unknown>;
  evaluate<T>(fn: () => Promise<T> | T): Promise<T>;
  click(selector: string): Promise<void>;
  on(event: 'console' | 'pageerror', handler: (arg: { text?: () => string; message?: string }) => void): void;
}
interface PwBrowser {
  newPage(): Promise<PwPage>;
  close(): Promise<void>;
}
interface Playwright {
  chromium: { launch(options?: { args?: string[] }): Promise<PwBrowser> };
}
interface Result {
  ok: boolean | null;
  what: string;
}

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, '..', '..');
const srcDir = join(root, 'src', 'audio');
const buildDir = process.env.AUDIO_BUILD_DIR ?? join(tmpdir(), 'bodycount-audio-build');
const require = createRequire(import.meta.url);

function load<T>(name: string, fallbacks: readonly string[]): T {
  for (const candidate of [name, ...fallbacks]) {
    try {
      return require(candidate) as T;
    } catch {
      // try the next
    }
  }
  throw new Error(`cannot resolve ${name} (tried ${[name, ...fallbacks].join(', ')})`);
}

// 1. Transpile src/audio → buildDir (type stripping only; typecheck is tsc's job).
const ts = load<TsApi>('typescript', [join(dirname(process.execPath), '..', 'lib', 'node_modules', 'typescript')]);
mkdirSync(buildDir, { recursive: true });
const modules = readdirSync(srcDir).filter((f) => f.endsWith('.ts'));
for (const file of modules) {
  const out = ts.transpileModule(readFileSync(join(srcDir, file), 'utf8'), {
    fileName: file,
    compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022, verbatimModuleSyntax: true, useDefineForClassFields: true },
  }).outputText.replace(/(from\s+['"]\.\/[\w.-]+)\.ts(['"])/g, '$1.js$2');
  writeFileSync(join(buildDir, file.replace(/\.ts$/, '.js')), out);
}
console.log(`info transpiled ${modules.length.toString()} modules to ${buildDir}`);

// 2. Serve the page, its script and the build.
const types: Record<string, string> = { '.html': 'text/html', '.js': 'text/javascript' };
const server = createServer((req, res) => {
  const url = new URL(req.url ?? '/', 'http://localhost');
  const path = url.pathname === '/' ? '/offline.html' : url.pathname;
  const file = path.startsWith('/build/') ? join(buildDir, path.slice('/build/'.length)) : join(here, path.slice(1));
  if (!/^\/(build\/)?[\w.-]+$/.test(path) || !existsSync(file)) {
    res.writeHead(404).end();
    return;
  }
  res.writeHead(200, { 'content-type': types[extname(file)] ?? 'application/octet-stream', 'cache-control': 'no-store' });
  res.end(readFileSync(file));
});
await new Promise<void>((ok) => server.listen(0, '127.0.0.1', ok));
const address = server.address();
const port = typeof address === 'object' && address !== null ? address.port : 0;
const url = `http://localhost:${port.toString()}/`;

if (process.env.AUDIO_KEEP_OPEN === '1') {
  console.log(`serving ${url} (Ctrl-C to stop); open it, click "Start sound", then the listening buttons`);
} else {
  // 3. Run the page's tests in headless Chromium.
  const pw = load<Playwright>('playwright', []);
  const browser = await pw.chromium.launch();
  let failures = 0;
  try {
    const page = await browser.newPage();
    page.on('pageerror', (e) => {
      console.log(`FAIL page error: ${e.message ?? ''}`);
      failures++;
    });
    await page.goto(url);
    const offline = await page.evaluate(() => (window as unknown as { runOfflineTests(): Promise<Result[]> }).runOfflineTests());
    const before = await page.evaluate(() => (window as unknown as { gestureBefore(): Result[] }).gestureBefore());
    await page.click('#start');
    const after = await page.evaluate(() => (window as unknown as { gestureAfter(): Promise<Result[]> }).gestureAfter());
    const switchBefore = await page.evaluate(() => (window as unknown as { switchBefore(): Result[] }).switchBefore());
    await page.click('h1');
    const switchAfter = await page.evaluate(() => (window as unknown as { switchAfter(): Promise<Result[]> }).switchAfter());
    for (const r of [...offline, ...before, ...after, ...switchBefore, ...switchAfter]) {
      if (r.ok === null) console.log(r.what.startsWith('#') ? `\n${r.what}` : `info ${r.what}`);
      else {
        console.log(`${r.ok ? 'ok  ' : 'FAIL'} ${r.what}`);
        if (!r.ok) failures++;
      }
    }
  } finally {
    await browser.close();
    server.close();
  }
  console.log(`\n${failures === 0 ? 'all browser audio checks passed' : `${failures.toString()} FAILED`}`);
  if (failures > 0) process.exit(1);
}
