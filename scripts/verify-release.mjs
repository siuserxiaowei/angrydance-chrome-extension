#!/usr/bin/env node
/**
 * Zero-dependency release verification suite for Angry Dance Chrome & Firefox
 * Extension, datasets, docs, and packaged release ZIPs.
 *
 * Usage:
 *   node scripts/verify-release.mjs
 *   node scripts/verify-release.mjs --dataset-only
 *   node scripts/verify-release.mjs --require-zips
 */

import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, '..');

const REQUIRED_LOCALES = ['en', 'zh_CN', 'ja', 'ko', 'es', 'pt_BR'];
const STORE_LIMITS = {
  extName: 45,
  extShortName: 12,
  extDescription: 132,
};
const VALID_TREND_CATEGORIES = new Set([
  'photo-to-video',
  'photo-restyle',
  'dance-motion',
]);
const VALID_TREND_SIGNALS = new Set(['hot', 'rising', 'new']);
const VALID_TEMPLATE_CATEGORIES = new Set([
  'seasonal',
  'dance',
  'pet',
  'prank',
  'portrait',
]);
const VALID_TEMPLATE_BADGES = new Set(['Seasonal', 'Trending', 'Evergreen']);
const INTERNAL_PATH_RE = /^\/(?:effects|tools)\/[a-z0-9]+(?:-[a-z0-9]+)*$/;
const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const HASHTAG_RE = /^#[A-Za-z0-9_]{2,64}$/;
const TEXT_SCAN_EXTENSIONS = new Set([
  '.html',
  '.htm',
  '.js',
  '.mjs',
  '.css',
  '.json',
  '.xml',
  '.txt',
]);

class Reporter {
  constructor() {
    this.errors = [];
    this.warnings = [];
    this.passes = [];
  }
  pass(section, message) {
    this.passes.push({ section, message });
  }
  warn(section, message) {
    this.warnings.push({ section, message });
  }
  error(section, message) {
    this.errors.push({ section, message });
  }
}

function readJson(absPath, section, reporter) {
  if (!fs.existsSync(absPath)) {
    reporter.error(section, `Missing required file: ${path.relative(REPO_ROOT, absPath)}`);
    return null;
  }
  try {
    return JSON.parse(fs.readFileSync(absPath, 'utf8'));
  } catch (err) {
    reporter.error(
      section,
      `Invalid JSON in ${path.relative(REPO_ROOT, absPath)}: ${err.message}`
    );
    return null;
  }
}

function walkFiles(dirAbs, predicate) {
  const results = [];
  if (!fs.existsSync(dirAbs)) return results;
  for (const entry of fs.readdirSync(dirAbs, { withFileTypes: true })) {
    if (entry.name.startsWith('.git') || entry.name === 'node_modules') {
      continue;
    }
    const full = path.join(dirAbs, entry.name);
    if (entry.isDirectory()) {
      results.push(...walkFiles(full, predicate));
    } else if (entry.isFile() && predicate(full)) {
      results.push(full);
    }
  }
  return results.sort();
}

