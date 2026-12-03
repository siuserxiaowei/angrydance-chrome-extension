'use strict';

(() => {
  const SITE_ORIGIN = 'https://angrydance.com';
  const STUDIO_TOOL_BASE = `${SITE_ORIGIN}/tools/image-to-video`;
  const VALID_CATEGORIES = new Set([
    'all',
    'seasonal',
    'dance-motion',
    'photo-to-video',
    'photo-restyle',
  ]);
  const VALID_SORTS = new Set([
    'overallRank',
    'delta24h',
    'totalViews',
    'creatorAccounts',
    'momentumScore',
  ]);

  const CATEGORY_META = {
    'photo-to-video': { label: 'photo-to-video', badgeClass: 'cat-photo-to-video' },
    'photo-restyle': { label: 'photo-restyle', badgeClass: 'cat-photo-restyle' },
    'dance-motion': { label: 'dance-motion', badgeClass: 'cat-dance-motion' },
  };

  const state = {
    query: '',
    category: 'all',
    sortBy: 'overallRank',
    sortDir: 'asc',
    trends: [],
    seasonal: [],
    dataSourceLabel: 'SSR Snapshot (Top 15 + 12 Seasonal)',
    toastTimer: null,
  };

  function formatInt(n) {
    const num = Number(n);
    if (!Number.isFinite(num)) return '0';
    return Math.round(num).toLocaleString('en-US');
  }

  function safeSiteUrl(rawUrl, fallbackPath) {
    const fallback = `${SITE_ORIGIN}${fallbackPath || '/tools/image-to-video'}`;
    if (typeof rawUrl !== 'string' || !rawUrl.trim()) return fallback;
    const trimmed = rawUrl.trim();
    if (trimmed.startsWith('/')) {
      return `${SITE_ORIGIN}${trimmed}`;
    }
    try {
      const parsed = new URL(trimmed);
      if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
        return parsed.href;
      }
    } catch {
      return fallback;
    }
    return fallback;
  }

  function withUtm(rawUrl, medium, content) {
    try {
      const u = new URL(safeSiteUrl(rawUrl));
      if (u.origin === SITE_ORIGIN) {
        if (!u.searchParams.has('utm_source')) {
          u.searchParams.set('utm_source', 'github_pages');
        }
        if (!u.searchParams.has('utm_medium')) {
          u.searchParams.set('utm_medium', medium || 'trend_explorer');
        }
        if (content && !u.searchParams.has('utm_content')) {
          u.searchParams.set('utm_content', content);
        }
      }
      return u.href;
    } catch {
      return safeSiteUrl(rawUrl);
    }
  }

  function buildStudioPromptUrl(promptText) {
    const cleaned = String(promptText || '').trim().slice(0, 800);
    const params = new URLSearchParams();
    if (cleaned) {
      params.set('prompt', cleaned);
    }
    params.set('utm_source', 'github_pages');
    params.set('utm_medium', 'prompt_explorer');
    return `${STUDIO_TOOL_BASE}?${params.toString()}#studio`;
  }

  function deriveTrendPrompt(trend) {
    if (trend.prompt && typeof trend.prompt === 'string' && trend.prompt.trim()) {
      return trend.prompt.trim();
    }
    const title = trend.titleEn || 'Viral AI Video';
    const desc = trend.descriptionEn || '';
    if (trend.category === 'dance-motion') {
      return `Animate this single photo into a crisp 9:16 vertical ${title.toLowerCase()} video. Keep facial identity and outfit locked, energetic beat-synced choreography, smooth camera tracking, clean studio lighting, zero text overlays.`;
    }
    if (trend.category === 'photo-restyle') {
      return `Transform this single portrait into a stylized ${title.toLowerCase()} reveal. Preserve original face likeness and expression, subtle cinematic push-in lighting transition, crisp 9:16 vertical framing, no watermarks.`;
    }
    const hint = desc ? ` Visual beat: ${desc}` : '';
    return `Turn this single photo into a 5-second 9:16 vertical ${title.toLowerCase()} clip. Preserve subject identity, smooth cinematic camera motion, crisp lighting.${hint}`;
  }

  function readSsrSeasonalFromDom() {
    const cards = document.querySelectorAll('#seasonal-grid .prompt-card');
    const items = [];
    cards.forEach((card) => {
      const ds = card.dataset;
      items.push({
        id: ds.id || `seasonal-${items.length + 1}`,
        title: ds.title || card.querySelector('h3')?.textContent?.trim() || '',
        titleZh: ds.titleZh || card.querySelector('.prompt-zh')?.textContent?.trim() || '',
        seasonTag: ds.seasonTag || 'Editorial · Dec 2026',
        seasonVariant: ds.seasonVariant || 'dec2026',
        category: ds.category || 'dance-motion',
        modelHint: ds.modelHint || 'Kling 2.6 / LTX 2.5',
        prompt: ds.prompt || card.querySelector('.prompt-box')?.textContent?.trim() || '',
        workflowUrl: safeSiteUrl(ds.workflowUrl, '/seasonal/christmas-dance'),
        workflowLabel: ds.workflowLabel || 'Open Workflow',
      });
    });
    return items;
  }

  function readSsrTrendsFromDom() {
    const rows = document.querySelectorAll('#trends-tbody tr[data-trend-id]');
    const items = [];
    rows.forEach((row) => {
      const ds = row.dataset;
      const delta24h = Number(ds.delta24h || 0);
      const creatorAccounts = Number(ds.creators || 0);
      const momentumScore = Number(ds.score || delta24h + 3000 * creatorAccounts);
      items.push({
        id: ds.trendId || `trend-${items.length + 1}`,
        overallRank: Number(ds.rank || items.length + 1),
        titleEn: ds.titleEn || '',
        titleZh: ds.titleZh || '',
        hashtag: ds.hashtag || '',
        category: ds.category || 'photo-to-video',
        delta24h,
        totalViews: Number(ds.views || 0),
        creatorAccounts,
        momentumScore,
        descriptionEn: ds.descriptionEn || '',
        ctaUrl: safeSiteUrl(ds.ctaUrl, '/tools/image-to-video'),
        ctaLabel: ds.ctaLabel || 'Animate Photo in Studio',
        prompt: ds.prompt || '',
      });
    });
    return items;
  }

  function normalizeTrendRecord(raw, idx) {
    if (!raw || typeof raw !== 'object') return null;
    const titleEn =
      (raw.title && typeof raw.title === 'object' ? raw.title.en : raw.title) ||
      raw.titleEn ||
      raw.name ||
      '';
    if (!titleEn) return null;
    const titleZh =
      (raw.title && typeof raw.title === 'object' ? raw.title.zh : '') ||
      raw.titleZh ||
      '';
    const delta24h = Number(raw.delta24h ?? raw.delta_24h ?? 0);
    const totalViews = Number(raw.totalViews ?? raw.total_views ?? raw.views ?? 0);
    const creatorAccounts = Number(
      raw.creatorAccounts ?? raw.creator_accounts ?? raw.creators ?? 0
    );
    const momentumScore = Number(
      raw.momentumScore ?? raw.momentum_score ?? delta24h + 3000 * creatorAccounts
    );
    const rawCat = String(raw.category || 'photo-to-video');
    const category = Object.prototype.hasOwnProperty.call(CATEGORY_META, rawCat)
      ? rawCat
      : 'photo-to-video';
    const ctaObj = raw.cta && typeof raw.cta === 'object' ? raw.cta : {};
    const ctaLabel =
      (ctaObj.label && typeof ctaObj.label === 'object'
        ? ctaObj.label.en
        : ctaObj.label) ||
      raw.ctaLabel ||
      'Animate Photo in Studio';

    return {
      id: String(raw.id || `cluster-${idx + 1}`),
      overallRank: Number(raw.overallRank ?? raw.rank ?? idx + 1),
      titleEn: String(titleEn),
      titleZh: String(titleZh),
      hashtag: String(raw.hashtag || ''),
      category,
      delta24h: Number.isFinite(delta24h) ? delta24h : 0,
      totalViews: Number.isFinite(totalViews) ? totalViews : 0,
      creatorAccounts: Number.isFinite(creatorAccounts) ? creatorAccounts : 0,
      momentumScore: Number.isFinite(momentumScore) ? momentumScore : 0,
      descriptionEn: String(
        (raw.description && typeof raw.description === 'object'
          ? raw.description.en
          : raw.description) || ''
      ),
      ctaUrl: safeSiteUrl(ctaObj.url || raw.ctaUrl || raw.url, '/tools/image-to-video'),
      ctaLabel: String(ctaLabel),
      prompt: typeof raw.prompt === 'string' ? raw.prompt : '',
    };
  }

  function normalizeSeasonalRecord(raw, idx) {
    if (!raw || typeof raw !== 'object') return null;
    const title =
      (raw.title && typeof raw.title === 'object' ? raw.title.en : raw.title) ||
      raw.name ||
      '';
    const prompt = String(raw.prompt || raw.promptEn || '').trim();
    if (!title || !prompt) return null;
    const titleZh =
      (raw.title && typeof raw.title === 'object' ? raw.title.zh : '') ||
      raw.titleZh ||
      '';
    const rawCat = String(raw.category || 'dance-motion');
    const category = Object.prototype.hasOwnProperty.call(CATEGORY_META, rawCat)
      ? rawCat
      : 'dance-motion';
    const tag = String(raw.seasonTag || raw.badge || 'Editorial · Dec 2026');
    const isNy = /2027|new\s*year|nye/i.test(`${tag} ${title}`);
    return {
      id: String(raw.id || `seasonal-${idx + 1}`),
      title: String(title),
      titleZh: String(titleZh),
      seasonTag: tag,
      seasonVariant: isNy ? 'ny2027' : 'dec2026',
      category,
      modelHint: String(raw.modelHint || raw.model || 'Kling 2.6 / LTX 2.5'),
      prompt,
      workflowUrl: safeSiteUrl(
        raw.workflowUrl || raw.url || (raw.cta && raw.cta.url),
        '/seasonal/christmas-dance'
      ),
      workflowLabel: String(raw.workflowLabel || 'Try Effect'),
    };
  }

  async function tryFetchJson(url) {
    try {
      const res = await fetch(url, { cache: 'no-cache' });
      if (!res.ok) return null;
      return await res.json();
    } catch {
      return null;
    }
  }

  async function loadProgressiveData() {
    let loadedTrends = [];
    let loadedSeasonal = [];
    let sourceParts = [];

    const catalog = await tryFetchJson('./data/catalog.json');
    if (catalog && typeof catalog === 'object') {
      const rawTrends =
        catalog.trends ||
        catalog.clusters ||
        catalog.nov2026Trends ||
        (catalog.dataset && catalog.dataset.trends);
      if (Array.isArray(rawTrends) && rawTrends.length > 0) {
        loadedTrends = rawTrends.map(normalizeTrendRecord).filter(Boolean);
        sourceParts.push(`catalog.json (${loadedTrends.length} clusters)`);
      }

      const rawSeasonal =
        catalog.seasonalTemplates ||
        catalog.seasonalPrompts ||
        catalog.seasonal ||
        catalog.templates ||
        catalog.prompts;
      if (Array.isArray(rawSeasonal) && rawSeasonal.length > 0) {
        const parsedSeasonal = rawSeasonal.map(normalizeSeasonalRecord).filter(Boolean);
        if (parsedSeasonal.length >= 6) {
          loadedSeasonal = parsedSeasonal;
        }
      }
    }

    if (loadedTrends.length < 72) {
      const snapshot =
        (await tryFetchJson('./data/public-trends-2026-11.json')) ||
        (await tryFetchJson('../dataset/public-trends-2026-11.json'));
      if (snapshot && Array.isArray(snapshot.trends) && snapshot.trends.length > loadedTrends.length) {
        loadedTrends = snapshot.trends.map(normalizeTrendRecord).filter(Boolean);
        sourceParts = [`public-trends-2026-11.json (${loadedTrends.length} clusters)`];
      }
    }

    if (loadedTrends.length > state.trends.length) {
      state.trends = loadedTrends;
    }
    if (loadedSeasonal.length > 0) {
      state.seasonal = loadedSeasonal;
    }
    if (sourceParts.length > 0) {
      state.dataSourceLabel = `Live JSON loaded · ${sourceParts.join(' + ')} + ${state.seasonal.length} Dec 2026 editorial templates`;
    } else {
      state.dataSourceLabel = `SSR Embedded Snapshot · ${state.trends.length} clusters + ${state.seasonal.length} Dec 2026 editorial templates`;
    }
  }

  function announce(message) {
    const liveEl = document.getElementById('explorer-live-status');
    if (liveEl) {
      liveEl.textContent = message;
    }
    const toast = document.getElementById('explorer-toast');
    if (toast) {
      toast.textContent = message;
      toast.classList.add('is-visible');
      if (state.toastTimer) {
        window.clearTimeout(state.toastTimer);
      }
      state.toastTimer = window.setTimeout(() => {
        toast.classList.remove('is-visible');
      }, 2400);
    }
  }

  async function copyText(text, triggerButton, labelAfterCopy) {
    const value = String(text || '').trim();
    if (!value) return;
    let ok = false;
    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      try {
        await navigator.clipboard.writeText(value);
        ok = true;
      } catch {
        ok = false;
      }
    }
    if (!ok) {
      try {
        const ta = document.createElement('textarea');
        ta.value = value;
        ta.setAttribute('readonly', '');
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        ok = document.execCommand('copy');
        document.body.removeChild(ta);
      } catch {
        ok = false;
      }
    }

    if (ok) {
      announce(labelAfterCopy || 'Copied prompt to clipboard.');
      if (triggerButton) {
        const prev = triggerButton.dataset.origLabel || triggerButton.textContent;
        triggerButton.dataset.origLabel = prev;
        triggerButton.textContent = 'Copied!';
        triggerButton.classList.add('is-copied');
        window.setTimeout(() => {
          triggerButton.textContent = prev;
          triggerButton.classList.remove('is-copied');
        }, 1600);
      }
    } else {
      announce('Unable to access clipboard — please copy the prompt manually.');
    }
  }

  function syncUrlFromState() {
    try {
      const url = new URL(window.location.href);
      if (state.query) {
        url.searchParams.set('q', state.query);
      } else {
        url.searchParams.delete('q');
      }
      if (state.category && state.category !== 'all') {
        url.searchParams.set('cat', state.category);
      } else {
        url.searchParams.delete('cat');
      }
      if (state.sortBy !== 'overallRank' || state.sortDir !== 'asc') {
        url.searchParams.set('sort', state.sortBy);
        url.searchParams.set('dir', state.sortDir);
      } else {
        url.searchParams.delete('sort');
        url.searchParams.delete('dir');
      }
      window.history.replaceState(null, '', url.pathname + url.search + url.hash);
    } catch {
      // Ignore history errors in sandboxed/file:// contexts.
    }
  }

  function readStateFromUrl() {
    try {
      const params = new URLSearchParams(window.location.search);
      const q = params.get('q');
      const cat = params.get('cat');
      const sort = params.get('sort');
      const dir = params.get('dir');
      if (typeof q === 'string') {
        state.query = q.trim();
      }
      if (cat && VALID_CATEGORIES.has(cat)) {
        state.category = cat;
      }
      if (sort && VALID_SORTS.has(sort)) {
        state.sortBy = sort;
      }
      if (dir === 'asc' || dir === 'desc') {
        state.sortDir = dir;
      }
    } catch {
      // Keep defaults.
    }
  }

  function matchesQuery(haystack, query) {
    if (!query) return true;
    const tokens = query.toLowerCase().split(/\s+/).filter(Boolean);
    const target = haystack.toLowerCase();
    return tokens.every((tok) => target.includes(tok));
  }

  function getFilteredSeasonal() {
    return state.seasonal.filter((item) => {
      if (
        state.category !== 'all' &&
        state.category !== 'seasonal' &&
        item.category !== state.category
      ) {
        return false;
      }
      const haystack = `${item.title} ${item.titleZh} ${item.seasonTag} ${item.category} ${item.modelHint} ${item.prompt}`;
      return matchesQuery(haystack, state.query);
    });
  }

  function getFilteredTrends() {
    if (state.category === 'seasonal') {
      return [];
    }
    const filtered = state.trends.filter((item) => {
      if (state.category !== 'all' && item.category !== state.category) {
        return false;
      }
      const haystack = `${item.overallRank} ${item.titleEn} ${item.titleZh} ${item.hashtag} ${item.category} ${item.descriptionEn} ${item.ctaLabel}`;
      return matchesQuery(haystack, state.query);
    });

    const dirMult = state.sortDir === 'asc' ? 1 : -1;
    filtered.sort((a, b) => {
      const av = Number(a[state.sortBy] || 0);
      const bv = Number(b[state.sortBy] || 0);
      if (av !== bv) return (av - bv) * dirMult;
      return a.overallRank - b.overallRank;
    });

    return filtered;
  }

  function sendPromptToLauncher(promptText, title) {
    const textarea = document.getElementById('launcher-prompt');
    const launchBtn = document.getElementById('launcher-submit');
    if (textarea) {
      textarea.value = promptText;
      textarea.focus();
      textarea.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
    if (launchBtn) {
      launchBtn.setAttribute('href', buildStudioPromptUrl(promptText));
    }
    announce(`Loaded "${title}" into Quick-Prompt Studio Launcher.`);
  }

  function renderSeasonal(items) {
    const grid = document.getElementById('seasonal-grid');
    const emptyEl = document.getElementById('seasonal-empty');
    const countEl = document.getElementById('seasonal-count');
    if (!grid) return;

    if (countEl) {
      countEl.textContent = `${items.length} of ${state.seasonal.length} editorial templates`;
    }

    grid.textContent = '';
    if (items.length === 0) {
      if (emptyEl) emptyEl.hidden = false;
      return;
    }
    if (emptyEl) emptyEl.hidden = true;

    const frag = document.createDocumentFragment();
    items.forEach((item) => {
      const card = document.createElement('article');
      card.className = 'prompt-card';
      card.dataset.id = item.id;
      card.dataset.category = item.category;

      const top = document.createElement('div');

      const meta = document.createElement('div');
      meta.className = 'prompt-card-meta';

      const seasonBadge = document.createElement('span');
      seasonBadge.className = `badge ${
        item.seasonVariant === 'ny2027' ? 'badge-ny2027' : 'badge-seasonal'
      }`;
      seasonBadge.textContent = item.seasonTag;
      meta.appendChild(seasonBadge);

      const catMeta = CATEGORY_META[item.category] || CATEGORY_META['dance-motion'];
      const catBadge = document.createElement('span');
      catBadge.className = `badge ${catMeta.badgeClass}`;
      catBadge.textContent = catMeta.label;
      meta.appendChild(catBadge);

      top.appendChild(meta);

      const h3 = document.createElement('h3');
      h3.textContent = item.title;
      top.appendChild(h3);

      if (item.titleZh || item.modelHint) {
        const sub = document.createElement('p');
        sub.className = 'prompt-zh';
        sub.textContent = [item.titleZh, item.modelHint].filter(Boolean).join(' · ');
        top.appendChild(sub);
      }

      const pre = document.createElement('p');
      pre.className = 'prompt-box';
      pre.textContent = item.prompt;
      top.appendChild(pre);

      card.appendChild(top);

      const actions = document.createElement('div');
      actions.className = 'prompt-card-actions';

      const copyBtn = document.createElement('button');
      copyBtn.type = 'button';
      copyBtn.className = 'btn-sm';
      copyBtn.textContent = 'Copy Prompt';
      copyBtn.addEventListener('click', () => {
        copyText(item.prompt, copyBtn, `Copied prompt for "${item.title}".`);
      });
      actions.appendChild(copyBtn);

      const customizeBtn = document.createElement('button');
      customizeBtn.type = 'button';
      customizeBtn.className = 'btn-sm';
      customizeBtn.textContent = 'Edit in Launcher';
      customizeBtn.addEventListener('click', () => {
        sendPromptToLauncher(item.prompt, item.title);
      });
      actions.appendChild(customizeBtn);

      const launchLink = document.createElement('a');
      launchLink.className = 'btn-sm btn-sm-primary';
      launchLink.href = buildStudioPromptUrl(item.prompt);
      launchLink.target = '_blank';
      launchLink.rel = 'noopener noreferrer';
      launchLink.textContent = 'Launch Studio →';
      actions.appendChild(launchLink);

      const effectLink = document.createElement('a');
      effectLink.className = 'btn-sm';
      effectLink.href = withUtm(item.workflowUrl, 'prompt_explorer', item.id);
      effectLink.target = '_blank';
      effectLink.rel = 'noopener noreferrer';
      effectLink.textContent = item.workflowLabel;
      actions.appendChild(effectLink);

      card.appendChild(actions);
      frag.appendChild(card);
    });

    grid.appendChild(frag);
  }

  function renderTrends(items) {
    const section = document.getElementById('dataset');
    const tbody = document.getElementById('trends-tbody');
    const emptyEl = document.getElementById('trends-empty');
    const countEl = document.getElementById('trends-count');
    const footerEl = document.getElementById('trends-table-footer');
    if (!tbody) return;

    if (section) {
      section.classList.toggle('section-hidden', state.category === 'seasonal');
    }

    if (countEl) {
      countEl.textContent = `Showing ${items.length} of ${state.trends.length} ranked clusters (Observed Nov 18, 2026)`;
    }

    if (footerEl) {
      footerEl.textContent = state.dataSourceLabel;
    }

    tbody.textContent = '';
    if (items.length === 0) {
      if (emptyEl) emptyEl.hidden = false;
      return;
    }
    if (emptyEl) emptyEl.hidden = true;

    const frag = document.createDocumentFragment();
    items.forEach((trend) => {
      const tr = document.createElement('tr');
      tr.dataset.trendId = trend.id;

      const tdRank = document.createElement('td');
      tdRank.className = 'mono';
      tdRank.textContent = `#${trend.overallRank}`;
      tr.appendChild(tdRank);

      const tdTitle = document.createElement('td');
      const strong = document.createElement('strong');
      strong.textContent = trend.titleEn;
      tdTitle.appendChild(strong);

      const sub = document.createElement('div');
      sub.className = 'sub';
      if (trend.titleZh) {
        sub.appendChild(document.createTextNode(`${trend.titleZh} · `));
      }
      const hashSpan = document.createElement('span');
      hashSpan.className = 'mono';
      hashSpan.textContent = trend.hashtag;
      sub.appendChild(hashSpan);
      tdTitle.appendChild(sub);
      tr.appendChild(tdTitle);

      const tdCat = document.createElement('td');
      const catMeta = CATEGORY_META[trend.category] || CATEGORY_META['photo-to-video'];
      const badge = document.createElement('span');
      badge.className = `badge ${catMeta.badgeClass}`;
      badge.textContent = catMeta.label;
      tdCat.appendChild(badge);
      tr.appendChild(tdCat);

      const tdDelta = document.createElement('td');
      tdDelta.className = 'num mono';
      tdDelta.textContent = `+${formatInt(trend.delta24h)}`;
      tr.appendChild(tdDelta);

      const tdViews = document.createElement('td');
      tdViews.className = 'num mono';
      tdViews.textContent = formatInt(trend.totalViews);
      tr.appendChild(tdViews);

      const tdCreators = document.createElement('td');
      tdCreators.className = 'num mono';
      tdCreators.textContent = formatInt(trend.creatorAccounts);
      tr.appendChild(tdCreators);

      const tdScore = document.createElement('td');
      tdScore.className = 'num mono';
      tdScore.textContent = formatInt(trend.momentumScore);
      tr.appendChild(tdScore);

      const tdActions = document.createElement('td');
      const actWrap = document.createElement('div');
      actWrap.className = 'row-actions';

      const studioPrompt = deriveTrendPrompt(trend);

      const copyBtn = document.createElement('button');
      copyBtn.type = 'button';
      copyBtn.className = 'btn-xs';
      copyBtn.textContent = 'Copy Prompt';
      copyBtn.addEventListener('click', () => {
        copyText(studioPrompt, copyBtn, `Copied studio prompt for #${trend.overallRank} ${trend.titleEn}.`);
      });
      actWrap.appendChild(copyBtn);

      const link = document.createElement('a');
      link.className = 'table-link';
      link.href = withUtm(trend.ctaUrl, 'trend_table', trend.id);
      link.target = '_blank';
      link.rel = 'noopener noreferrer';
      link.textContent = `${trend.ctaLabel} →`;
      actWrap.appendChild(link);

      tdActions.appendChild(actWrap);
      tr.appendChild(tdActions);

      frag.appendChild(tr);
    });

    tbody.appendChild(frag);
  }

  function updatePillCounts() {
    const counts = {
      all: state.trends.length + state.seasonal.length,
      seasonal: state.seasonal.length,
      'dance-motion': state.trends.filter((t) => t.category === 'dance-motion').length,
      'photo-to-video': state.trends.filter((t) => t.category === 'photo-to-video').length,
      'photo-restyle': state.trends.filter((t) => t.category === 'photo-restyle').length,
    };

    document.querySelectorAll('.pill[data-cat]').forEach((btn) => {
      const cat = btn.dataset.cat;
      btn.setAttribute('aria-pressed', String(cat === state.category));
      const countSpan = btn.querySelector('.pill-count');
      if (countSpan && Object.prototype.hasOwnProperty.call(counts, cat)) {
        countSpan.textContent = String(counts[cat]);
      }
    });
  }

  function updateSortIndicators() {
    document.querySelectorAll('th[data-sort-col]').forEach((th) => {
      const col = th.dataset.sortCol;
      const isActive = col === state.sortBy;
      th.setAttribute(
        'aria-sort',
        isActive ? (state.sortDir === 'asc' ? 'ascending' : 'descending') : 'none'
      );
      const btn = th.querySelector('.sort-btn');
      if (btn) {
        btn.dataset.active = String(isActive);
        const arrow = btn.querySelector('.sort-arrow');
        if (arrow) {
          arrow.textContent = isActive ? (state.sortDir === 'asc' ? '▲' : '▼') : '⇅';
        }
      }
    });
  }

  function renderAll() {
    const seasonalItems = getFilteredSeasonal();
    const trendItems = getFilteredTrends();
    renderSeasonal(seasonalItems);
    renderTrends(trendItems);
    updatePillCounts();
    updateSortIndicators();

    const clearBtn = document.getElementById('explorer-search-clear');
    if (clearBtn) {
      clearBtn.hidden = state.query.length === 0;
    }

    const statusText = document.getElementById('explorer-status-text');
    if (statusText) {
      if (state.category === 'seasonal') {
        statusText.textContent = `${seasonalItems.length} seasonal templates · ${state.dataSourceLabel}`;
      } else {
        statusText.textContent = `${trendItems.length} clusters + ${seasonalItems.length} seasonal templates · ${state.dataSourceLabel}`;
      }
    }
  }

  function bindEvents() {
    const searchInput = document.getElementById('explorer-search');
    const clearBtn = document.getElementById('explorer-search-clear');
    const shareBtn = document.getElementById('copy-filter-link');
    const resetBtn = document.getElementById('reset-filters');

    if (searchInput) {
      searchInput.value = state.query;
      searchInput.addEventListener('input', (e) => {
        state.query = e.target.value.trim();
        syncUrlFromState();
        renderAll();
      });
    }

    if (clearBtn && searchInput) {
      clearBtn.addEventListener('click', () => {
        state.query = '';
        searchInput.value = '';
        syncUrlFromState();
        renderAll();
        searchInput.focus();
      });
    }

    document.querySelectorAll('.pill[data-cat]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const cat = btn.dataset.cat;
        if (cat && VALID_CATEGORIES.has(cat)) {
          state.category = cat;
          syncUrlFromState();
          renderAll();
        }
      });
    });

    document.querySelectorAll('.sort-btn[data-sort]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const col = btn.dataset.sort;
        if (!col || !VALID_SORTS.has(col)) return;
        if (state.sortBy === col) {
          state.sortDir = state.sortDir === 'asc' ? 'desc' : 'asc';
        } else {
          state.sortBy = col;
          state.sortDir = col === 'overallRank' ? 'asc' : 'desc';
        }
        syncUrlFromState();
        renderAll();
      });
    });

    if (shareBtn) {
      shareBtn.addEventListener('click', () => {
        syncUrlFromState();
        copyText(window.location.href, shareBtn, 'Copied shareable filter URL to clipboard.');
      });
    }

    if (resetBtn) {
      resetBtn.addEventListener('click', () => {
        state.query = '';
        state.category = 'all';
        state.sortBy = 'overallRank';
        state.sortDir = 'asc';
        if (searchInput) searchInput.value = '';
        syncUrlFromState();
        renderAll();
        announce('Reset all search filters and sort order.');
      });
    }

    // Quick-Prompt Studio Launcher
    const launcherTextarea = document.getElementById('launcher-prompt');
    const launcherSubmit = document.getElementById('launcher-submit');
    const launcherCopy = document.getElementById('launcher-copy');

    if (launcherTextarea && launcherSubmit) {
      const updateLauncherHref = () => {
        launcherSubmit.setAttribute('href', buildStudioPromptUrl(launcherTextarea.value));
      };
      updateLauncherHref();
      launcherTextarea.addEventListener('input', updateLauncherHref);
    }

    if (launcherCopy && launcherTextarea) {
      launcherCopy.addEventListener('click', () => {
        copyText(launcherTextarea.value, launcherCopy, 'Copied custom launcher prompt.');
      });
    }
  }

  async function init() {
    state.seasonal = readSsrSeasonalFromDom();
    state.trends = readSsrTrendsFromDom();
    readStateFromUrl();
    bindEvents();
    renderAll();

    await loadProgressiveData();
    renderAll();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
