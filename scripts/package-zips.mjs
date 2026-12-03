#!/usr/bin/env node
/**
 * Packages store-ready Chrome/Edge MV3 and Firefox AMO ZIP archives from
 * `extension/`, keeping `manifest.json` strictly at the ZIP root.
 *
 * Outputs:
 *   - dist/angrydance-chrome-extension-v<version>.zip
 *   - dist/angrydance-firefox-addon-v<version>.zip
 *
 * Optional:
 *   --sync-web <dir>   Mirror `extension/` and `dist/` cleanly into the main web repo
 *                      (e.g. --sync-web /Users/siuserxiaowei/angrydance/chrome-extension)
 *   --dry-run          Stage & verify both ZIPs in a temp directory without writing to dist/
 *   --version <semver> Override output filename version (defaults to extension/manifest.json)
 *   --help             Show usage
 */

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, '..');

const FIREFOX_GECKO_ID = 'extension@angrydance.com';
const FIREFOX_MIN_VERSION = '109.0';
const IGNORED_NAMES = new Set(['.DS_Store', 'Thumbs.db', '.git', '.gitignore']);

/**
 * Transforms a Chrome MV3 manifest object into a Firefox AMO-compatible MV3 manifest.
 */
export function buildFirefoxManifest(chromeManifest) {
  const fx = structuredClone(chromeManifest);

  // Remove Chrome-only minimum_chrome_version key to avoid AMO warnings.
  delete fx.minimum_chrome_version;

  const serviceWorker = fx.background?.service_worker || 'background.js';
  const nextBackground = { ...(fx.background || {}) };
  delete nextBackground.service_worker;
  nextBackground.scripts = [serviceWorker];
  fx.background = nextBackground;

  fx.browser_specific_settings = {
    ...(fx.browser_specific_settings || {}),
    gecko: {
      ...(fx.browser_specific_settings?.gecko || {}),
      id: FIREFOX_GECKO_ID,
      strict_min_version: FIREFOX_MIN_VERSION,
    },
  };

  return fx;
}

function shouldSkipEntry(name) {
  return IGNORED_NAMES.has(name) || name.endsWith('.map');
}

function copyTreeClean(srcDir, dstDir) {
  fs.mkdirSync(dstDir, { recursive: true });
  const entries = fs
    .readdirSync(srcDir, { withFileTypes: true })
    .sort((a, b) => a.name.localeCompare(b.name));

  for (const entry of entries) {
    if (shouldSkipEntry(entry.name)) continue;
    const srcPath = path.join(srcDir, entry.name);
    const dstPath = path.join(dstDir, entry.name);
    if (entry.isDirectory()) {
      copyTreeClean(srcPath, dstPath);
    } else if (entry.isFile()) {
      fs.copyFileSync(srcPath, dstPath);
    }
  }
}

function createZipFromDir(stageDir, outZipPath) {
  fs.mkdirSync(path.dirname(outZipPath), { recursive: true });
  if (fs.existsSync(outZipPath)) {
    fs.unlinkSync(outZipPath);
  }
  execFileSync('zip', ['-r', '-X', '-q', outZipPath, '.'], {
    cwd: stageDir,
    stdio: 'inherit',
  });
}

function inspectBuiltZip(zipPath) {
  const entriesOut = execFileSync('unzip', ['-Z1', zipPath], { encoding: 'utf8' });
  const entries = entriesOut
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);

  if (!entries.includes('manifest.json')) {
    throw new Error(`Archive ${zipPath} does not contain manifest.json at ZIP root.`);
  }

  const stat = fs.statSync(zipPath);
  const sha256 = crypto
    .createHash('sha256')
    .update(fs.readFileSync(zipPath))
    .digest('hex');

  return {
    entryCount: entries.length,
    bytes: stat.size,
    sha256,
  };
}

function syncToWebRepo(repoRoot, targetDir, builtZipPaths) {
  const resolvedTarget = path.resolve(targetDir);
  if (resolvedTarget === repoRoot) {
    throw new Error('--sync-web target cannot be the extension repository root itself.');
  }

  const targetExtensionDir = path.join(resolvedTarget, 'extension');
  const targetDistDir = path.join(resolvedTarget, 'dist');

  fs.mkdirSync(resolvedTarget, { recursive: true });
  fs.rmSync(targetExtensionDir, { recursive: true, force: true });
  copyTreeClean(path.join(repoRoot, 'extension'), targetExtensionDir);

  fs.mkdirSync(targetDistDir, { recursive: true });
  for (const zipAbs of builtZipPaths) {
    const destZip = path.join(targetDistDir, path.basename(zipAbs));
    fs.copyFileSync(zipAbs, destZip);
  }

  return { targetExtensionDir, targetDistDir };
}

