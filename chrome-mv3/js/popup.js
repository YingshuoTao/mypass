// Popup entry point. Applies theme immediately, seeds the site field from the
// active tab (via activeTab), and wires DOM events without inline handlers.
import { initTheme } from './theme.js';
import * as ui from './ui.js';

// Apply saved theme as early as possible to avoid a flash of the wrong scheme.
initTheme();

function getActiveTab() {
  return new Promise((resolve) => {
    if (typeof chrome === 'undefined' || !chrome.tabs || typeof chrome.tabs.query !== 'function') {
      resolve(null);
      return;
    }
    try {
      chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
        if (chrome.runtime && chrome.runtime.lastError) {
          resolve(null);
          return;
        }
        resolve(tabs && tabs[0] ? tabs[0] : null);
      });
    } catch {
      resolve(null);
    }
  });
}

async function init() {
  const form = document.getElementById('popup-form');
  if (form) {
    form.addEventListener('submit', (e) => e.preventDefault());
  }

  const on = (id, event, handler) => {
    const el = document.getElementById(id);
    if (el) el.addEventListener(event, handler);
  };

  on('salt', 'input', ui.onSaltInput);
  on('site', 'input', () => { void ui.onSiteInput(); });
  on('site', 'change', () => { void ui.onSiteChange(); });
  on('site', 'keydown', (e) => { void ui.onSiteKeydown(e); });
  on('passphrase', 'input', ui.onPassphraseInput);
  on('passphrase', 'keydown', ui.onPassphraseKeydown);
  on('toggle-passphrase', 'click', () => ui.togglePassphrase({ focusInput: true }));
  on('passwd', 'click', ui.selectPassword);
  on('copy-btn', 'click', () => { void ui.copyPassword(); });
  on('username', 'input', ui.onUsernameInput);
  on('num_symbol', 'change', ui.onOptionChange);
  on('length', 'change', ui.onOptionChange);
  on('generation', 'change', ui.onOptionChange);
  on('hashes', 'change', ui.onOptionChange);

  const tab = await getActiveTab();
  const site = ui.parse_site(tab && tab.url ? tab.url : '');
  await ui.init(site);
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', () => { void init(); });
} else {
  void init();
}