function verifyManifest(repoRoot, reporter) {
  const section = 'manifest';
  const manifestPath = path.join(repoRoot, 'extension', 'manifest.json');
  const manifest = readJson(manifestPath, section, reporter);
  if (!manifest) return null;

  if (manifest.manifest_version !== 3) {
    reporter.error(
      section,
      `manifest_version must be 3 (got ${JSON.stringify(manifest.manifest_version)})`
    );
  }

  if (typeof manifest.version !== 'string' || !/^\d+\.\d+\.\d+$/.test(manifest.version)) {
    reporter.error(
      section,
      `manifest.version must follow major.minor.patch semver (got ${JSON.stringify(manifest.version)})`
    );
  }

  const perms = manifest.permissions;
  const permsValid =
    Array.isArray(perms) && perms.length === 1 && perms[0] === 'contextMenus';
  if (!permsValid) {
    reporter.error(
      section,
      `permissions must strictly equal ["contextMenus"] (got ${JSON.stringify(perms)})`
    );
  }

  if (Array.isArray(manifest.host_permissions) && manifest.host_permissions.length > 0) {
    reporter.error(
      section,
      `host_permissions must be empty/omitted (got ${JSON.stringify(manifest.host_permissions)})`
    );
  }
  if (
    Array.isArray(manifest.optional_host_permissions) &&
    manifest.optional_host_permissions.length > 0
  ) {
    reporter.error(
      section,
      `optional_host_permissions must be empty/omitted (got ${JSON.stringify(manifest.optional_host_permissions)})`
    );
  }
  if (Array.isArray(manifest.content_scripts) && manifest.content_scripts.length > 0) {
    reporter.error(
      section,
      `content_scripts must be empty/omitted (got ${manifest.content_scripts.length} entry/entries)`
    );
  }

  if (manifest.default_locale !== 'en') {
    reporter.error(
      section,
      `default_locale must be "en" (got ${JSON.stringify(manifest.default_locale)})`
    );
  }

  // Verify referenced asset files exist inside extension/
  const extDir = path.join(repoRoot, 'extension');
  const referencedFiles = [];
  if (manifest.background?.service_worker) {
    referencedFiles.push(manifest.background.service_worker);
  } else {
    reporter.error(section, 'background.service_worker must be defined in extension/manifest.json');
  }
  if (manifest.action?.default_popup) {
    referencedFiles.push(manifest.action.default_popup);
  }
  for (const iconPath of Object.values(manifest.icons || {})) {
    referencedFiles.push(iconPath);
  }
  for (const iconPath of Object.values(manifest.action?.default_icon || {})) {
    referencedFiles.push(iconPath);
  }

  for (const rel of new Set(referencedFiles)) {
    const abs = path.join(extDir, rel);
    if (!fs.existsSync(abs)) {
      reporter.error(section, `Manifest references missing file: extension/${rel}`);
    }
  }

  if (!reporter.errors.some((e) => e.section === section)) {
    reporter.pass(
      section,
      `MV3 v${manifest.version}, permissions=["contextMenus"], zero host_permissions/content_scripts`
    );
  }
  return manifest;
}

function verifyLocales(repoRoot, manifest, reporter) {
  const section = 'locales';
  const localesDir = path.join(repoRoot, 'extension', '_locales');

  if (!fs.existsSync(localesDir)) {
    reporter.error(section, 'Missing directory: extension/_locales');
    return;
  }

  const foundDirs = fs
    .readdirSync(localesDir, { withFileTypes: true })
    .filter((d) => d.isDirectory())
    .map((d) => d.name)
    .sort();
  const expectedSorted = [...REQUIRED_LOCALES].sort();
  if (JSON.stringify(foundDirs) !== JSON.stringify(expectedSorted)) {
    reporter.error(
      section,
      `Expected exact 6 locales ${JSON.stringify(expectedSorted)}, found ${JSON.stringify(foundDirs)}`
    );
  }

  const localeMaps = new Map();
  for (const locale of REQUIRED_LOCALES) {
    const msgPath = path.join(localesDir, locale, 'messages.json');
    const data = readJson(msgPath, section, reporter);
    if (data && typeof data === 'object' && !Array.isArray(data)) {
      localeMaps.set(locale, data);
    }
  }

  const enData = localeMaps.get('en');
  if (!enData) return;

  const baseKeys = Object.keys(enData).sort();
  const baseKeySet = new Set(baseKeys);

  // Collect __MSG_*__ placeholders referenced in manifest.json
  const manifestRaw = manifest ? JSON.stringify(manifest) : '';
  const manifestMsgKeys = new Set();
  for (const match of manifestRaw.matchAll(/__MSG_([A-Za-z0-9_]+)__/g)) {
    manifestMsgKeys.add(match[1]);
  }

  for (const [locale, messages] of localeMaps.entries()) {
    const keys = Object.keys(messages).sort();
    const keySet = new Set(keys);

    const missing = baseKeys.filter((k) => !keySet.has(k));
    const extra = keys.filter((k) => !baseKeySet.has(k));

    if (missing.length > 0) {
      reporter.error(section, `${locale}: missing keys vs en: ${missing.join(', ')}`);
    }
    if (extra.length > 0) {
      reporter.error(section, `${locale}: extra keys not in en: ${extra.join(', ')}`);
    }

    for (const [k, entry] of Object.entries(messages)) {
      if (!entry || typeof entry.message !== 'string' || entry.message.trim().length === 0) {
        reporter.error(section, `${locale}.${k}: message must be a non-empty string`);
      }
    }

    for (const [limitKey, maxLen] of Object.entries(STORE_LIMITS)) {
      const msg = messages[limitKey]?.message;
      if (typeof msg !== 'string') {
        reporter.error(section, `${locale}: missing required store key "${limitKey}"`);
      } else if (msg.length > maxLen) {
        reporter.error(
          section,
          `${locale}.${limitKey} exceeds Chrome Web Store limit (${msg.length} > ${maxLen}): "${msg}"`
        );
      }
    }

    for (const msgKey of manifestMsgKeys) {
      if (!Object.prototype.hasOwnProperty.call(messages, msgKey)) {
        reporter.error(
          section,
          `${locale}: missing manifest placeholder key "__MSG_${msgKey}__"`
        );
      }
    }
  }

  if (!reporter.errors.some((e) => e.section === section)) {
    reporter.pass(
      section,
      `6 locales (${REQUIRED_LOCALES.join(', ')}) have identical ${baseKeys.length}-key parity & pass CWS limits`
    );
  }
}

