import { buildLaunchUrl } from './lib/launch-url.js';
import {
  detectBrowserLocale,
  getSavedLocale,
  normalizeLocale,
  recordRecent,
} from './lib/state.js';

const PARENT_MENU_ID = 'angrydance-image-parent';
const CHILD_MENU_PREFIX = 'angrydance-effect:';

const CONTEXT_MENU_EFFECTS = Object.freeze([
  {
    id: 'angry-dance',
    titleKey: 'ctxAngryDance',
    fallback: 'Angry Dance AI',
  },
  {
    id: 'christmas-dance-ai',
    titleKey: 'ctxChristmasDance',
    fallback: 'AI Christmas Dance',
  },
  {
    id: 'jingle-bell-rock-dance-ai',
    titleKey: 'ctxJingleBellRock',
    fallback: 'Jingle Bell Rock Dance',
  },
  {
    id: 'dog-dance-ai',
    titleKey: 'ctxDogDance',
    fallback: 'Dog & Pet Dance AI',
  },
  {
    id: 'ai-hug-video',
    titleKey: 'ctxAiHug',
    fallback: 'AI Hug Video',
  },
  {
    id: 'studio',
    titleKey: 'ctxQuickStudio',
    fallback: 'Quick Studio',
  },
]);

const VALID_MENU_EFFECT_IDS = new Set(
  CONTEXT_MENU_EFFECTS.map((item) => item.id)
);

/** @type {Map<string, Record<string, { message: string }>>} */
const localeBundleCache = new Map();

/** @type {Promise<void>} */
let menuRebuildQueue = Promise.resolve();

/**
 * Loads the packaged `_locales/<locale>/messages.json` bundle (single source of truth).
 *
 * @param {string} locale
 * @returns {Promise<Record<string, { message: string }> | null>}
 */
async function loadLocaleBundle(locale) {
  const safeLocale = normalizeLocale(locale);
  if (localeBundleCache.has(safeLocale)) {
    return localeBundleCache.get(safeLocale) || null;
  }

  try {
    const url = chrome.runtime.getURL(`_locales/${safeLocale}/messages.json`);
    const response = await fetch(url);
    if (!response.ok) {
      throw new Error(`HTTP ${response.status}`);
    }
    const json = await response.json();
    localeBundleCache.set(safeLocale, json);
    return json;
  } catch {
    if (safeLocale !== 'en') {
      return loadLocaleBundle('en');
    }
    return null;
  }
}

/**
 * Resolves a localized string from the loaded bundle, falling back to `chrome.i18n`
 * and finally the English default.
 *
 * @param {Record<string, { message: string }> | null} bundle
 * @param {string} key
 * @param {string} fallback
 * @returns {string}
 */
function resolveMessage(bundle, key, fallback) {
  const fromBundle = bundle && bundle[key] && bundle[key].message;
  if (typeof fromBundle === 'string' && fromBundle.trim()) {
    return fromBundle;
  }

  try {
    const fromChrome =
      chrome.i18n && typeof chrome.i18n.getMessage === 'function'
        ? chrome.i18n.getMessage(key)
        : '';
    if (fromChrome) {
      return fromChrome;
    }
  } catch {
    // Ignore chrome.i18n access issues.
  }

  return fallback;
}

/**
 * Promisified wrapper for `chrome.contextMenus.removeAll`.
 *
 * @returns {Promise<void>}
 */
function removeAllMenus() {
  return new Promise((resolve) => {
    chrome.contextMenus.removeAll(() => {
      void chrome.runtime.lastError;
      resolve();
    });
  });
}

/**
 * Promisified wrapper for `chrome.contextMenus.create`.
 *
 * @param {chrome.contextMenus.CreateProperties} props
 * @returns {Promise<void>}
 */
function createMenuItem(props) {
  return new Promise((resolve) => {
    chrome.contextMenus.create(props, () => {
      void chrome.runtime.lastError;
      resolve();
    });
  });
}

/**
 * Rebuilds the cascading 1-parent + 6-child right-click context menu idempotently
 * using a serialized queue to guarantee zero duplicate entries.
 *
 * @param {string} [explicitLocale]
 * @returns {Promise<void>}
 */
function rebuildContextMenus(explicitLocale) {
  menuRebuildQueue = menuRebuildQueue
    .catch(() => undefined)
    .then(async () => {
      const locale = explicitLocale
        ? normalizeLocale(explicitLocale)
        : (await getSavedLocale()) || detectBrowserLocale();

      const bundle = await loadLocaleBundle(locale);
      const parentTitle = resolveMessage(
        bundle,
        'contextMenuTitle',
        'Animate with Angry Dance AI'
      );

      await removeAllMenus();
      await createMenuItem({
        id: PARENT_MENU_ID,
        title: parentTitle,
        contexts: ['image'],
      });

      for (const effect of CONTEXT_MENU_EFFECTS) {
        const title = resolveMessage(bundle, effect.titleKey, effect.fallback);
        await createMenuItem({
          id: `${CHILD_MENU_PREFIX}${effect.id}`,
          parentId: PARENT_MENU_ID,
          title,
          contexts: ['image'],
        });
      }
    });

  return menuRebuildQueue;
}

chrome.runtime.onInstalled.addListener(() => {
  void rebuildContextMenus();
});

chrome.runtime.onStartup.addListener(() => {
  void rebuildContextMenus();
});

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (message && message.type === 'LOCALE_CHANGED') {
    rebuildContextMenus(message.locale)
      .then(() => sendResponse({ ok: true }))
      .catch((err) => sendResponse({ ok: false, error: String(err) }));
    return true;
  }
  return false;
});

chrome.contextMenus.onClicked.addListener((info, tab) => {
  const menuId = String(info.menuItemId || '');
  if (!menuId.startsWith(CHILD_MENU_PREFIX)) {
    return;
  }

  const effectId = menuId.slice(CHILD_MENU_PREFIX.length);
  if (!VALID_MENU_EFFECT_IDS.has(effectId)) {
    return;
  }

  void (async () => {
    const locale = (await getSavedLocale()) || detectBrowserLocale();
    const targetUrl = buildLaunchUrl({
      effectId,
      locale,
      surface: 'context_menu',
      imageUrl: info.srcUrl,
      content: effectId,
    });

    if (effectId !== 'studio') {
      await recordRecent(effectId, {
        incognito: Boolean(tab && tab.incognito),
      });
    }

    chrome.tabs.create({ url: targetUrl });
  })();
});
