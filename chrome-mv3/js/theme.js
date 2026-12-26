// Theme preference: 'auto' (follow system) | 'light' | 'dark'.
// Persisted in localStorage under THEME_KEY and synchronized across open tabs.
import { THEME_KEY } from './config.js';

export const THEME_CHOICES = ['auto', 'light', 'dark'];
export const THEME_LABELS = {
  auto: 'System',
  light: 'Light',
  dark: 'Dark',
};

let storageListenerAttached = false;

function normalizeTheme(value) {
  return value === 'light' || value === 'dark' || value === 'auto' ? value : 'auto';
}

export function getStoredTheme() {
  try {
    return normalizeTheme(localStorage.getItem(THEME_KEY));
  } catch {
    return 'auto';
  }
}

export function applyTheme(choice) {
  const normalized = normalizeTheme(choice);
  const root = document.documentElement;
  if (normalized === 'auto') {
    root.removeAttribute('data-theme');
  } else {
    root.setAttribute('data-theme', normalized);
  }
}

export function setTheme(choice) {
  const normalized = normalizeTheme(choice);
  applyTheme(normalized);
  try {
    localStorage.setItem(THEME_KEY, normalized);
  } catch {
    // Ignore storage quota/privacy mode failures; theme is still applied.
  }
  return normalized;
}

export function initTheme() {
  applyTheme(getStoredTheme());
  if (!storageListenerAttached && typeof window !== 'undefined') {
    window.addEventListener('storage', (event) => {
      if (event.key === THEME_KEY || event.key === null) {
        applyTheme(normalizeTheme(event.newValue));
      }
    });
    storageListenerAttached = true;
  }
}