function parseArgs(argv) {
  const opts = {
    dryRun: false,
    syncWeb: null,
    versionOverride: null,
    help: false,
  };

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--help' || arg === '-h') {
      opts.help = true;
    } else if (arg === '--dry-run') {
      opts.dryRun = true;
    } else if (arg === '--sync-web') {
      const next = argv[i + 1];
      if (!next || next.startsWith('--')) {
        throw new Error('--sync-web requires a target directory path.');
      }
      opts.syncWeb = next;
      i += 1;
    } else if (arg.startsWith('--sync-web=')) {
      opts.syncWeb = arg.slice('--sync-web='.length);
    } else if (arg === '--version') {
      const next = argv[i + 1];
      if (!next || !/^\d+\.\d+\.\d+$/.test(next)) {
        throw new Error('--version requires a semver string like 1.2.0.');
      }
      opts.versionOverride = next;
      i += 1;
    } else if (arg.startsWith('--version=')) {
      const val = arg.slice('--version='.length);
      if (!/^\d+\.\d+\.\d+$/.test(val)) {
        throw new Error('--version requires a semver string like 1.2.0.');
      }
      opts.versionOverride = val;
    } else {
      throw new Error(`Unknown option: ${arg}`);
    }
  }

  return opts;
}

function printUsage() {
  console.log(`Usage: node scripts/package-zips.mjs [options]

Options:
  --dry-run            Build & verify ZIPs in a temp folder without writing dist/
  --version <x.y.z>    Override output filename version (default: extension/manifest.json)
  --sync-web <dir>     Mirror extension/ and dist/ into the main web repo directory
  --help               Show this help message`);
}

function main(argv) {
  const opts = parseArgs(argv);
  if (opts.help) {
    printUsage();
    return;
  }

  const extensionDir = path.join(REPO_ROOT, 'extension');
  const manifestPath = path.join(extensionDir, 'manifest.json');
  if (!fs.existsSync(manifestPath)) {
    throw new Error('Missing extension/manifest.json');
  }

  const chromeManifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
  const version = opts.versionOverride || chromeManifest.version;
  if (!version || !/^\d+\.\d+\.\d+$/.test(version)) {
    throw new Error(`Invalid extension version: ${JSON.stringify(version)}`);
  }

  const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'angrydance-ext-pkg-'));
  try {
    const chromeStage = path.join(tmpRoot, 'chrome');
    const firefoxStage = path.join(tmpRoot, 'firefox');
    const outputDir = opts.dryRun ? path.join(tmpRoot, 'dist') : path.join(REPO_ROOT, 'dist');

    // Stage Chrome/Edge MV3 bundle
    copyTreeClean(extensionDir, chromeStage);

    // Stage Firefox AMO MV3 bundle with gecko manifest transform
    copyTreeClean(extensionDir, firefoxStage);
    const firefoxManifest = buildFirefoxManifest(chromeManifest);
    fs.writeFileSync(
      path.join(firefoxStage, 'manifest.json'),
      `${JSON.stringify(firefoxManifest, null, 2)}\n`,
      'utf8'
    );

    const chromeZipPath = path.join(
      outputDir,
      `angrydance-chrome-extension-v${version}.zip`
    );
    const firefoxZipPath = path.join(
      outputDir,
      `angrydance-firefox-addon-v${version}.zip`
    );

    createZipFromDir(chromeStage, chromeZipPath);
    createZipFromDir(firefoxStage, firefoxZipPath);

    const chromeInfo = inspectBuiltZip(chromeZipPath);
    const firefoxInfo = inspectBuiltZip(firefoxZipPath);

    const modeTag = opts.dryRun ? '[DRY-RUN]' : '[BUILT]';
    console.log(`Packaging Angry Dance Extension v${version}:`);
    console.log(
      `  ${modeTag} dist/${path.basename(chromeZipPath)} — ${chromeInfo.bytes.toLocaleString('en-US')} bytes, ${chromeInfo.entryCount} entries, sha256=${chromeInfo.sha256.slice(0, 16)}...`
    );
    console.log(
      `  ${modeTag} dist/${path.basename(firefoxZipPath)} — ${firefoxInfo.bytes.toLocaleString('en-US')} bytes, ${firefoxInfo.entryCount} entries, sha256=${firefoxInfo.sha256.slice(0, 16)}...`
    );

    if (opts.syncWeb) {
      if (opts.dryRun) {
        console.log(
          `  [DRY-RUN] Would mirror extension/ and dist/ into ${path.resolve(opts.syncWeb)}`
        );
      } else {
        const synced = syncToWebRepo(REPO_ROOT, opts.syncWeb, [
          chromeZipPath,
          firefoxZipPath,
        ]);
        console.log(`  [SYNCED]  ${synced.targetExtensionDir}`);
        console.log(`  [SYNCED]  ${synced.targetDistDir}`);
      }
    }
  } finally {
    fs.rmSync(tmpRoot, { recursive: true, force: true });
  }
}

if (path.resolve(process.argv[1] || '') === __filename) {
  try {
    main(process.argv.slice(2));
  } catch (err) {
    console.error(`[package-zips] ERROR: ${err.message}`);
    process.exitCode = 1;
  }
}