function verifyDatasets(repoRoot, reporter) {
  const section = 'dataset';

  // 1. JSON Schema sanity check
  const schemaPath = path.join(repoRoot, 'dataset', 'schema', 'trend-snapshot.schema.json');
  const schema = readJson(schemaPath, section, reporter);
  if (schema) {
    if (schema.$schema !== 'https://json-schema.org/draft/2020-12/schema') {
      reporter.error(
        section,
        `Schema must declare Draft 2020-12 $schema (got ${JSON.stringify(schema.$schema)})`
      );
    }
    if (!schema.$defs?.trendSnapshot || !schema.$defs?.seasonalTemplates) {
      reporter.error(
        section,
        'Schema must define both $defs.trendSnapshot and $defs.seasonalTemplates'
      );
    }
  }

  // 2. Measured Nov 2026 trends dataset integrity
  const trendsPath = path.join(repoRoot, 'dataset', 'public-trends-2026-11.json');
  const trendsData = readJson(trendsPath, section, reporter);
  if (trendsData) {
    const trends = trendsData.trends;
    const summary = trendsData.summary;
    if (!Array.isArray(trends) || trends.length === 0) {
      reporter.error(section, 'public-trends-2026-11.json: trends must be a non-empty array');
    } else {
      const seenIds = new Set();
      let sumDelta = 0;
      let sumViews = 0;
      let sumCreators = 0;
      let directEffects = 0;
      const catCounts = {
        'photo-to-video': 0,
        'photo-restyle': 0,
        'dance-motion': 0,
      };

      trends.forEach((item, index) => {
        if (typeof item.id !== 'string' || item.id.length === 0) {
          reporter.error(section, `public-trends[${index}]: missing valid id`);
        } else if (seenIds.has(item.id)) {
          reporter.error(section, `public-trends: duplicate id "${item.id}"`);
        } else {
          seenIds.add(item.id);
        }

        if (item.overallRank !== index + 1) {
          reporter.error(
            section,
            `public-trends[${item.id}]: overallRank expected ${index + 1}, got ${item.overallRank}`
          );
        }

        if (!VALID_TREND_CATEGORIES.has(item.category)) {
          reporter.error(
            section,
            `public-trends[${item.id}]: invalid category "${item.category}"`
          );
        } else {
          catCounts[item.category] += 1;
        }

        if (!VALID_TREND_SIGNALS.has(item.signal)) {
          reporter.error(section, `public-trends[${item.id}]: invalid signal "${item.signal}"`);
        }

        const expectedScore = item.delta24h + item.creatorAccounts * 3000;
        if (item.momentumScore !== expectedScore) {
          reporter.error(
            section,
            `public-trends[${item.id}]: momentumScore ${item.momentumScore} !== ${expectedScore}`
          );
        }

        if (typeof item.cta?.url !== 'string' || !INTERNAL_PATH_RE.test(item.cta.url)) {
          reporter.error(
            section,
            `public-trends[${item.id}]: invalid cta.url "${item.cta?.url}" (must start with /effects/ or /tools/)`
          );
        }

        sumDelta += item.delta24h;
        sumViews += item.totalViews;
        sumCreators += item.creatorAccounts;
        if (item.cta?.kind === 'direct-effect') directEffects += 1;
      });

      const summaryChecks = [
        ['rankedCount', trends.length, summary?.rankedCount],
        ['combined24hDelta', sumDelta, summary?.combined24hDelta],
        ['combinedTotalViews', sumViews, summary?.combinedTotalViews],
        ['combinedCreatorAccounts', sumCreators, summary?.combinedCreatorAccounts],
        ['directEffectCount', directEffects, summary?.directEffectCount],
        [
          'categoryCounts.photo-to-video',
          catCounts['photo-to-video'],
          summary?.categoryCounts?.['photo-to-video'],
        ],
        [
          'categoryCounts.photo-restyle',
          catCounts['photo-restyle'],
          summary?.categoryCounts?.['photo-restyle'],
        ],
        [
          'categoryCounts.dance-motion',
          catCounts['dance-motion'],
          summary?.categoryCounts?.['dance-motion'],
        ],
      ];

      for (const [key, actual, declared] of summaryChecks) {
        if (actual !== declared) {
          reporter.error(
            section,
            `public-trends summary.${key} mismatch: computed ${actual}, declared ${declared}`
          );
        }
      }
    }
  }

  // 3. Editorial seasonal templates dataset integrity
  const seasonalPath = path.join(repoRoot, 'dataset', 'seasonal-templates-2026-12.json');
  const seasonalData = readJson(seasonalPath, section, reporter);
  if (seasonalData) {
    if (seasonalData.license !== 'CC BY 4.0') {
      reporter.error(
        section,
        `seasonal-templates-2026-12.json: license must be "CC BY 4.0"`
      );
    }
    if (typeof seasonalData.editorialDate !== 'string' || !ISO_DATE_RE.test(seasonalData.editorialDate)) {
      reporter.error(
        section,
        `seasonal-templates-2026-12.json: invalid editorialDate "${seasonalData.editorialDate}"`
      );
    }
    if (!Array.isArray(seasonalData.templates) || seasonalData.templates.length === 0) {
      reporter.error(
        section,
        'seasonal-templates-2026-12.json: templates must be a non-empty array'
      );
    } else {
      const seenIds = new Set();
      const seenEffects = new Set();

      for (const tpl of seasonalData.templates) {
        if (typeof tpl.id !== 'string' || seenIds.has(tpl.id)) {
          reporter.error(section, `seasonal-templates: missing or duplicate id "${tpl.id}"`);
        }
        seenIds.add(tpl.id);

        if (typeof tpl.effectId !== 'string' || seenEffects.has(tpl.effectId)) {
          reporter.error(
            section,
            `seasonal-templates[${tpl.id}]: missing or duplicate effectId "${tpl.effectId}"`
          );
        }
        seenEffects.add(tpl.effectId);

        if (typeof tpl.path !== 'string' || !INTERNAL_PATH_RE.test(tpl.path)) {
          reporter.error(
            section,
            `seasonal-templates[${tpl.id}]: invalid path "${tpl.path}" (must match /effects/* or /tools/*)`
          );
        }

        if (!VALID_TEMPLATE_CATEGORIES.has(tpl.category)) {
          reporter.error(
            section,
            `seasonal-templates[${tpl.id}]: invalid category "${tpl.category}"`
          );
        }

        if (!VALID_TEMPLATE_BADGES.has(tpl.badge)) {
          reporter.error(
            section,
            `seasonal-templates[${tpl.id}]: invalid badge "${tpl.badge}"`
          );
        }

        if (tpl.aspectRatio !== '9:16') {
          reporter.error(
            section,
            `seasonal-templates[${tpl.id}]: aspectRatio expected "9:16", got "${tpl.aspectRatio}"`
          );
        }

        if (tpl.startsAt !== null && !ISO_DATE_RE.test(String(tpl.startsAt))) {
          reporter.error(
            section,
            `seasonal-templates[${tpl.id}]: invalid startsAt "${tpl.startsAt}"`
          );
        }
        if (tpl.endsAt !== null && !ISO_DATE_RE.test(String(tpl.endsAt))) {
          reporter.error(
            section,
            `seasonal-templates[${tpl.id}]: invalid endsAt "${tpl.endsAt}"`
          );
        }
        if (tpl.startsAt && tpl.endsAt && tpl.startsAt > tpl.endsAt) {
          reporter.error(
            section,
            `seasonal-templates[${tpl.id}]: startsAt (${tpl.startsAt}) is after endsAt (${tpl.endsAt})`
          );
        }

        if (!Array.isArray(tpl.hashtags) || tpl.hashtags.length === 0) {
          reporter.error(
            section,
            `seasonal-templates[${tpl.id}]: hashtags must be a non-empty array`
          );
        } else {
          for (const tag of tpl.hashtags) {
            if (typeof tag !== 'string' || !HASHTAG_RE.test(tag)) {
              reporter.error(
                section,
                `seasonal-templates[${tpl.id}]: invalid hashtag "${tag}"`
              );
            }
          }
        }

        if (!tpl.copy || typeof tpl.copy !== 'object') {
          reporter.error(section, `seasonal-templates[${tpl.id}]: missing copy object`);
        } else {
          for (const loc of REQUIRED_LOCALES) {
            const c = tpl.copy[loc];
            if (!c || typeof c !== 'object') {
              reporter.error(
                section,
                `seasonal-templates[${tpl.id}]: missing copy.${loc}`
              );
              continue;
            }
            for (const field of ['title', 'summary', 'prompt']) {
              if (typeof c[field] !== 'string' || c[field].trim().length === 0) {
                reporter.error(
                  section,
                  `seasonal-templates[${tpl.id}].copy.${loc}.${field}: must be non-empty string`
                );
              }
            }
            if (
              !Array.isArray(c.aliases) ||
              c.aliases.length === 0 ||
              c.aliases.some((a) => typeof a !== 'string' || a.trim().length === 0)
            ) {
              reporter.error(
                section,
                `seasonal-templates[${tpl.id}].copy.${loc}.aliases: must be non-empty string array`
              );
            }
          }
        }
      }
    }
  }

  if (!reporter.errors.some((e) => e.section === section)) {
    reporter.pass(
      section,
      `Schema + public-trends-2026-11.json (${trendsData?.trends?.length} ranked) + seasonal-templates-2026-12.json (${seasonalData?.templates?.length} templates, 6 locales) verified`
    );
  }

  return { trendsData, seasonalData };
}

