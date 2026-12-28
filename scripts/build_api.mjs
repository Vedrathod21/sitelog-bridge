import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, '..');
const distDir = path.join(rootDir, 'dist');
const serverEntry = path.join(rootDir, 'src', 'vercelEntry.ts');

// Resolve esbuild reliably even when nested inside vite's dependencies
const require = createRequire(import.meta.url);
let esbuildPath;
try {
  esbuildPath = require.resolve('esbuild');
} catch {
  const vitePkgDir = path.dirname(require.resolve('vite/package.json'));
  esbuildPath = require.resolve('esbuild', { paths: [vitePkgDir, rootDir] });
}
const esbuildMod = await import(pathToFileURL(esbuildPath).href);
const esbuild = esbuildMod.default ?? esbuildMod;

// Clean up any legacy root api/ folder so Vercel CLI never collides with .vercel/output
const legacyApiDir = path.join(rootDir, 'api');
if (fs.existsSync(legacyApiDir)) {
  fs.rmSync(legacyApiDir, { recursive: true, force: true });
}

// Build self-contained Vercel Build Output API v3 artifact at .vercel/output/
const vercelOut = path.join(rootDir, '.vercel', 'output');
const staticOut = path.join(vercelOut, 'static');
const funcOut = path.join(vercelOut, 'functions', 'api', 'index.func');

fs.rmSync(vercelOut, { recursive: true, force: true });
fs.mkdirSync(staticOut, { recursive: true });
fs.mkdirSync(path.join(funcOut, 'node_modules'), { recursive: true });

if (!fs.existsSync(distDir)) {
  throw new Error('dist/ not found — run vite build before scripts/build_api.mjs');
}
fs.cpSync(distDir, staticOut, { recursive: true });

// Build core Express bundle with heavy export/AI modules split into lazy on-demand chunks
const chunksOut = path.join(funcOut, 'chunks');
fs.mkdirSync(chunksOut, { recursive: true });

const heavyChunks = [
  {
    src: path.resolve(rootDir, 'src', 'lib', 'excelExport.ts'),
    rel: './chunks/excelExport.cjs',
    out: path.join(chunksOut, 'excelExport.cjs'),
    external: [],
  },
  {
    src: path.resolve(rootDir, 'src', 'lib', 'dossierExport.ts'),
    rel: './chunks/dossierExport.cjs',
    out: path.join(chunksOut, 'dossierExport.cjs'),
    external: ['pdfkit'],
  },
  {
    src: path.resolve(rootDir, 'src', 'lib', 'aiService.ts'),
    rel: './chunks/aiService.cjs',
    out: path.join(chunksOut, 'aiService.cjs'),
    external: [],
  },
];

const chunkMap = new Map(heavyChunks.map((c) => [c.src, c.rel]));
const lazyChunkPlugin = {
  name: 'lazy-heavy-chunks',
  setup(build) {
    build.onResolve({ filter: /^\.\.?\/.*$/ }, (args) => {
      if (!args.resolveDir) return null;
      const candidate = path.resolve(args.resolveDir, args.path);
      const target =
        chunkMap.get(candidate) ??
        chunkMap.get(`${candidate}.ts`) ??
        chunkMap.get(candidate.replace(/\.js$/, '.ts'));
      if (target) {
        return { path: target, external: true };
      }
      return null;
    });
  },
};

// Bundle core server & routes into a lean CJS handler (~450 KB instead of ~7 MB)
await esbuild.build({
  entryPoints: [serverEntry],
  bundle: true,
  platform: 'node',
  target: 'node22',
  format: 'cjs',
  plugins: [lazyChunkPlugin],
  sourcemap: false,
  outfile: path.join(funcOut, 'index.js'),
  logLevel: 'warning',
  banner: {
    js: '// Generated Vercel Build Output API v3 Express Serverless Function',
  },
  footer: {
    js: '\nif (module.exports && typeof module.exports === "object" && typeof module.exports.default === "function") { module.exports = module.exports.default; }\n',
  },
});

// Build each heavy export/AI module as an independent CJS chunk loaded only on demand
for (const chunk of heavyChunks) {
  await esbuild.build({
    entryPoints: [chunk.src],
    bundle: true,
    platform: 'node',
    target: 'node22',
    format: 'cjs',
    external: chunk.external,
    sourcemap: false,
    outfile: chunk.out,
    logLevel: 'warning',
  });
}

