import { buildLaunchUrl, validatePublicImageUrl } from './lib/launch-url.js';
import {
  clearRecents,
  isIncognitoContext,
  loadAllState,
  normalizeLocale,
  recordRecent,
  setLocale,
  toggleFavorite,
} from './lib/state.js';

const SVG_NS = 'http://www.w3.org/2000/svg';

const HELPER_EFFECT_KEYS = Object.freeze({
  'angry-dance': 'ctxAngryDance',
  'christmas-dance-ai': 'ctxChristmasDance',
  'jingle-bell-rock-dance-ai': 'ctxJingleBellRock',
  'dog-dance-ai': 'ctxDogDance',
  'ai-hug-video': 'ctxAiHug',
  studio: 'ctxQuickStudio',
});

/** @type {Map<string, Record<string, { message: string }>>} */
const localeCache = new Map();

/** @type {{ locale: string, messages: Record<string, { message: string }>, catalog: any, favorites: string[], recents: Array<{ id: string, ts: number }>, activeTab: string, activeCategory: string, searchQuery: string, selectedHelperEffect: string }} */
const app = {
  locale: 'en',
  messages: {},
  catalog: null,
  favorites: [],
  recents: [],
  activeTab: 'studio',
  activeCategory: 'all',
  searchQuery: '',
  selectedHelperEffect: 'angry-dance',
};

let toastTimer = null;

/**
 * Resolves an extension-packaged asset URL safely.
 *
 * @param {string} relPath
 * @returns {string}
 */
function assetUrl(relPath) {
  if (
    typeof chrome !== 'undefined' &&
    chrome.runtime &&
    typeof chrome.runtime.getURL === 'function'
  ) {
    return chrome.runtime.getURL(relPath);
  }
  return `./${relPath}`;
}

/**
 * Loads `_locales/<locale>/messages.json` directly from packaged extension assets.
 *
 * @param {string} locale
 * @returns {Promise<Record<string, { message: string }>>}
 */
async function loadLocaleMessages(locale) {
  const safe = normalizeLocale(locale);
  if (localeCache.has(safe)) {
    return localeCache.get(safe) || {};
  }

  try {
    const res = await fetch(assetUrl(`_locales/${safe}/messages.json`));
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    localeCache.set(safe, data);
    return data;
  } catch {
    if (safe !== 'en') {
      return loadLocaleMessages('en');
    }
    return {};
  }
}

/**
 * Loads the offline template & tools catalog (`data/catalog.json`).
 *
 * @returns {Promise<any>}
 */
async function loadCatalog() {
  const res = await fetch(assetUrl('data/catalog.json'));
  if (!res.ok) {
    throw new Error(`Failed to load catalog: HTTP ${res.status}`);
  }
  return res.json();
}

/**
 * Looks up a message from the active locale bundle.
 *
 * @param {string} key
 * @param {string} [fallback]
 * @returns {string}
 */
function t(key, fallback = '') {
  const entry = app.messages && app.messages[key];
  if (entry && typeof entry.message === 'string') {
    return entry.message;
  }
  return fallback;
}

/**
 * Picks the localized text from a catalog map (`{ en, zh_CN, ja, ko, es, pt_BR }`).
 *
 * @param {Record<string, string> | undefined} map
 * @returns {string}
 */
function pickLocalized(map) {
  if (!map || typeof map !== 'object') return '';
  return map[app.locale] || map.en || '';
}

/**
 * Displays a brief accessible status toast at the bottom of the popup.
 *
 * @param {string} text
 */
function showToast(text) {
  const toastEl = document.getElementById('toast');
  if (!toastEl) return;
  toastEl.textContent = text;
  toastEl.hidden = false;
  toastEl.classList.add('is-visible');

  if (toastTimer) {
    clearTimeout(toastTimer);
  }
  toastTimer = setTimeout(() => {
    toastEl.classList.remove('is-visible');
    toastEl.hidden = true;
  }, 2200);
}

/**
 * Creates a crisp inline SVG icon via DOM APIs (zero innerHTML).
 *
 * @param {string} name
 * @returns {SVGSVGElement}
 */
