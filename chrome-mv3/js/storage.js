// Promise-based storage layer with chrome.storage.sync in extension contexts
// and localStorage fallback for standalone browser previews/tests.
//
// Keys and value formats stay compatible with legacy MyPass 1.x and v2.0.0:
//   - per-site options live in chrome.storage.sync (or localStorage fallback)
//   - salt lives in localStorage under SALT_KEY
//   - theme preference lives in localStorage under THEME_KEY
import { OPTIONS_KEY, SALT_KEY, THEME_KEY, DEFAULT_OPTIONS } from './config.js';

const INTERNAL_KEYS = new Set([OPTIONS_KEY, SALT_KEY, THEME_KEY]);

export function isInternalKey(key) {
  return INTERNAL_KEYS.has(key);
}

export const isExtension =
  typeof chrome !== 'undefined' &&
  typeof chrome.storage !== 'undefined' &&
  typeof chrome.storage.sync !== 'undefined';

function getLocalStore(override) {
  if (override) return override;
  return typeof localStorage !== 'undefined' ? localStorage : null;
}

function readLocal(store, key) {
  if (!store) return null;
  try {
    return store.getItem(key);
  } catch {
    return null;
  }
}

function writeLocal(store, key, value) {
  if (!store) return;
  store.setItem(key, value);
}

function removeLocal(store, key) {
  if (!store) return;
  store.removeItem(key);
}

export function createLocalStorageBackend(storeOverride) {
  const getStore = () => getLocalStore(storeOverride);

  return {
    getSalt() {
      return readLocal(getStore(), SALT_KEY);
    },

    setSalt(salt) {
      writeLocal(getStore(), SALT_KEY, salt);
    },

    async set(key, json) {
      writeLocal(getStore(), key, json);
    },

    async get(key) {
      return readLocal(getStore(), key);
    },

    async remove(key) {
      removeLocal(getStore(), key);
    },

    async allSites() {
      const store = getStore();
      if (!store) return [];
      const sites = [];
      for (let i = 0; i < store.length; i++) {
        const key = store.key(i);
        if (key !== null && !isInternalKey(key)) {
          sites.push(key);
        }
      }
      return sites.sort((a, b) => a.localeCompare(b));
    },

    async allEntries() {
      const store = getStore();
      const out = {};
      if (!store) return out;
      for (let i = 0; i < store.length; i++) {
        const key = store.key(i);
        if (key === null) continue;
        const value = store.getItem(key);
        if (value !== null) out[key] = value;
      }
      return out;
    },
  };
}

const ExtensionBackend = {
  getSalt() {
    return readLocal(getLocalStore(), SALT_KEY);
  },

  setSalt(salt) {
    writeLocal(getLocalStore(), SALT_KEY, salt);
  },

  set(key, json) {
    return new Promise((resolve, reject) => {
      chrome.storage.sync.set({ [key]: json }, () => {
        if (chrome.runtime.lastError) {
          reject(new Error(chrome.runtime.lastError.message));
        } else {
          resolve();
        }
      });
    });
  },

  get(key) {
    return new Promise((resolve, reject) => {
      chrome.storage.sync.get(key, (items) => {
        if (chrome.runtime.lastError) {
          reject(new Error(chrome.runtime.lastError.message));
        } else {
          const v = items && items[key];
          resolve(typeof v === 'string' ? v : null);
        }
      });
    });
  },

  remove(key) {
    return new Promise((resolve, reject) => {
      chrome.storage.sync.remove(key, () => {
        if (chrome.runtime.lastError) {
          reject(new Error(chrome.runtime.lastError.message));
        } else {
          resolve();
        }
      });
    });
  },

  allSites() {
    return new Promise((resolve, reject) => {
      chrome.storage.sync.get(null, (items) => {
        if (chrome.runtime.lastError) {
          reject(new Error(chrome.runtime.lastError.message));
        } else {
          const sites = Object.keys(items || {})
            .filter((k) => !isInternalKey(k))
            .sort((a, b) => a.localeCompare(b));
          resolve(sites);
        }
      });
    });
  },

  allEntries() {
    return new Promise((resolve, reject) => {
      chrome.storage.sync.get(null, (items) => {
        if (chrome.runtime.lastError) {
          reject(new Error(chrome.runtime.lastError.message));
        } else {
          resolve(items || {});
        }
      });
    });
  },
};

export function openStorage() {
  return isExtension ? ExtensionBackend : createLocalStorageBackend();
}

export const storage = openStorage();

function toFiniteNumber(value, fallback) {
  if (value === '' || value == null) return fallback;
  const n = Number(value);
  return Number.isFinite(n) ? n : fallback;
}

export function parseOptions(json, defaults = DEFAULT_OPTIONS) {
  const base = {
    nsym: toFiniteNumber(defaults.nsym, DEFAULT_OPTIONS.nsym),
    len: toFiniteNumber(defaults.len, DEFAULT_OPTIONS.len),
    gen: toFiniteNumber(defaults.gen, DEFAULT_OPTIONS.gen),
    hashes: toFiniteNumber(defaults.hashes, DEFAULT_OPTIONS.hashes),
  };
  if (typeof json !== 'string' || !json) return base;
  try {
    const parsed = JSON.parse(json);
    if (!parsed || typeof parsed !== 'object') return base;
    const out = {
      nsym: toFiniteNumber(parsed.nsym, base.nsym),
      len: toFiniteNumber(parsed.len, base.len),
      gen: toFiniteNumber(parsed.gen, base.gen),
      hashes: toFiniteNumber(parsed.hashes, base.hashes),
    };
    if (typeof parsed.uname === 'string' && parsed.uname !== '') {
      out.uname = parsed.uname;
    }
    return out;
  } catch {
    return base;
  }
}

export function serializeOptions(opt) {
  const payload = {
    nsym: toFiniteNumber(opt.nsym, DEFAULT_OPTIONS.nsym),
    len: toFiniteNumber(opt.len, DEFAULT_OPTIONS.len),
    gen: toFiniteNumber(opt.gen, DEFAULT_OPTIONS.gen),
    hashes: toFiniteNumber(opt.hashes, DEFAULT_OPTIONS.hashes),
  };
  if (typeof opt.uname === 'string' && opt.uname !== '') {
    payload.uname = opt.uname;
  }
  return JSON.stringify(payload);
}

export async function loadDefaultOptions(store = storage) {
  return parseOptions(await store.get(OPTIONS_KEY));
}

export async function saveDefaultOptions(opt, store = storage) {
  await store.set(OPTIONS_KEY, serializeOptions(opt));
}

export async function saveSiteOptions(site, opt, store = storage) {
  if (!site) return;
  await store.set(site, serializeOptions(opt));
}
