// Cloud harness dev server: a no-npm stand-in for `vite` that serves the repo's
// TypeScript to a browser. Every .ts request is transpiled on the fly with the
// TypeScript compiler API (transpile-only, ESM preserved, no type check), and
// the Vite-isms the app uses are emulated:
//   * bare specifiers (three, three/webgpu, three/tsl, three/addons/*, three-avbd)
//     via an import map injected into every served .html page;
//   * extensionless relative imports resolved on disk and rewritten to the real
//     file, so `./solver` and `./solver.ts` are one module instance;
//   * `?raw`  -> a module exporting the file text;
//   * `?url`  -> a module exporting the file's URL;
//   * `.json` imports -> a module exporting the parsed JSON.
// Optional source patches (exact find/replace, each must match exactly once) are
// applied before transpiling, never to the repo: they exist so a bench can be
// shrunk for SwiftShader without editing src/. Every transpiled module is also
// written under <outDir> so the scratch build can be inspected.

import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.map': 'application/json; charset=utf-8',
  '.md': 'text/markdown; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
  '.wgsl': 'text/plain; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ktx2': 'image/ktx2',
  '.glb': 'model/gltf-binary',
  '.gltf': 'model/gltf+json',
  '.wasm': 'application/wasm',
  '.bin': 'application/octet-stream',
  '.mp3': 'audio/mpeg',
  '.ogg': 'audio/ogg',
  '.woff2': 'font/woff2',
};
const JS = MIME['.js'];
const TS_EXT = ['.ts', '.tsx', '.mts'];

/** Finds the TypeScript compiler: `require('typescript')`, else the one next to `tsc` on PATH. */
export function loadTypeScript(explicit) {
  const require = createRequire(import.meta.url);
  const tries = [];
  if (explicit) tries.push(explicit);
  if (process.env.BODYCOUNT_TYPESCRIPT) tries.push(process.env.BODYCOUNT_TYPESCRIPT);
  tries.push('typescript');
  try {
    const tsc = execFileSync('sh', ['-c', 'command -v tsc'], { encoding: 'utf8' }).trim();
    if (tsc) tries.push(path.resolve(path.dirname(fs.realpathSync(tsc)), '..'));
  } catch { /* no tsc on PATH */ }
  for (const t of tries) {
    try { return require(t); } catch { /* next */ }
  }
  throw new Error(`TypeScript compiler not found (tried ${tries.join(', ')}); pass --typescript <dir>`);
}

export function importMap({ threePrefix = '/@three/', avbdPrefix = '/@avbd/' } = {}) {
  return {
    imports: {
      three: `${threePrefix}build/three.module.js`,
      'three/webgpu': `${threePrefix}build/three.webgpu.js`,
      'three/tsl': `${threePrefix}build/three.tsl.js`,
      'three/addons': `${threePrefix}examples/jsm/Addons.js`,
      'three/addons/': `${threePrefix}examples/jsm/`,
      'three/examples/jsm/': `${threePrefix}examples/jsm/`,
      'three-avbd': `${avbdPrefix}lib/index.js`,
      'three-avbd/advanced': `${avbdPrefix}lib/advanced.js`,
    },
  };
}

/**
 * @param {object} o
 * @param {string} o.root       repo root (served at /)
 * @param {string} o.threeDir   three checkout with build/ and examples/jsm/ (served at /@three/)
 * @param {string} o.avbdDir    three-avbd tsc build output, holding lib/index.js (served at /@avbd/)
 * @param {string} [o.outDir]   where transpiled modules are mirrored for inspection
 * @param {{file: string, find: string, replace: string}[]} [o.patches]
 * @param {(line: string) => void} [o.log]
 */