function createIconSvg(name) {
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('viewBox', '0 0 20 20');
  svg.setAttribute('fill', 'none');
  svg.setAttribute('aria-hidden', 'true');

  const add = (tag, attrs) => {
    const node = document.createElementNS(SVG_NS, tag);
    for (const [k, v] of Object.entries(attrs)) {
      node.setAttribute(k, String(v));
    }
    svg.appendChild(node);
  };

  switch (name) {
    case 'paw':
      add('circle', { cx: 6.2, cy: 6.5, r: 1.7, fill: 'currentColor' });
      add('circle', { cx: 13.8, cy: 6.5, r: 1.7, fill: 'currentColor' });
      add('circle', { cx: 4, cy: 10.5, r: 1.4, fill: 'currentColor' });
      add('circle', { cx: 16, cy: 10.5, r: 1.4, fill: 'currentColor' });
      add('path', {
        d: 'M10 9.5C7.6 9.5 6 11.4 6 13.4C6 14.9 7.2 16 8.7 16H11.3C12.8 16 14 14.9 14 13.4C14 11.4 12.4 9.5 10 9.5Z',
        fill: 'currentColor',
      });
      break;
    case 'heart':
      add('path', {
        d: 'M10 16.2C10 16.2 3.8 12.3 3.8 7.8C3.8 5.8 5.4 4.3 7.3 4.3C8.5 4.3 9.5 4.9 10 5.8C10.5 4.9 11.5 4.3 12.7 4.3C14.6 4.3 16.2 5.8 16.2 7.8C16.2 12.3 10 16.2 10 16.2Z',
        fill: 'currentColor',
      });
      break;
    case 'music':
      add('path', {
        d: 'M8 14.8V5.2L15.5 3.8V13.2',
        stroke: 'currentColor',
        'stroke-width': 1.8,
        'stroke-linecap': 'round',
        'stroke-linejoin': 'round',
      });
      add('circle', { cx: 6.2, cy: 14.8, r: 2, fill: 'currentColor' });
      add('circle', { cx: 13.7, cy: 13.2, r: 2, fill: 'currentColor' });
      break;
    case 'bolt':
      add('path', {
        d: 'M11.2 2.8L5 11H10L8.8 17.2L15 9H10L11.2 2.8Z',
        fill: 'currentColor',
      });
      break;
    case 'film':
      add('rect', {
        x: 3,
        y: 4.5,
        width: 14,
        height: 11,
        rx: 2.4,
        stroke: 'currentColor',
        'stroke-width': 1.7,
      });
      add('path', {
        d: 'M8.5 7.8L12.8 10L8.5 12.2V7.8Z',
        fill: 'currentColor',
      });
      break;
    case 'frame':
      add('rect', {
        x: 3.2,
        y: 4.2,
        width: 13.6,
        height: 11.6,
        rx: 2.2,
        stroke: 'currentColor',
        'stroke-width': 1.7,
      });
      add('circle', { cx: 7.4, cy: 8.2, r: 1.3, fill: 'currentColor' });
      add('path', {
        d: 'M4.5 14L8.5 10.6L11.2 13L13.4 11.2L15.6 14',
        stroke: 'currentColor',
        'stroke-width': 1.6,
        'stroke-linecap': 'round',
        'stroke-linejoin': 'round',
      });
      break;
    case 'star':
      add('path', {
        d: 'M10 2.6L12.2 7.1L17.2 7.8L13.6 11.3L14.5 16.3L10 13.9L5.5 16.3L6.4 11.3L2.8 7.8L7.8 7.1L10 2.6Z',
        stroke: 'currentColor',
        'stroke-width': 1.6,
        'stroke-linejoin': 'round',
        fill: 'var(--star-fill, none)',
      });
      break;
    case 'sparkle':
    default:
      add('path', {
        d: 'M10 2.8L11.8 8.2L17.2 10L11.8 11.8L10 17.2L8.2 11.8L2.8 10L8.2 8.2L10 2.8Z',
        fill: 'currentColor',
      });
      break;
  }

  return svg;
}

/**
 * Opens an already-resolved external URL in a new Chrome tab (or window fallback).
 *
 * @param {string} resolvedUrl
 */
function openResolvedUrl(resolvedUrl) {
  if (
    typeof chrome !== 'undefined' &&
    chrome.tabs &&
    typeof chrome.tabs.create === 'function'
  ) {
    chrome.tabs.create({ url: resolvedUrl });
    window.close();
  } else {
    window.open(resolvedUrl, '_blank', 'noopener,noreferrer');
  }
}

