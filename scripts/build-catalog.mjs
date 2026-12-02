#!/usr/bin/env node
/**
 * Deterministically builds offline extension catalog and GitHub Pages data
 * snapshots from the canonical source datasets under `dataset/`.
 *
 * Outputs:
 *   - extension/data/catalog.json
 *   - docs/data/public-trends-2026-11.json
 *   - docs/data/seasonal-templates-2026-12.json
 *   - docs/data/catalog.json
 *
 * Usage:
 *   node scripts/build-catalog.mjs
 *   node scripts/build-catalog.mjs --dry-run
 *   node scripts/build-catalog.mjs --check
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, '..');

const TRENDS_SOURCE_REL = 'dataset/public-trends-2026-11.json';
const SEASONAL_SOURCE_REL = 'dataset/seasonal-templates-2026-12.json';

const EXTENSION_CATALOG_REL = 'extension/data/catalog.json';
const DOCS_TRENDS_REL = 'docs/data/public-trends-2026-11.json';
const DOCS_SEASONAL_REL = 'docs/data/seasonal-templates-2026-12.json';
const DOCS_CATALOG_REL = 'docs/data/catalog.json';

/**
 * Computes and cross-checks verified metrics from both datasets.
 * Throws if measured summary numbers diverge from underlying trend items.
 */
export function computeVerifiedMetrics(trendsData, seasonalData) {
  const trends = Array.isArray(trendsData?.trends) ? trendsData.trends : [];
  const templates = Array.isArray(seasonalData?.templates)
    ? seasonalData.templates
    : [];

  if (trends.length === 0) {
    throw new Error('Measured trends dataset contains zero items.');
  }
  if (templates.length === 0) {
    throw new Error('Editorial seasonal templates dataset contains zero items.');
  }

  let combined24hDelta = 0;
  let combinedTotalViews = 0;
  let combinedCreatorAccounts = 0;
  let directEffectCount = 0;
  const categoryCounts = {
    'photo-to-video': 0,
    'photo-restyle': 0,
    'dance-motion': 0,
  };

  for (const item of trends) {
    const expectedScore = item.delta24h + item.creatorAccounts * 3000;
    if (item.momentumScore !== expectedScore) {
      throw new Error(
        `Momentum score mismatch on "${item.id}": got ${item.momentumScore}, expected ${expectedScore}`
      );
    }
    combined24hDelta += item.delta24h;
    combinedTotalViews += item.totalViews;
    combinedCreatorAccounts += item.creatorAccounts;
    if (item.cta?.kind === 'direct-effect') {
      directEffectCount += 1;
    }
    if (!Object.prototype.hasOwnProperty.call(categoryCounts, item.category)) {
      throw new Error(
        `Unexpected trend category "${item.category}" on "${item.id}"`
      );
    }
    categoryCounts[item.category] += 1;
  }

  const declared = trendsData.summary;
  const checks = [
    ['rankedCount', trends.length, declared?.rankedCount],
    ['combined24hDelta', combined24hDelta, declared?.combined24hDelta],
    ['combinedTotalViews', combinedTotalViews, declared?.combinedTotalViews],
    [
      'combinedCreatorAccounts',
      combinedCreatorAccounts,
      declared?.combinedCreatorAccounts,
    ],
    ['directEffectCount', directEffectCount, declared?.directEffectCount],
    [
      'categoryCounts.photo-to-video',
      categoryCounts['photo-to-video'],
      declared?.categoryCounts?.['photo-to-video'],
    ],
    [
      'categoryCounts.photo-restyle',
      categoryCounts['photo-restyle'],
      declared?.categoryCounts?.['photo-restyle'],
    ],
    [
      'categoryCounts.dance-motion',
      categoryCounts['dance-motion'],
      declared?.categoryCounts?.['dance-motion'],
    ],
  ];

  for (const [label, actual, expected] of checks) {
    if (actual !== expected) {
      throw new Error(
        `Summary metric mismatch for ${label}: computed ${actual}, declared ${expected}`
      );
    }
  }

  const badgeCounts = {
    Seasonal: 0,
    Trending: 0,
    Evergreen: 0,
  };
  const templateCategoryCounts = {};
  for (const tpl of templates) {
    if (Object.prototype.hasOwnProperty.call(badgeCounts, tpl.badge)) {
      badgeCounts[tpl.badge] += 1;
    }
    templateCategoryCounts[tpl.category] =
      (templateCategoryCounts[tpl.category] || 0) + 1;
  }

  return {
    measured: {
      reportDate: declared.reportDate,
      updatedAt: trendsData.updatedAt,
      totalTrendsScanned: declared.totalTrendsScanned,
      photoEligibleClusters: declared.photoEligibleClusters,
      rankedCount: trends.length,
      combined24hDelta,
      combinedTotalViews,
      combinedCreatorAccounts,
      directEffectCount,
      categoryCounts,
      rankingFormula: declared.rankingFormula,
      license: declared.license,
    },
    editorial: {
      version: seasonalData.version,
      editorialDate: seasonalData.editorialDate,
      templateCount: templates.length,
      badgeCounts,
      categoryCounts: templateCategoryCounts,
      license: seasonalData.license,
    },
  };
}

