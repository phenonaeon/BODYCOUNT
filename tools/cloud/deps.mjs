// Cloud harness dependencies without npm: three (built files + examples/jsm)
// and three-avbd (TypeScript source, emitted to JS with tsc --noCheck), fetched
// with plain `git clone` from GitHub into a cache directory outside the repo.
//
//   <cache>/ext/three-r187     sparse clone of mrdoob/three.js at tag r187 (build/, examples/jsm/)
//   <cache>/ext/avbd-030       clone of sbobyn/three-avbd at the v0.3.0 commit
//   <cache>/build/avbd-030     tsc output of tsconfig.lib.json (lib/index.js, lib/advanced.js)
//
// Versions mirror package.json (three ^0.187.0, three-avbd 0.3.0).

import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export const THREE_REPO = 'https://github.com/mrdoob/three.js.git';
export const THREE_TAG = 'r187';
export const AVBD_REPO = 'https://github.com/sbobyn/three-avbd.git';
/** three-avbd 0.3.0 (the commit published to npm as 0.3.0). */
export const AVBD_COMMIT = '9b9c27b6b65a1212896e4d90e7e3d154c06e428a';

export function defaultCacheDir() {
  return process.env.BODYCOUNT_CLOUD_CACHE ?? path.join(os.tmpdir(), 'bodycount-cloud');
}

const exists = (p) => fs.existsSync(p);
const run = (cmd, args, opts = {}) => execFileSync(cmd, args, { stdio: ['ignore', 'inherit', 'inherit'], ...opts });

export function findTsc() {
  if (process.env.BODYCOUNT_TSC) return process.env.BODYCOUNT_TSC;
  try {
    return execFileSync('sh', ['-c', 'command -v tsc'], { encoding: 'utf8' }).trim() || 'tsc';
  } catch {
    return '/opt/node22/bin/tsc';
  }
}

/**
 * Makes sure three and the built three-avbd exist under `cache`; clones and builds
 * what is missing. Returns the directories the server mounts.
 */
export function ensureDeps(cache, { log = console.log } = {}) {
  const threeDir = path.join(cache, 'ext', 'three-r187');
  const avbdSrc = path.join(cache, 'ext', 'avbd-030');
  const avbdBuild = path.join(cache, 'build', 'avbd-030');
  fs.mkdirSync(path.join(cache, 'ext'), { recursive: true });

  if (!exists(path.join(threeDir, 'build', 'three.webgpu.js'))) {
    log(`[deps] cloning three ${THREE_TAG} (sparse: build/, examples/jsm/) into ${threeDir}`);
    run('git', ['clone', '--depth', '1', '--branch', THREE_TAG, '--filter=blob:none', '--sparse', THREE_REPO, threeDir]);
    run('git', ['-C', threeDir, 'sparse-checkout', 'set', 'build', 'examples/jsm']);
  } else if (!exists(path.join(threeDir, 'examples', 'jsm', 'controls', 'OrbitControls.js'))) {
    log('[deps] adding examples/jsm to the three sparse checkout');
    run('git', ['-C', threeDir, 'sparse-checkout', 'add', 'examples/jsm']);
  }

  if (!exists(path.join(avbdSrc, 'src', 'lib', 'index.ts'))) {
    log(`[deps] cloning three-avbd ${AVBD_COMMIT.slice(0, 7)} into ${avbdSrc}`);
    run('git', ['clone', '--filter=blob:none', AVBD_REPO, avbdSrc]);
    run('git', ['-C', avbdSrc, 'checkout', '--detach', AVBD_COMMIT]);
  }

  if (!exists(path.join(avbdBuild, 'lib', 'index.js'))) {
    // tsconfig.lib.json wants @webgpu/types and friends, which need npm; emit
    // without type checking instead (the published package is checked upstream).
    const cfg = path.join(cache, 'build', 'tsconfig.avbd.json');
    fs.mkdirSync(path.dirname(cfg), { recursive: true });
    fs.writeFileSync(cfg, JSON.stringify({
      extends: path.join(avbdSrc, 'tsconfig.lib.json'),
      compilerOptions: {
        noCheck: true, declaration: false, declarationMap: false, types: [],
        rootDir: path.join(avbdSrc, 'src'), outDir: avbdBuild,
      },
      files: [path.join(avbdSrc, 'src/lib/index.ts'), path.join(avbdSrc, 'src/lib/advanced.ts')],
    }, null, 2));
    log(`[deps] building three-avbd lib with tsc --noCheck into ${avbdBuild}`);
    run(findTsc(), ['-p', cfg]);
  }
  return { threeDir, avbdDir: avbdBuild };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const cache = process.argv[2] ?? defaultCacheDir();
  console.log(JSON.stringify(ensureDeps(cache), null, 2));
}