/**
 * Attaches click behavior to a launch anchor while keeping its real `href` intact
 * for middle-click, Ctrl/Cmd+click, and copy-link.
 *
 * @param {HTMLAnchorElement} anchor
 * @param {string} [trackId]
 */
function bindLaunchAnchor(anchor, trackId) {
  anchor.addEventListener('click', (event) => {
    const isModifiedClick =
      event.metaKey || event.ctrlKey || event.shiftKey || event.button !== 0;

    if (trackId) {
      void recordRecent(trackId).then((next) => {
        app.recents = next;
      });
    }

    if (isModifiedClick) {
      return;
    }

    event.preventDefault();
    const href = anchor.href;
    if (href) {
      openResolvedUrl(href);
    }
  });
}

/**
 * Applies static `[data-i18n]`, `[data-i18n-placeholder]`, `[data-i18n-aria]` strings
 * and updates all static `[data-site-link]` resolved `href`s for the active locale.
 */
function applyStaticTranslationsAndLinks() {
  document.documentElement.lang = t('langAttr', 'en');

  document.querySelectorAll('[data-i18n]').forEach((el) => {
    const key = el.getAttribute('data-i18n');
    const val = key ? t(key) : '';
    if (val) {
      el.textContent = val;
    }
  });

  document.querySelectorAll('[data-i18n-placeholder]').forEach((el) => {
    const key = el.getAttribute('data-i18n-placeholder');
    const val = key ? t(key) : '';
    if (val) {
      el.setAttribute('placeholder', val);
    }
  });

  document.querySelectorAll('[data-i18n-aria]').forEach((el) => {
    const key = el.getAttribute('data-i18n-aria');
    const val = key ? t(key) : '';
    if (val) {
      el.setAttribute('aria-label', val);
    }
  });

  document.querySelectorAll('a[data-site-link]').forEach((anchor) => {
    const path = anchor.getAttribute('data-path') || '/';
    const surface = anchor.getAttribute('data-surface') || 'popup';
    anchor.setAttribute(
      'href',
      buildLaunchUrl({
        path,
        locale: app.locale,
        surface,
      })
    );
  });

  const langSelect = document.getElementById('lang-select');
  if (langSelect && langSelect.value !== app.locale) {
    langSelect.value = app.locale;
  }

  const errorEl = document.getElementById('helper-error');
  if (errorEl && !errorEl.hidden) {
    errorEl.textContent = t('quickImageInvalid');
  }
}

/**
 * Renders the 6 featured seasonal & viral effect cards on the Studio tab.
 */
function renderStudioFeaturedCards() {
  const container = document.getElementById('featured-effects-grid');
  if (!container || !app.catalog) return;

  container.textContent = '';
  const featured = app.catalog.templates.filter((item) => item.featured);

  for (const item of featured) {
    const card = document.createElement('a');
    card.className = 'launch-card lift';
    card.target = '_blank';
    card.rel = 'noopener noreferrer';
    card.href = buildLaunchUrl({
      effectId: item.effectId,
      path: item.path,
      locale: app.locale,
      surface: 'popup_studio',
      content: item.id,
    });

    const top = document.createElement('div');
    top.className = 'card-top';

    const iconWrap = document.createElement('span');
    iconWrap.className = `card-icon swatch-${item.swatch || 'butter'}`;
    iconWrap.setAttribute('aria-hidden', 'true');
    iconWrap.appendChild(createIconSvg(item.icon || 'sparkle'));

    const tag = document.createElement('span');
    tag.className = `tag tag-${item.swatch || 'butter'}`;
    tag.textContent = item.badge || 'HOT';

    top.appendChild(iconWrap);
    top.appendChild(tag);

    const title = document.createElement('h2');
    title.className = 'card-title';
    title.textContent = pickLocalized(item.title);

    const desc = document.createElement('p');
    desc.className = 'card-desc';
    desc.textContent = pickLocalized(item.desc);

    card.appendChild(top);
    card.appendChild(title);
    card.appendChild(desc);

    bindLaunchAnchor(card, item.id);
    container.appendChild(card);
  }
}

/**
 * Renders the Effect Selector dropdown inside the Image URL Quick-Launch Helper.
 */