/**
 * Builds deterministic catalog payload consumed by extension popup & docs UI.
 */
export function buildCatalogObject(trendsData, seasonalData) {
  const metrics = computeVerifiedMetrics(trendsData, seasonalData);

  const templates = seasonalData.templates.map((tpl) => ({
    id: tpl.id,
    effectId: tpl.effectId,
    path: tpl.path,
    category: tpl.category,
    badge: tpl.badge,
    startsAt: tpl.startsAt,
    endsAt: tpl.endsAt,
    inputRequirement: tpl.inputRequirement,
    aspectRatio: tpl.aspectRatio,
    recommendedAudio: tpl.recommendedAudio,
    hashtags: [...tpl.hashtags],
    copy: tpl.copy,
  }));

  const trends = trendsData.trends.map((item) => ({
    overallRank: item.overallRank,
    id: item.id,
    trendKey: item.trendKey,
    hashtag: item.hashtag,
    aliases: [...item.aliases],
    category: item.category,
    categoryRank: item.categoryRank,
    signal: item.signal,
    isNew: item.isNew,
    delta24h: item.delta24h,
    totalViews: item.totalViews,
    creatorAccounts: item.creatorAccounts,
    momentumScore: item.momentumScore,
    firstSeen: item.firstSeen,
    title: item.title,
    description: item.description,
    cta: item.cta,
  }));

  return {
    schemaVersion: 1,
    deterministicRevision: `${metrics.measured.reportDate}+${metrics.editorial.editorialDate}`,
    license: {
      dataset: 'CC BY 4.0',
      code: 'MIT',
    },
    sources: {
      measuredTrends: TRENDS_SOURCE_REL,
      editorialTemplates: SEASONAL_SOURCE_REL,
    },
    summary: {
      measured: metrics.measured,
      editorial: metrics.editorial,
    },
    templates,
    trends,
  };
}

export function buildAllArtifacts(repoRoot = REPO_ROOT) {
  const trendsAbs = path.join(repoRoot, TRENDS_SOURCE_REL);
  const seasonalAbs = path.join(repoRoot, SEASONAL_SOURCE_REL);

  const trendsRaw = fs.readFileSync(trendsAbs, 'utf8');
  const seasonalRaw = fs.readFileSync(seasonalAbs, 'utf8');

  const trendsData = JSON.parse(trendsRaw);
  const seasonalData = JSON.parse(seasonalRaw);

  const catalog = buildCatalogObject(trendsData, seasonalData);

  // Preserve popup UI fields (helperEffects, templates, freeTools, growthLinks)
  // in extension/data/catalog.json while embedding verified dataset summary metadata.
  const extCatalogAbs = path.join(repoRoot, EXTENSION_CATALOG_REL);
  let extCatalog = catalog;
  if (fs.existsSync(extCatalogAbs)) {
    try {
      const existingExt = JSON.parse(fs.readFileSync(extCatalogAbs, 'utf8'));
      if (existingExt && Array.isArray(existingExt.helperEffects) && Array.isArray(existingExt.freeTools)) {
        extCatalog = {
          ...existingExt,
          schemaVersion: catalog.schemaVersion,
          deterministicRevision: catalog.deterministicRevision,
          license: catalog.license,
          sources: catalog.sources,
          summary: catalog.summary,
        };
      }
    } catch {
      // Fall back to canonical catalog if existing file is unreadable.
    }
  }

  const outputs = [
    {
      relPath: EXTENSION_CATALOG_REL,
      content: `${JSON.stringify(extCatalog, null, 2)}\n`,
    },
    {
      relPath: DOCS_TRENDS_REL,
      content: `${JSON.stringify(trendsData, null, 2)}\n`,
    },
    {
      relPath: DOCS_SEASONAL_REL,
      content: `${JSON.stringify(seasonalData, null, 2)}\n`,
    },
    {
      relPath: DOCS_CATALOG_REL,
      content: `${JSON.stringify(catalog, null, 2)}\n`,
    },
  ];

  return { catalog, outputs };
}