// Copy pdfkit + its tiny runtime dependency closure (uses native CJS entry ./js/pdfkit.js)
const copied = new Set();
function resolvePkgDir(pkgName, fromDir) {
  try {
    const pkgJson = require.resolve(`${pkgName}/package.json`, { paths: [fromDir, rootDir] });
    return path.dirname(pkgJson);
  } catch {
    const fallback = path.join(fromDir, 'node_modules', pkgName);
    if (fs.existsSync(fallback)) return fallback;
    const rootFallback = path.join(rootDir, 'node_modules', pkgName);
    return fs.existsSync(rootFallback) ? rootFallback : null;
  }
}

function copyPkg(pkgName, fromDir = rootDir) {
  if (copied.has(pkgName)) return;
  const src = resolvePkgDir(pkgName, fromDir);
  if (!src) return;
  copied.add(pkgName);
  const dst = path.join(funcOut, 'node_modules', pkgName);
  fs.mkdirSync(path.dirname(dst), { recursive: true });
  fs.cpSync(src, dst, {
    recursive: true,
    dereference: true,
    filter: (itemPath) => {
      const rel = path.relative(src, itemPath);
      if (!rel) return true;
      const base = path.basename(itemPath);
      const lower = rel.toLowerCase().replaceAll(path.sep, '/');
      if (lower.endsWith('.map') || lower.endsWith('.d.ts') || lower.endsWith('.d.mts') || lower.endsWith('.d.cts')) return false;
      if (lower.includes('.browser.') || lower.includes('/dist/browser/') || lower.includes('.standalone.')) return false;
      if (lower.startsWith('test/') || lower.startsWith('tests/') || lower.startsWith('docs/')) return false;
      if (base === 'README.md' || base === 'CHANGELOG.md' || base === 'CONTRIBUTING.md') return false;
      return true;
    },
  });
  const pkgJsonPath = path.join(src, 'package.json');
  if (fs.existsSync(pkgJsonPath)) {
    const pkg = JSON.parse(fs.readFileSync(pkgJsonPath, 'utf8'));
    for (const dep of Object.keys(pkg.dependencies || {})) copyPkg(dep, src);
    for (const dep of Object.keys(pkg.optionalDependencies || {})) copyPkg(dep, src);
  }
}
copyPkg('pdfkit');

// Mark function folder as CommonJS so Node ignores root package.json "type": "module"
fs.writeFileSync(
  path.join(funcOut, 'package.json'),
  JSON.stringify({ name: 'sitelog-api-func', type: 'commonjs', private: true }, null, 2),
);

// Disable Vercel's req/res helper injection (shouldAddHelpers: false) so Express receives raw Node streams
fs.writeFileSync(
  path.join(funcOut, '.vc-config.json'),
  JSON.stringify(
    {
      runtime: 'nodejs22.x',
      handler: 'index.js',
      launcherType: 'Nodejs',
      maxDuration: 30,
      shouldAddHelpers: false,
      shouldAddSourcemapSupport: false,
    },
    null,
    2,
  ),
);

fs.writeFileSync(
  path.join(vercelOut, 'config.json'),
  JSON.stringify(
    {
      version: 3,
      routes: [
        {
          src: '/(.*)',
          headers: {
            'X-Content-Type-Options': 'nosniff',
            'Referrer-Policy': 'strict-origin-when-cross-origin',
            'Permissions-Policy': 'camera=(), microphone=(self), geolocation=()',
          },
          continue: true,
        },
        { src: '/api/(.*)', dest: '/api/index' },
        { src: '/auth/callback/?', dest: '/api/index' },
        { handle: 'filesystem' },
        { src: '/(.*)', dest: '/index.html' },
      ],
    },
    null,
    2,
  ),
);

// Sanity-check generated function output and lazy chunks exist before reporting success
for (const reqFile of ['index.js', 'package.json', '.vc-config.json', ...heavyChunks.map((c) => path.relative(funcOut, c.out))]) {
  const full = path.join(funcOut, reqFile);
  if (!fs.existsSync(full)) {
    throw new Error(`Missing required Vercel function artifact: ${reqFile}`);
  }
}

console.log(`Built .vercel/output (handler + static + ${copied.size} pdfkit packages)`);