function renderHelperEffectSelector() {
  const select = document.getElementById('helper-effect-select');
  if (!select || !app.catalog) return;

  const previous = app.selectedHelperEffect;
  select.textContent = '';

  const effectIds = Array.isArray(app.catalog.helperEffects)
    ? app.catalog.helperEffects
    : Object.keys(HELPER_EFFECT_KEYS);

  for (const effectId of effectIds) {
    const option = document.createElement('option');
    option.value = effectId;
    const msgKey = HELPER_EFFECT_KEYS[effectId];
    option.textContent = msgKey ? t(msgKey, effectId) : effectId;
    select.appendChild(option);
  }

  select.value = effectIds.includes(previous) ? previous : effectIds[0];
  app.selectedHelperEffect = select.value;
}

/**
 * Copies a prompt via Clipboard API, falling back to an inline selectable textarea
 * if clipboard permission is blocked.
 *
 * @param {string} promptText
 * @param {HTMLElement} cardEl
 */
async function copyPromptWithFallback(promptText, cardEl) {
  try {
    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      await navigator.clipboard.writeText(promptText);
      showToast(t('toastCopied', 'TikTok prompt copied!'));
      return;
    }
    throw new Error('Clipboard API unavailable');
  } catch {
    // Provide accessible selectable fallback right inside the card.
    const existing = cardEl.querySelector('.copy-fallback-wrap');
    if (existing) {
      const ta = existing.querySelector('textarea');
      if (ta) {
        ta.focus();
        ta.select();
      }
      return;
    }

    const wrap = document.createElement('div');
    wrap.className = 'copy-fallback-wrap';

    const hint = document.createElement('p');
    hint.className = 'copy-fallback-hint';
    hint.textContent = t(
      'copyFallbackHint',
      'Clipboard blocked — press Ctrl/Cmd+C to copy:'
    );

    const ta = document.createElement('textarea');
    ta.className = 'copy-fallback-input';
    ta.rows = 2;
    ta.readOnly = true;
    ta.value = promptText;
    ta.setAttribute('aria-label', t('btnCopyPrompt', 'Copy Prompt'));

    wrap.appendChild(hint);
    wrap.appendChild(ta);
    cardEl.appendChild(wrap);
    ta.focus();
    ta.select();
  }
}

/**
 * Filters offline templates based on active category pill + search query.
 *
 * @returns {any[]}
 */
function getFilteredTemplates() {
  if (!app.catalog || !Array.isArray(app.catalog.templates)) {
    return [];
  }

  const templates = app.catalog.templates;
  const byId = new Map(templates.map((item) => [item.id, item]));
  let list;

  if (app.activeCategory === 'saved') {
    list = templates.filter((item) => app.favorites.includes(item.id));
  } else if (app.activeCategory === 'recent') {
    list = app.recents
      .map((entry) => byId.get(entry.id))
      .filter(Boolean);
  } else if (app.activeCategory === 'all') {
    list = templates;
  } else {
    list = templates.filter(
      (item) =>
        Array.isArray(item.categories) &&
        item.categories.includes(app.activeCategory)
    );
  }

  const q = app.searchQuery.trim().toLowerCase();
  if (!q) {
    return list;
  }

  return list.filter((item) => {
    const haystack = [
      item.id,
      item.hashtag,
      item.prompt,
      ...(Array.isArray(item.keywords) ? item.keywords : []),
      ...Object.values(item.title || {}),
      ...Object.values(item.desc || {}),
    ]
      .join(' ')
      .toLowerCase();
    return haystack.includes(q);
  });
}

/**
 * Renders the Trends & Prompts searchable list, meta notices, and empty states.
 */