export function createBenchServer({ root, threeDir, avbdDir, outDir, patches = [], log = () => {}, typescript }) {
  const ts = loadTypeScript(typescript);
  const map = JSON.stringify(importMap(), null, 2);
  const patchHits = new Map(patches.map((p) => [p, 0]));
  const cache = new Map(); // abs path -> { mtimeMs, code }

  const mounts = [
    ['/@three/', threeDir],
    ['/@avbd/', avbdDir],
    ['/', root],
  ];
  const toFs = (urlPath) => {
    for (const [prefix, dir] of mounts) {
      if (urlPath.startsWith(prefix)) {
        const abs = path.resolve(dir, '.' + urlPath.slice(prefix.length - 1));
        if (abs !== dir && !abs.startsWith(dir + path.sep)) return null;
        return abs;
      }
    }
    return null;
  };
  const toUrl = (abs) => {
    for (const [prefix, dir] of mounts) {
      if (abs === dir || abs.startsWith(dir + path.sep)) return prefix + path.relative(dir, abs).split(path.sep).join('/');
    }
    return null;
  };
  const isFile = (p) => { try { return fs.statSync(p).isFile(); } catch { return false; } };
  /** Vite-like resolution of an on-disk import target. */
  const resolveFile = (abs) => {
    if (isFile(abs)) return abs;
    for (const e of TS_EXT) if (isFile(abs + e)) return abs + e;
    // TS convention: `./x.js` written for `./x.ts`.
    if (abs.endsWith('.js')) for (const e of TS_EXT) if (isFile(abs.slice(0, -3) + e)) return abs.slice(0, -3) + e;
    for (const e of TS_EXT) if (isFile(path.join(abs, 'index' + e))) return path.join(abs, 'index' + e);
    if (isFile(path.join(abs, 'index.js'))) return path.join(abs, 'index.js');
    return null;
  };

  const rewriteSpecifiers = (code, fromAbs) => {
    const dir = path.dirname(fromAbs);
    const fix = (spec) => {
      if (!spec.startsWith('./') && !spec.startsWith('../') && !spec.startsWith('/')) return spec;
      const q = spec.indexOf('?');
      const bare = q >= 0 ? spec.slice(0, q) : spec;
      let query = q >= 0 ? spec.slice(q) : '';
      const target = spec.startsWith('/') ? toFs(bare) : path.resolve(dir, bare);
      const file = target && resolveFile(target);
      if (!file) { log(`[server] unresolved import '${spec}' in ${toUrl(fromAbs)}`); return spec; }
      if (!query && file.endsWith('.json')) query = '?import';
      const url = toUrl(file);
      if (!url) return spec;
      // Keep it relative so the browser's module map keys stay stable and readable.
      let rel = path.posix.relative(path.posix.dirname(toUrl(fromAbs)), url);
      if (!rel.startsWith('.')) rel = './' + rel;
      return rel + query;
    };
    const sub = (_m, a, spec, b) => `${a}${fix(spec)}${b}`;
    return code
      .replace(/(\bfrom\s*['"])([^'"]+)(['"])/g, sub)
      .replace(/(\bimport\s*['"])([^'"]+)(['"])/g, sub)
      .replace(/(\bimport\(\s*['"])([^'"]+)(['"]\s*\))/g, sub);
  };

  const transpile = (abs) => {
    const stat = fs.statSync(abs);
    const hit = cache.get(abs);
    if (hit && hit.mtimeMs === stat.mtimeMs) return hit.code;
    let src = fs.readFileSync(abs, 'utf8');
    const rel = path.relative(root, abs).split(path.sep).join('/');
    for (const p of patches) {
      if (path.resolve(root, p.file) !== abs) continue;
      const count = src.split(p.find).length - 1;
      if (count !== 1) throw new Error(`patch for ${p.file} matched ${count} times (must be exactly 1): ${JSON.stringify(p.find)}`);
      src = src.replace(p.find, () => p.replace);
      patchHits.set(p, patchHits.get(p) + 1);
      log(`[server] PATCHED ${rel}: ${JSON.stringify(p.find)} -> ${JSON.stringify(p.replace)} (scratch copy only)`);
    }
    const out = ts.transpileModule(src, {
      fileName: abs,
      compilerOptions: {
        target: ts.ScriptTarget.ES2022,
        module: ts.ModuleKind.ESNext,
        useDefineForClassFields: true,
        verbatimModuleSyntax: true,
        sourceMap: false,
        inlineSourceMap: true,
        inlineSources: true,
      },
      reportDiagnostics: true,
    });
    for (const d of out.diagnostics ?? []) log(`[server] ts diagnostic in ${rel}: ${ts.flattenDiagnosticMessageText(d.messageText, '\n')}`);
    const code = rewriteSpecifiers(out.outputText, abs);
    if (outDir) {
      const mirror = path.join(outDir, (toUrl(abs) ?? rel).replace(/^\//, '').replace(/\.(m?ts|tsx)$/, '.js'));
      fs.mkdirSync(path.dirname(mirror), { recursive: true });
      fs.writeFileSync(mirror, code);
    }
    cache.set(abs, { mtimeMs: stat.mtimeMs, code });
    return code;
  };

  const injectImportMap = (html) => {
    const tag = `<script type="importmap">\n${map}\n</script>\n`;
    const i = html.search(/<script\b/i);
    if (i >= 0) return html.slice(0, i) + tag + html.slice(i);
    return html.replace(/<\/head>/i, `${tag}</head>`);
  };

  const server = createServer((req, res) => {
    const url = new URL(req.url, 'http://localhost');
    let urlPath = decodeURIComponent(url.pathname);
    const send = (status, type, body) => {
      res.writeHead(status, { 'Content-Type': type, 'Cache-Control': 'no-store' });
      res.end(body);
    };
    try {
      let abs = toFs(urlPath);
      if (!abs) return send(404, 'text/plain', 'not found');
      try { if (fs.statSync(abs).isDirectory()) abs = path.join(abs, 'index.html'); } catch { /* fall through */ }
      const q = url.searchParams;
      if (q.has('raw')) {
        return send(200, JS, `export default ${JSON.stringify(fs.readFileSync(abs, 'utf8'))};\n`);
      }
      if (q.has('url')) {
        return send(200, JS, `export default ${JSON.stringify(toUrl(abs))};\n`);
      }
      if (q.has('import') && abs.endsWith('.json')) {
        return send(200, JS, `export default ${fs.readFileSync(abs, 'utf8').trim()};\n`);
      }
      if (!isFile(abs)) {
        const file = resolveFile(abs);
        if (!file) { log(`[server] 404 ${urlPath}`); return send(404, 'text/plain', `not found: ${urlPath}`); }
        abs = file;
      }
      const ext = path.extname(abs);
      if (TS_EXT.includes(ext)) return send(200, JS, transpile(abs));
      if (ext === '.html') return send(200, MIME['.html'], injectImportMap(fs.readFileSync(abs, 'utf8')));
      return send(200, MIME[ext] ?? 'application/octet-stream', fs.readFileSync(abs));
    } catch (err) {
      log(`[server] 500 ${urlPath}: ${err instanceof Error ? err.stack : String(err)}`);
      return send(500, 'text/plain', String(err));
    }
  });

  return {
    server,
    /** Patches that never matched a served module (e.g. a typo in the file path). */
    unusedPatches: () => [...patchHits].filter(([, n]) => n === 0).map(([p]) => p),
    listen: (port = 0) => new Promise((resolve, reject) => {
      server.once('error', reject);
      server.listen(port, '127.0.0.1', () => resolve(server.address().port));
    }),
    close: () => new Promise((resolve) => { server.closeAllConnections?.(); server.close(() => resolve()); }),
  };
}
