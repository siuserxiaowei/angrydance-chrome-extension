export const SUPPORTED_LOCALES = Object.freeze([
  'en',
  'zh_CN',
  'ja',
  'ko',
  'es',
  'pt_BR',
]);

export const LEGACY_LOCALE_STORAGE_KEY = 'angrydance_ext_locale';
export const MAX_RECENTS = 10;

const DB_NAME = 'angrydance_ext_state';
const DB_VERSION = 1;
const STORE_NAME = 'kv';

const KEY_LOCALE = 'locale';
const KEY_FAVORITES = 'favorites';
const KEY_RECENTS = 'recents';

/** @type {Promise<IDBDatabase> | null} */
let dbPromise = null;
const memoryFallback = new Map();

/**
 * Normalizes any raw locale string into one of the 6 supported extension locales.
 *
 * @param {unknown} raw
 * @returns {string}
 */
export function normalizeLocale(raw) {
  if (typeof raw !== 'string' || !raw.trim()) {
    return 'en';
  }
  const trimmed = raw.trim();
  if (SUPPORTED_LOCALES.includes(trimmed)) {
    return trimmed;
  }
  const low = trimmed.toLowerCase();
  if (low.startsWith('zh')) return 'zh_CN';
  if (low.startsWith('ja')) return 'ja';
  if (low.startsWith('ko')) return 'ko';
  if (low.startsWith('es')) return 'es';
  if (low.startsWith('pt')) return 'pt_BR';
  return 'en';
}

/**
 * Detects the best initial locale from Chrome i18n or navigator language.
 *
 * @returns {string}
 */
export function detectBrowserLocale() {
  try {
    if (
      typeof chrome !== 'undefined' &&
      chrome.i18n &&
      typeof chrome.i18n.getUILanguage === 'function'
    ) {
      return normalizeLocale(chrome.i18n.getUILanguage());
    }
  } catch {
    // Fall back to navigator.language.
  }

  if (typeof navigator !== 'undefined' && navigator.language) {
    return normalizeLocale(navigator.language);
  }

  return 'en';
}

/**
 * Returns true when running inside an incognito extension context.
 *
 * @returns {boolean}
 */
export function isIncognitoContext() {
  try {
    return Boolean(
      typeof chrome !== 'undefined' &&
        chrome.extension &&
        chrome.extension.inIncognitoContext === true
    );
  } catch {
    return false;
  }
}

/**
 * Opens (or returns cached) extension-origin IndexedDB instance.
 *
 * @returns {Promise<IDBDatabase | null>}
 */
function openDb() {
  if (typeof globalThis.indexedDB === 'undefined') {
    return Promise.resolve(null);
  }

  if (dbPromise) {
    return dbPromise;
  }

  dbPromise = new Promise((resolve) => {
    try {
      const request = globalThis.indexedDB.open(DB_NAME, DB_VERSION);

      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME);
        }
      };

      request.onsuccess = () => {
        const db = request.result;
        db.onversionchange = () => {
          db.close();
          dbPromise = null;
        };
        resolve(db);
      };

      request.onerror = () => {
        dbPromise = null;
        resolve(null);
      };

      request.onblocked = () => {
        dbPromise = null;
        resolve(null);
      };
    } catch {
      dbPromise = null;
      resolve(null);
    }
  });

  return dbPromise;
}

/**
 * Reads a key from IndexedDB (falling back to in-memory map if unavailable).
 *
 * @template T
 * @param {string} key
 * @returns {Promise<T | undefined>}
 */
async function readKv(key) {
  const db = await openDb();
  if (!db) {
    return memoryFallback.get(key);
  }

  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const req = store.get(key);
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(memoryFallback.get(key));
    } catch {
      resolve(memoryFallback.get(key));
    }
  });
}

/**
 * Writes a key/value pair into IndexedDB (and mirrors in memory fallback).
 *
 * @param {string} key
 * @param {unknown} value
 * @returns {Promise<void>}
 */
async function writeKv(key, value) {
  memoryFallback.set(key, value);
  const db = await openDb();
  if (!db) {
    return;
  }

  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      store.put(value, key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
      tx.onabort = () => resolve();
    } catch {
      resolve();
    }
  });
}

/**
 * Reads persisted locale from IndexedDB without browser fallback.
 *
 * @returns {Promise<string | null>}
 */
export async function getSavedLocale() {
  const saved = await readKv(KEY_LOCALE);
  if (typeof saved === 'string' && SUPPORTED_LOCALES.includes(saved)) {
    return saved;
  }
  return null;
}