function renderTrendsList() {
  const listEl = document.getElementById('trends-list');
  const emptyEl = document.getElementById('trends-empty');
  const metaRow = document.getElementById('trends-meta-row');
  const incognitoNote = document.getElementById('incognito-notice');
  const clearRecentsBtn = document.getElementById('clear-recents-btn');

  if (!listEl || !emptyEl) return;

  const isRecentTab = app.activeCategory === 'recent';
  const incognito = isIncognitoContext();

  if (metaRow && incognitoNote && clearRecentsBtn) {
    const showIncognito = isRecentTab && incognito;
    const showClear = isRecentTab && app.recents.length > 0;
    incognitoNote.hidden = !showIncognito;
    clearRecentsBtn.hidden = !showClear;
    metaRow.hidden = !showIncognito && !showClear;
  }

  const items = getFilteredTemplates();
  listEl.textContent = '';

  if (items.length === 0) {
    emptyEl.hidden = false;
    if (app.searchQuery.trim()) {
      emptyEl.textContent = t('emptySearch');
    } else if (app.activeCategory === 'saved') {
      emptyEl.textContent = t('emptySaved');
    } else if (app.activeCategory === 'recent') {
      emptyEl.textContent = t('emptyRecent');
    } else {
      emptyEl.textContent = t('emptySearch');
    }
    return;
  }

  emptyEl.hidden = true;

  for (const item of items) {
    const isFav = app.favorites.includes(item.id);
    const card = document.createElement('article');
    card.className = 'trend-card';

    const header = document.createElement('div');
    header.className = 'trend-head';

    const badges = document.createElement('div');
    badges.className = 'trend-badges';

    const tag = document.createElement('span');
    tag.className = `tag tag-${item.swatch || 'butter'}`;
    tag.textContent = item.badge || 'HOT';

    const hash = document.createElement('span');
    hash.className = 'trend-hashtag';
    hash.textContent = item.hashtag || '';

    badges.appendChild(tag);
    badges.appendChild(hash);

    const favBtn = document.createElement('button');
    favBtn.type = 'button';
    favBtn.className = `fav-btn${isFav ? ' is-fav' : ''}`;
    favBtn.setAttribute('aria-pressed', String(isFav));
    favBtn.setAttribute(
      'aria-label',
      isFav ? t('ariaFavoriteRemove') : t('ariaFavoriteAdd')
    );
    favBtn.appendChild(createIconSvg('star'));
    favBtn.addEventListener('click', () => {
      void toggleFavorite(item.id).then(({ favorites }) => {
        app.favorites = favorites;
        renderTrendsList();
      });
    });

    header.appendChild(badges);
    header.appendChild(favBtn);

    const title = document.createElement('h3');
    title.className = 'trend-title';
    title.textContent = pickLocalized(item.title);

    const desc = document.createElement('p');
    desc.className = 'trend-desc';
    desc.textContent = pickLocalized(item.desc);

    const promptBox = document.createElement('p');
    promptBox.className = 'prompt-snippet';
    promptBox.textContent = item.prompt || '';

    const actions = document.createElement('div');
    actions.className = 'trend-actions';

    const copyBtn = document.createElement('button');
    copyBtn.type = 'button';
    copyBtn.className = 'action-btn action-secondary';
    copyBtn.textContent = t('btnCopyPrompt', 'Copy Prompt');
    copyBtn.addEventListener('click', () => {
      void copyPromptWithFallback(item.prompt || '', card);
    });

    const launchLink = document.createElement('a');
    launchLink.className = 'action-btn action-primary';
    launchLink.target = '_blank';
    launchLink.rel = 'noopener noreferrer';
    launchLink.textContent = t('btnLaunchStudio', 'Launch Studio');
    launchLink.href = buildLaunchUrl({
      path: '/',
      effectId: item.effectId,
      prompt: item.prompt,
      locale: app.locale,
      surface: 'popup_trends',
      content: item.id,
    });
    bindLaunchAnchor(launchLink, item.id);

    actions.appendChild(copyBtn);
    actions.appendChild(launchLink);

    card.appendChild(header);
    card.appendChild(title);
    card.appendChild(desc);
    card.appendChild(promptBox);
    card.appendChild(actions);

    listEl.appendChild(card);
  }
}

/**
 * Renders the 4 free $0 microtools + Earn + Invite (+60) + Extension Docs cards.
 */