function verifyUrlSafetyAndDocs(repoRoot, trendsData, seasonalData, reporter) {
  const section = 'urls-and-docs';
  const scanRoots = [
    path.join(repoRoot, 'extension'),
    path.join(repoRoot, 'docs'),
  ];

  const files = scanRoots.flatMap((root) =>
    walkFiles(root, (filePath) =>
      TEXT_SCAN_EXTENSIONS.has(path.extname(filePath).toLowerCase())
    )
  );

  const brokenHashQueryRe = /\/#[a-z0-9_-]+\?utm_source=/gi;
  const unsupportedLocaleUrlRe = /https?:\/\/angrydance\.com\/(?:ja|ko)(?:[/?#"'`\s<]|$)/gi;
  const unsupportedLocaleMapRe = /\b(?:ja|ko)\s*:\s*['"]\/(?:ja|ko)['"]/g;
  const insecureSiteRe = /http:\/\/angrydance\.com\b/gi;
  const staleDocsCountRe = /\b(?:45\s+ranked|556\s+(?:short-form|tracked))\b/gi;

  for (const absPath of files) {
    const rel = path.relative(repoRoot, absPath);
    const content = fs.readFileSync(absPath, 'utf8');
    const lines = content.split(/\r?\n/);

    lines.forEach((line, idx) => {
      const lineNo = idx + 1;

      if (brokenHashQueryRe.test(line)) {
        reporter.error(
          section,
          `${rel}:${lineNo} contains broken hash-before-query UTM URL (use ?utm_source=...#studio instead of /#studio?utm_source=...)`
        );
      }
      brokenHashQueryRe.lastIndex = 0;

      if (unsupportedLocaleUrlRe.test(line)) {
        reporter.error(
          section,
          `${rel}:${lineNo} links to unsupported angrydance.com /ja or /ko path (site supports /, /zh, /es, /pt only)`
        );
      }
      unsupportedLocaleUrlRe.lastIndex = 0;

      if (unsupportedLocaleMapRe.test(line)) {
        reporter.error(
          section,
          `${rel}:${lineNo} maps ja/ko to unsupported /ja or /ko angrydance.com prefix`
        );
      }
      unsupportedLocaleMapRe.lastIndex = 0;

      if (insecureSiteRe.test(line)) {
        reporter.error(
          section,
          `${rel}:${lineNo} uses insecure http://angrydance.com link (use https://)`
        );
      }
      insecureSiteRe.lastIndex = 0;

      if (rel.startsWith(`docs${path.sep}`) && staleDocsCountRe.test(line)) {
        reporter.error(
          section,
          `${rel}:${lineNo} contains stale dataset count ("45 ranked" or "556"); canonical Nov 2026 dataset has 72 ranked / 573 scanned`
        );
      }
      staleDocsCountRe.lastIndex = 0;
    });
  }

  // Validate generated catalog snapshots if present
  const catalogPaths = [
    path.join(repoRoot, 'extension', 'data', 'catalog.json'),
    path.join(repoRoot, 'docs', 'data', 'catalog.json'),
  ];
  for (const catPath of catalogPaths) {
    if (!fs.existsSync(catPath)) continue;
    const cat = readJson(catPath, section, reporter);
    if (!cat) continue;
    const rel = path.relative(repoRoot, catPath);
    if (trendsData && cat.summary?.measured?.rankedCount !== trendsData.trends.length) {
      reporter.error(
        section,
        `${rel}: measured rankedCount (${cat.summary?.measured?.rankedCount}) !== canonical (${trendsData.trends.length})`
      );
    }
    if (
      seasonalData &&
      cat.summary?.editorial?.templateCount !== seasonalData.templates.length
    ) {
      reporter.error(
        section,
        `${rel}: editorial templateCount (${cat.summary?.editorial?.templateCount}) !== canonical (${seasonalData.templates.length})`
      );
    }
  }

  if (!reporter.errors.some((e) => e.section === section)) {
    reporter.pass(
      section,
      `Scanned ${files.length} files in extension/ & docs/: zero broken UTM hashes, zero /ja|/ko links, zero stale counts`
    );
  }
}

function inspectZipArchive(zipAbs, expectedKind, reporter) {
  const section = 'zip';
  const rel = path.relative(REPO_ROOT, zipAbs);

  let entries;
  try {
    const out = execFileSync('unzip', ['-Z1', zipAbs], { encoding: 'utf8' });
    entries = out
      .split(/\r?\n/)
      .map((s) => s.trim())
      .filter(Boolean);
  } catch (err) {
    reporter.error(section, `${rel}: failed to list ZIP contents (${err.message})`);
    return;
  }

  if (!entries.includes('manifest.json')) {
    reporter.error(
      section,
      `${rel}: manifest.json must be at ZIP root (found top entries: ${entries.slice(0, 5).join(', ')})`
    );
    return;
  }

  const badEntries = entries.filter(
    (entry) =>
      entry.includes('__MACOSX') ||
      entry.endsWith('.DS_Store') ||
      entry.includes('/.DS_Store') ||
      entry.startsWith('.git')
  );
  if (badEntries.length > 0) {
    reporter.error(
      section,
      `${rel}: contains unwanted archive junk: ${badEntries.join(', ')}`
    );
  }

  let manifest;
  try {
    const raw = execFileSync('unzip', ['-p', zipAbs, 'manifest.json'], {
      encoding: 'utf8',
    });
    manifest = JSON.parse(raw);
  } catch (err) {
    reporter.error(section, `${rel}: unable to parse root manifest.json (${err.message})`);
    return;
  }

  const perms = manifest.permissions;
  if (!Array.isArray(perms) || perms.length !== 1 || perms[0] !== 'contextMenus') {
    reporter.error(
      section,
      `${rel}: manifest permissions must strictly equal ["contextMenus"]`
    );
  }

  if (expectedKind === 'chrome') {
    if (manifest.background?.service_worker !== 'background.js') {
      reporter.error(
        section,
        `${rel}: Chrome zip manifest must declare background.service_worker = "background.js"`
      );
    }
  } else if (expectedKind === 'firefox') {
    if (manifest.background?.service_worker) {
      reporter.error(
        section,
        `${rel}: Firefox zip manifest must NOT contain background.service_worker`
      );
    }
    const scripts = manifest.background?.scripts;
    if (!Array.isArray(scripts) || scripts.length !== 1 || scripts[0] !== 'background.js') {
      reporter.error(
        section,
        `${rel}: Firefox zip manifest must declare background.scripts = ["background.js"]`
      );
    }
    if (manifest.browser_specific_settings?.gecko?.id !== 'extension@angrydance.com') {
      reporter.error(
        section,
        `${rel}: Firefox zip manifest must declare browser_specific_settings.gecko.id = "extension@angrydance.com"`
      );
    }
  }
}

function verifyZips(repoRoot, manifest, requireZips, reporter) {
  const section = 'zip';
  const version = manifest?.version;
  if (!version) return;

  const chromeZip = path.join(
    repoRoot,
    'dist',
    `angrydance-chrome-extension-v${version}.zip`
  );
  const firefoxZip = path.join(
    repoRoot,
    'dist',
    `angrydance-firefox-addon-v${version}.zip`
  );

  const chromeExists = fs.existsSync(chromeZip);
  const firefoxExists = fs.existsSync(firefoxZip);

  if (!chromeExists && !firefoxExists) {
    if (requireZips) {
      reporter.error(
        section,
        `Missing packaged ZIPs in dist/ for v${version}. Run: node scripts/package-zips.mjs`
      );
    } else {
      reporter.warn(
        section,
        `No dist/*.zip packages found for v${version} (skipped; pass --require-zips to enforce)`
      );
    }
    return;
  }

  if (!chromeExists) {
    reporter.error(section, `Missing Chrome ZIP: ${path.relative(repoRoot, chromeZip)}`);
  } else {
    inspectZipArchive(chromeZip, 'chrome', reporter);
  }

  if (!firefoxExists) {
    reporter.error(section, `Missing Firefox ZIP: ${path.relative(repoRoot, firefoxZip)}`);
  } else {
    inspectZipArchive(firefoxZip, 'firefox', reporter);
  }

  if (!reporter.errors.some((e) => e.section === section)) {
    reporter.pass(
      section,
      `Verified Chrome & Firefox v${version} ZIP archives (root manifest.json, clean entries, gecko transform)`
    );
  }
}

function printUsage() {
  console.log(`Usage: node scripts/verify-release.mjs [options]

Options:
  --dataset-only   Run only dataset & JSON schema integrity checks
  --require-zips   Require dist/ Chrome & Firefox ZIPs to exist and pass verification
  --help           Show this help message`);
}

function main(argv) {
  const args = new Set(argv);
  if (args.has('--help') || args.has('-h')) {
    printUsage();
    return;
  }

  const datasetOnly = args.has('--dataset-only');
  const requireZips = args.has('--require-zips');
  const reporter = new Reporter();

  const { trendsData, seasonalData } = verifyDatasets(REPO_ROOT, reporter);

  if (!datasetOnly) {
    const manifest = verifyManifest(REPO_ROOT, reporter);
    verifyLocales(REPO_ROOT, manifest, reporter);
    verifyUrlSafetyAndDocs(REPO_ROOT, trendsData, seasonalData, reporter);
    verifyZips(REPO_ROOT, manifest, requireZips, reporter);
  }

  console.log('=== Angry Dance Release Verification ===');
  for (const item of reporter.passes) {
    console.log(`  [PASS] (${item.section}) ${item.message}`);
  }
  for (const item of reporter.warnings) {
    console.log(`  [WARN] (${item.section}) ${item.message}`);
  }
  if (reporter.errors.length > 0) {
    console.error(`\nFound ${reporter.errors.length} error(s):`);
    reporter.errors.forEach((item, index) => {
      console.error(`  ${index + 1}. [${item.section}] ${item.message}`);
    });
    process.exitCode = 1;
    return;
  }

  console.log('\nRelease verification passed with 0 errors.');
}

if (path.resolve(process.argv[1] || '') === __filename) {
  main(process.argv.slice(2));
}