function printUsage() {
  console.log(`Usage: node scripts/build-catalog.mjs [options]

Options:
  --dry-run   Validate datasets and print deterministic outputs without writing files
  --check     Exit non-zero if generated files on disk differ from canonical build output
  --help      Show this help message`);
}

function main(argv) {
  const args = new Set(argv);
  if (args.has('--help') || args.has('-h')) {
    printUsage();
    return;
  }

  const dryRun = args.has('--dry-run');
  const checkOnly = args.has('--check');

  const { catalog, outputs } = buildAllArtifacts(REPO_ROOT);
  const { measured, editorial } = catalog.summary;

  console.log('Verified Dataset Metrics:');
  console.log(
    `  Measured snapshot (${measured.reportDate}): ${measured.rankedCount} ranked clusters | ${measured.totalTrendsScanned} scanned | ${measured.photoEligibleClusters} single-photo eligible`
  );
  console.log(
    `  Totals: +${measured.combined24hDelta.toLocaleString('en-US')} 24h delta | ${measured.combinedTotalViews.toLocaleString('en-US')} views | ${measured.combinedCreatorAccounts.toLocaleString('en-US')} cluster-account entries | ${measured.directEffectCount} direct effects`
  );
  console.log(
    `  Editorial catalog (${editorial.editorialDate}, v${editorial.version}): ${editorial.templateCount} templates (Seasonal: ${editorial.badgeCounts.Seasonal}, Trending: ${editorial.badgeCounts.Trending}, Evergreen: ${editorial.badgeCounts.Evergreen})`
  );

  if (checkOnly) {
    let mismatches = 0;
    for (const file of outputs) {
      const absPath = path.join(REPO_ROOT, file.relPath);
      if (!fs.existsSync(absPath)) {
        console.error(`  [MISSING] ${file.relPath}`);
        mismatches += 1;
        continue;
      }
      const existing = fs.readFileSync(absPath, 'utf8');
      if (existing !== file.content) {
        console.error(`  [STALE]   ${file.relPath}`);
        mismatches += 1;
      } else {
        console.log(`  [OK]      ${file.relPath}`);
      }
    }
    if (mismatches > 0) {
      console.error(
        `\n${mismatches} generated artifact(s) missing or out of date. Run: node scripts/build-catalog.mjs`
      );
      process.exitCode = 1;
    } else {
      console.log('\nAll generated catalog artifacts are up to date.');
    }
    return;
  }

  if (dryRun) {
    console.log('\nDry-run outputs (no files written):');
    for (const file of outputs) {
      const bytes = Buffer.byteLength(file.content, 'utf8');
      console.log(`  [DRY-RUN] ${file.relPath} (${bytes.toLocaleString('en-US')} bytes)`);
    }
    return;
  }

  console.log('\nWriting deterministic artifacts:');
  for (const file of outputs) {
    const absPath = path.join(REPO_ROOT, file.relPath);
    fs.mkdirSync(path.dirname(absPath), { recursive: true });
    fs.writeFileSync(absPath, file.content, 'utf8');
    const bytes = Buffer.byteLength(file.content, 'utf8');
    console.log(`  [WROTE]   ${file.relPath} (${bytes.toLocaleString('en-US')} bytes)`);
  }
}

if (path.resolve(process.argv[1] || '') === __filename) {
  try {
    main(process.argv.slice(2));
  } catch (err) {
    console.error(`[build-catalog] ERROR: ${err.message}`);
    process.exitCode = 1;
  }
}