function renderFreeToolsTab() {
  const toolsEl = document.getElementById('free-tools-list');
  const growthEl = document.getElementById('growth-links-grid');
  const docsSlot = document.getElementById('docs-link-slot');

  if (!toolsEl || !growthEl || !docsSlot || !app.catalog) return;

  toolsEl.textContent = '';
  for (const tool of app.catalog.freeTools || []) {
    const link = document.createElement('a');
    link.className = 'tool-card lift';
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    link.href = buildLaunchUrl({
      path: tool.path,
      locale: app.locale,
      surface: 'popup_tools',
      content: tool.id,
    });

    const icon = document.createElement('span');
    icon.className = `card-icon swatch-${tool.swatch || 'sky'}`;
    icon.setAttribute('aria-hidden', 'true');
    icon.appendChild(createIconSvg(tool.icon || 'frame'));

    const body = document.createElement('div');
    body.className = 'tool-body';

    const row = document.createElement('div');
    row.className = 'tool-title-row';

    const title = document.createElement('h2');
    title.className = 'card-title';
    title.textContent = pickLocalized(tool.title);

    const badge = document.createElement('span');
    badge.className = `tag tag-${tool.swatch || 'sage'}`;
    badge.textContent = tool.badge || '$0';

    row.appendChild(title);
    row.appendChild(badge);

    const desc = document.createElement('p');
    desc.className = 'card-desc';
    desc.textContent = pickLocalized(tool.desc);

    body.appendChild(row);
    body.appendChild(desc);

    const cta = document.createElement('span');
    cta.className = 'tool-open-pill';
    cta.textContent = `${t('toolsOpenCta', 'Open')} →`;

    link.appendChild(icon);
    link.appendChild(body);
    link.appendChild(cta);

    bindLaunchAnchor(link);
    toolsEl.appendChild(link);
  }

  growthEl.textContent = '';
  docsSlot.textContent = '';

  for (const item of app.catalog.growthLinks || []) {
    const link = document.createElement('a');
    link.className = item.external ? 'docs-card lift' : 'launch-card lift';
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    link.href = item.external
      ? item.path
      : buildLaunchUrl({
          path: item.path,
          locale: app.locale,
          surface: 'popup_tools',
          content: item.id,
        });

    const top = document.createElement('div');
    top.className = 'card-top';

    const title = document.createElement('h3');
    title.className = 'card-title';
    title.textContent = pickLocalized(item.title);

    const badge = document.createElement('span');
    badge.className = `tag tag-${item.swatch || 'butter'}`;
    badge.textContent = item.badge || 'FREE';

    top.appendChild(title);
    top.appendChild(badge);

    const desc = document.createElement('p');
    desc.className = 'card-desc';
    desc.textContent = pickLocalized(item.desc);

    link.appendChild(top);
    link.appendChild(desc);
    bindLaunchAnchor(link);

    if (item.external) {
      docsSlot.appendChild(link);
    } else {
      growthEl.appendChild(link);
    }
  }
}

/**
 * Re-renders all locale-dependent UI sections.
 */
function renderAll() {
  applyStaticTranslationsAndLinks();
  renderStudioFeaturedCards();
  renderHelperEffectSelector();
  renderTrendsList();
  renderFreeToolsTab();
}

/**
 * Switches the active workspace tab and updates ARIA selection states.
 *
 * @param {string} tabId
 * @param {{ focusTab?: boolean }} [options]
 */
function switchTab(tabId, options = {}) {
  app.activeTab = tabId;
  const tabs = Array.from(document.querySelectorAll('.tab-btn[role="tab"]'));
  const panels = Array.from(
    document.querySelectorAll('.tab-panel[role="tabpanel"]')
  );

  for (const btn of tabs) {
    const selected = btn.getAttribute('data-tab') === tabId;
    btn.classList.toggle('is-active', selected);
    btn.setAttribute('aria-selected', String(selected));
    btn.setAttribute('tabindex', selected ? '0' : '-1');
    if (selected && options.focusTab) {
      btn.focus();
    }
  }

  for (const panel of panels) {
    panel.hidden = panel.id !== `panel-${tabId}`;
  }

  if (tabId === 'trends') {
    renderTrendsList();
  }
}

/**
 * Wires up all interactive controls (language switcher, tabs, URL helper, search, filters).
 */