/**
 * Resolves the active locale, migrating legacy `localStorage` `'angrydance_ext_locale'`
 * into shared IndexedDB on first popup run.
 *
 * @returns {Promise<string>}
 */
export async function initLocale() {
  const saved = await getSavedLocale();
  if (saved) {
    return saved;
  }

  // Migrate legacy v1.1.0 localStorage preference when running inside popup window.
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      const legacy = window.localStorage.getItem(LEGACY_LOCALE_STORAGE_KEY);
      if (legacy && SUPPORTED_LOCALES.includes(legacy)) {
        await writeKv(KEY_LOCALE, legacy);
        return legacy;
      }
    }
  } catch {
    // Ignore restricted localStorage access.
  }

  return detectBrowserLocale();
}

/**
 * Persists the user's preferred locale in shared IndexedDB (and mirrors to localStorage when available).
 *
 * @param {string} locale
 * @returns {Promise<string>}
 */
export async function setLocale(locale) {
  const normalized = normalizeLocale(locale);
  await writeKv(KEY_LOCALE, normalized);

  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(LEGACY_LOCALE_STORAGE_KEY, normalized);
    }
  } catch {
    // Ignore storage write errors in service worker or restricted contexts.
  }

  return normalized;
}

/**
 * Returns the deduplicated array of favorited template IDs.
 *
 * @returns {Promise<string[]>}
 */
export async function getFavorites() {
  const raw = await readKv(KEY_FAVORITES);
  if (!Array.isArray(raw)) {
    return [];
  }
  const seen = new Set();
  const clean = [];
  for (const item of raw) {
    if (typeof item === 'string' && item && !seen.has(item)) {
      seen.add(item);
      clean.push(item);
    }
  }
  return clean;
}

/**
 * Toggles a template ID in the favorites list and persists to IndexedDB.
 *
 * @param {string} id
 * @returns {Promise<{ favorites: string[], isFavorite: boolean }>}
 */
export async function toggleFavorite(id) {
  if (typeof id !== 'string' || !id) {
    const favorites = await getFavorites();
    return { favorites, isFavorite: false };
  }

  const current = await getFavorites();
  const exists = current.includes(id);
  const next = exists
    ? current.filter((item) => item !== id)
    : [id, ...current];

  await writeKv(KEY_FAVORITES, next);
  return { favorites: next, isFavorite: !exists };
}

/**
 * Returns up to 10 most recent launches `{ id, ts }` sorted newest-first.
 *
 * @returns {Promise<Array<{ id: string, ts: number }>>}
 */
export async function getRecents() {
  const raw = await readKv(KEY_RECENTS);
  if (!Array.isArray(raw)) {
    return [];
  }

  const seen = new Set();
  const clean = [];
  for (const entry of raw) {
    if (
      entry &&
      typeof entry.id === 'string' &&
      entry.id &&
      typeof entry.ts === 'number' &&
      Number.isFinite(entry.ts) &&
      !seen.has(entry.id)
    ) {
      seen.add(entry.id);
      clean.push({ id: entry.id, ts: entry.ts });
    }
  }

  clean.sort((a, b) => b.ts - a.ts);
  return clean.slice(0, MAX_RECENTS);
}

/**
 * Records a template/effect launch in recent history (max 10, newest-first).
 * Automatically skips writing when running in incognito mode.
 *
 * @param {string} id
 * @param {{ incognito?: boolean, now?: number }} [options]
 * @returns {Promise<Array<{ id: string, ts: number }>>}
 */
export async function recordRecent(id, options = {}) {
  const current = await getRecents();
  if (
    typeof id !== 'string' ||
    !id ||
    options.incognito === true ||
    isIncognitoContext()
  ) {
    return current;
  }

  const ts =
    typeof options.now === 'number' && Number.isFinite(options.now)
      ? options.now
      : Date.now();

  const next = [{ id, ts }, ...current.filter((entry) => entry.id !== id)].slice(
    0,
    MAX_RECENTS
  );

  await writeKv(KEY_RECENTS, next);
  return next;
}

/**
 * Clears all recent launch history from IndexedDB.
 *
 * @returns {Promise<Array<{ id: string, ts: number }>>}
 */
export async function clearRecents() {
  await writeKv(KEY_RECENTS, []);
  return [];
}

/**
 * Loads locale, favorites, and recents in a single call.
 *
 * @returns {Promise<{ locale: string, favorites: string[], recents: Array<{ id: string, ts: number }> }>}
 */
export async function loadAllState() {
  const [locale, favorites, recents] = await Promise.all([
    initLocale(),
    getFavorites(),
    getRecents(),
  ]);
  return { locale, favorites, recents };
}