function bindEvents() {
  // Static site links (brand, hero, footer).
  document.querySelectorAll('a[data-site-link]').forEach((anchor) => {
    bindLaunchAnchor(anchor);
  });

  // 6-locale language switcher (updates popup copy, hrefs, AND context menu labels).
  const langSelect = document.getElementById('lang-select');
  if (langSelect) {
    langSelect.addEventListener('change', (event) => {
      const target = event.target;
      const nextLocale = normalizeLocale(target && target.value);
      void (async () => {
        app.locale = await setLocale(nextLocale);
        app.messages = await loadLocaleMessages(app.locale);
        renderAll();

        // Notify background service worker to rebuild right-click context menu labels.
        try {
          if (
            typeof chrome !== 'undefined' &&
            chrome.runtime &&
            typeof chrome.runtime.sendMessage === 'function'
          ) {
            chrome.runtime.sendMessage(
              { type: 'LOCALE_CHANGED', locale: app.locale },
              () => {
                void chrome.runtime.lastError;
              }
            );
          }
        } catch {
          // Ignore when background worker is unavailable in standalone preview.
        }
      })();
    });
  }

  // Accessible tab bar (click + Left/Right/Home/End keyboard support).
  const tabButtons = Array.from(
    document.querySelectorAll('.tab-btn[role="tab"]')
  );
  tabButtons.forEach((btn, idx) => {
    btn.addEventListener('click', () => {
      const next = btn.getAttribute('data-tab');
      if (next) switchTab(next);
    });

    btn.addEventListener('keydown', (event) => {
      let nextIdx = -1;
      if (event.key === 'ArrowRight') {
        nextIdx = (idx + 1) % tabButtons.length;
      } else if (event.key === 'ArrowLeft') {
        nextIdx = (idx - 1 + tabButtons.length) % tabButtons.length;
      } else if (event.key === 'Home') {
        nextIdx = 0;
      } else if (event.key === 'End') {
        nextIdx = tabButtons.length - 1;
      }

      if (nextIdx >= 0) {
        event.preventDefault();
        const nextTab = tabButtons[nextIdx].getAttribute('data-tab');
        if (nextTab) switchTab(nextTab, { focusTab: true });
      }
    });
  });

  // Studio Image URL Helper with Effect Selector.
  const effectSelect = document.getElementById('helper-effect-select');
  if (effectSelect) {
    effectSelect.addEventListener('change', (event) => {
      app.selectedHelperEffect = event.target.value || 'angry-dance';
    });
  }

  const form = document.getElementById('quick-image-form');
  const urlInput = document.getElementById('image-url-input');
  const errorEl = document.getElementById('helper-error');

  if (form && urlInput && errorEl) {
    urlInput.addEventListener('input', () => {
      if (!errorEl.hidden) {
        errorEl.hidden = true;
      }
    });

    form.addEventListener('submit', (event) => {
      event.preventDefault();
      const validUrl = validatePublicImageUrl(urlInput.value);
      if (!validUrl) {
        errorEl.textContent = t('quickImageInvalid');
        errorEl.hidden = false;
        urlInput.focus();
        return;
      }

      errorEl.hidden = true;
      const chosenEffect =
        (effectSelect && effectSelect.value) || app.selectedHelperEffect;
      const targetUrl = buildLaunchUrl({
        effectId: chosenEffect,
        locale: app.locale,
        surface: 'popup_helper',
        imageUrl: validUrl,
        content: chosenEffect,
      });

      if (chosenEffect && chosenEffect !== 'studio') {
        void recordRecent(chosenEffect).then((next) => {
          app.recents = next;
        });
      }

      openResolvedUrl(targetUrl);
    });
  }

  // Trends & Prompts instant search + clear button.
  const searchInput = document.getElementById('trends-search');
  const clearSearchBtn = document.getElementById('trends-search-clear');

  if (searchInput && clearSearchBtn) {
    searchInput.addEventListener('input', () => {
      app.searchQuery = searchInput.value;
      clearSearchBtn.hidden = !app.searchQuery;
      renderTrendsList();
    });

    clearSearchBtn.addEventListener('click', () => {
      app.searchQuery = '';
      searchInput.value = '';
      clearSearchBtn.hidden = true;
      searchInput.focus();
      renderTrendsList();
    });
  }

  // Trends category pills.
  document.querySelectorAll('#category-pills .cat-pill').forEach((pill) => {
    pill.addEventListener('click', () => {
      const cat = pill.getAttribute('data-category') || 'all';
      app.activeCategory = cat;

      document.querySelectorAll('#category-pills .cat-pill').forEach((el) => {
        const active = el === pill;
        el.classList.toggle('is-active', active);
        el.setAttribute('aria-pressed', String(active));
      });

      renderTrendsList();
    });
  });

  // Clear recent history button.
  const clearRecentsBtn = document.getElementById('clear-recents-btn');
  if (clearRecentsBtn) {
    clearRecentsBtn.addEventListener('click', () => {
      void clearRecents().then((next) => {
        app.recents = next;
        renderTrendsList();
        showToast(t('toastRecentsCleared', 'Recent history cleared.'));
      });
    });
  }
}

async function init() {
  const [state, catalog] = await Promise.all([loadAllState(), loadCatalog()]);
  app.locale = state.locale;
  app.favorites = state.favorites;
  app.recents = state.recents;
  app.catalog = catalog;
  app.messages = await loadLocaleMessages(app.locale);

  renderAll();
  bindEvents();
}

document.addEventListener('DOMContentLoaded', () => {
  void init();
});
