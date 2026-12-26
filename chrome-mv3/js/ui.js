// Popup UI controller, aligned with MyPass v2.0.0 behaviour while keeping
// native DOM and zero dependencies.
import { DEFAULT_OPTIONS } from './config.js';
import {
  storage,
  parseOptions,
  loadDefaultOptions,
  saveSiteOptions,
} from './storage.js';
import { parse_site } from './util.js';
import { PasswdGenerator } from './passwdgen.js';

export { parse_site };

const passwdgen = new PasswdGenerator();

const OPT_STATE = {
  NOT_FOUND: 0,
  LOADED: 1,
  SAVED: 2,
  CHANGED: 3,
};

const $ = (id) => document.getElementById(id);
const val = (id) => {
  const el = $(id);
  return el ? el.value : '';
};
const setVal = (id, v) => {
  const el = $(id);
  if (el) el.value = v;
};

let siteOptionState = OPT_STATE.NOT_FOUND;
let defaultOptions = { ...DEFAULT_OPTIONS };
let knownSites = new Set();
let currentPassword = '';
let generateToken = 0;
let debounceTimer = null;
let saveSiteTimer = null;
let copyTimer = null;
let showPassphrase = false;

function setNote(msg) {
  const info = $('info');
  if (!info) return;
  info.textContent = msg;
  info.hidden = !msg;
}

function clearErrorNote() {
  const info = $('info');
  if (info && info.textContent.startsWith('Generation failed:')) {
    setNote('');
  }
}

function setGenerating(active) {
  const badge = $('generating');
  if (badge) badge.hidden = !active;
}

function resetCopyButton() {
  const btn = $('copy-btn');
  if (!btn) return;
  btn.classList.remove('copied');
  const iconCopy = btn.querySelector('.icon-copy');
  const iconCheck = btn.querySelector('.icon-check');
  if (iconCopy) iconCopy.hidden = false;
  if (iconCheck) iconCheck.hidden = true;
}

function setPassword(pw) {
  currentPassword = pw || '';
  const el = $('passwd');
  if (el) {
    el.textContent = currentPassword || '—';
    el.classList.toggle('field-emph', Boolean(currentPassword));
    el.classList.toggle('text-ink-faint', !currentPassword);
  }
  const btn = $('copy-btn');
  if (btn) {
    btn.disabled = !currentPassword;
    if (!currentPassword) {
      if (copyTimer) {
        clearTimeout(copyTimer);
        copyTimer = null;
      }
      resetCopyButton();
    }
  }
}

function readOptionsFromForm() {
  const opt = {
    nsym: Number(val('num_symbol')),
    len: Number(val('length')),
    gen: Number(val('generation')),
    hashes: Number(val('hashes')),
  };
  const username = val('username');
  if (username) opt.uname = username;
  return opt;
}

function applyOptions(opt) {
  setVal('username', opt.uname ?? '');
  setVal('num_symbol', String(opt.nsym ?? defaultOptions.nsym));
  setVal('length', String(opt.len ?? defaultOptions.len));
  setVal('generation', String(opt.gen ?? defaultOptions.gen));
  setVal('hashes', String(opt.hashes ?? defaultOptions.hashes));
}

function resetOptionsToDefault() {
  applyOptions({ ...defaultOptions, uname: '' });
}

function renderSiteSuggestions(sites) {
  const list = $('site-suggestions');
  if (!list) return;
  list.textContent = '';
  for (const site of sites) {
    const opt = document.createElement('option');
    opt.value = site;
    list.appendChild(opt);
  }
}

async function refreshSiteSuggestions() {
  try {
    const sites = await storage.allSites();
    knownSites = new Set(sites);
    renderSiteSuggestions(sites);
  } catch (err) {
    setNote(`Failed to load sites: ${err.message}`);
  }
}

function cancelPendingGenerate() {
  if (debounceTimer) {
    clearTimeout(debounceTimer);
    debounceTimer = null;
  }
}

function cancelPendingSave() {
  if (saveSiteTimer) {
    clearTimeout(saveSiteTimer);
    saveSiteTimer = null;
  }
}

async function loadCurrentSiteOptions() {
  const site = val('site');
  if (!site) return false;
  try {
    const json = await storage.get(site);
    // Ignore stale response if the user edited the site field while awaiting.
    if (val('site') !== site) return false;
    if (json != null) {
      siteOptionState = OPT_STATE.LOADED;
      applyOptions(parseOptions(json, defaultOptions));
      return true;
    }
    siteOptionState = OPT_STATE.NOT_FOUND;
    resetOptionsToDefault();
    return false;
  } catch (err) {
    setNote(`Failed to load options: ${err.message}`);
    return false;
  }
}

async function saveCurrentSiteOptions(showNote = false) {
  const site = val('site');
  if (!site) return;
  const opt = readOptionsFromForm();
  try {
    await saveSiteOptions(site, opt);
    if (val('site') === site) {
      siteOptionState = OPT_STATE.SAVED;
    }
    if (!knownSites.has(site)) {
      knownSites.add(site);
      renderSiteSuggestions([...knownSites].sort((a, b) => a.localeCompare(b)));
    }
    if (showNote) {
      setNote(`Options for ${site} saved.`);
    }
  } catch (err) {
    setNote(`Save failed: ${err.message}`);
  }
}

function scheduleSaveSite(delay = 500) {
  cancelPendingSave();
  saveSiteTimer = setTimeout(() => {
    saveSiteTimer = null;
    void saveCurrentSiteOptions(false);
  }, delay);
}

export function scheduleGenerate(delay = 500) {
  cancelPendingGenerate();
  debounceTimer = setTimeout(() => {
    debounceTimer = null;
    void runGenerate({ saveIfIncomplete: false });
  }, delay);
}

export async function runGenerate({ saveIfIncomplete = false } = {}) {
  const salt = val('salt');
  const site = val('site');
  const passphrase = val('passphrase');
  const complete = Boolean(salt && site && passphrase);

  if (!complete) {
    generateToken++;
    setGenerating(false);
    setPassword('');
    if (
      saveIfIncomplete &&
      site &&
      (siteOptionState === OPT_STATE.NOT_FOUND || siteOptionState === OPT_STATE.CHANGED)
    ) {
      await saveCurrentSiteOptions(true);
    }
    return false;
  }

  // Persist site options when generating a password (never on initial empty open).
  if (siteOptionState === OPT_STATE.NOT_FOUND || siteOptionState === OPT_STATE.CHANGED) {
    await saveCurrentSiteOptions(false);
  }

  const opt = readOptionsFromForm();
  const token = ++generateToken;
  setGenerating(true);

  try {
    const pw = await passwdgen.generate({
      salt,
      site,
      passphrase,
      num_symbol: opt.nsym,
      length: opt.len,
      generation: opt.gen,
      itercnt: 1 << opt.hashes,
    });
    // Guard against out-of-order async derivation completion.
    if (token === generateToken) {
      setPassword(pw);
      clearErrorNote();
    }
    return token === generateToken;
  } catch (err) {
    if (token === generateToken) {
      setPassword('');
      setNote(`Generation failed: ${err.message}`);
    }
    return false;
  } finally {
    if (token === generateToken) {
      setGenerating(false);
    }
  }
}

export function onSaltInput() {
  storage.setSalt(val('salt'));
  scheduleGenerate(500);
}

export async function onSiteInput() {
  cancelPendingGenerate();
  cancelPendingSave();
  const site = val('site');

  if (!site) {
    siteOptionState = OPT_STATE.NOT_FOUND;
    resetOptionsToDefault();
    generateToken++;
    setGenerating(false);
    setPassword('');
    return;
  }

  if (knownSites.has(site)) {
    const loaded = await loadCurrentSiteOptions();
    if (val('site') !== site) return;
    if (loaded && val('salt') && val('passphrase')) {
      scheduleGenerate(50);
    } else if (!val('salt') || !val('passphrase')) {
      generateToken++;
      setGenerating(false);
      setPassword('');
    }
    return;
  }

  if (siteOptionState === OPT_STATE.LOADED || siteOptionState === OPT_STATE.SAVED) {
    resetOptionsToDefault();
    siteOptionState = OPT_STATE.NOT_FOUND;
  } else {
    siteOptionState = OPT_STATE.CHANGED;
  }

  if (val('salt') && val('passphrase')) {
    scheduleGenerate(500);
  } else {
    generateToken++;
    setGenerating(false);
    setPassword('');
  }
}

export async function onSiteChange() {
  const site = val('site');
  if (!site) return;

  if (siteOptionState !== OPT_STATE.LOADED && siteOptionState !== OPT_STATE.SAVED) {
    try {
      const json = await storage.get(site);
      if (val('site') !== site) return;
      if (json != null) {
        siteOptionState = OPT_STATE.LOADED;
        applyOptions(parseOptions(json, defaultOptions));
      } else {
        siteOptionState = OPT_STATE.NOT_FOUND;
      }
    } catch (err) {
      setNote(`Failed to load options: ${err.message}`);
    }
  }

  if (val('salt') && val('passphrase')) {
    scheduleGenerate(50);
  }
}

export async function onSiteKeydown(e) {
  if (e.key !== 'Enter') return;
  e.preventDefault();
  cancelPendingGenerate();
  cancelPendingSave();

  const site = val('site');
  if (
    site &&
    knownSites.has(site) &&
    siteOptionState !== OPT_STATE.LOADED &&
    siteOptionState !== OPT_STATE.SAVED
  ) {
    await loadCurrentSiteOptions();
  }
  await runGenerate({ saveIfIncomplete: true });
}

export function onPassphraseInput() {
  scheduleGenerate(500);
}

export function togglePassphrase({ focusInput = true } = {}) {
  const pp = $('passphrase');
  if (!pp) return;

  showPassphrase = !showPassphrase;
  pp.type = showPassphrase ? 'text' : 'password';

  const btn = $('toggle-passphrase');
  if (btn) {
    btn.setAttribute('aria-pressed', String(showPassphrase));
    const label = showPassphrase ? 'Hide passphrase' : 'Show passphrase';
    btn.setAttribute('title', label);
    btn.setAttribute('aria-label', label);
    const iconEye = btn.querySelector('.icon-eye');
    const iconEyeOff = btn.querySelector('.icon-eye-off');
    if (iconEye) iconEye.hidden = !showPassphrase;
    if (iconEyeOff) iconEyeOff.hidden = showPassphrase;
  }

  if (focusInput) {
    pp.focus();
    const end = pp.value.length;
    try {
      pp.setSelectionRange(end, end);
    } catch {
      // Ignore if selection range is unsupported.
    }
  }
}

export function onPassphraseKeydown(e) {
  if (e.key !== 'Enter') return;
  e.preventDefault();
  togglePassphrase({ focusInput: true });
}

export function onUsernameInput() {
  if (!val('site')) return;
  siteOptionState = OPT_STATE.CHANGED;
  scheduleSaveSite(500);
}

export function onOptionChange() {
  if (!val('site')) return;
  siteOptionState = OPT_STATE.CHANGED;
  cancelPendingGenerate();
  cancelPendingSave();
  void runGenerate({ saveIfIncomplete: true });
}

export function selectPassword() {
  if (!currentPassword) return;
  const el = $('passwd');
  if (!el || typeof window.getSelection !== 'function') return;
  const selection = window.getSelection();
  const range = document.createRange();
  range.selectNodeContents(el);
  selection.removeAllRanges();
  selection.addRange(range);
}

function fallbackCopyText(text) {
  const ta = document.createElement('textarea');
  ta.value = text;
  ta.setAttribute('readonly', '');
  ta.style.position = 'fixed';
  ta.style.opacity = '0';
  document.body.appendChild(ta);
  ta.select();
  let ok = false;
  try {
    ok = document.execCommand('copy');
  } finally {
    ta.remove();
  }
  if (!ok) {
    throw new Error('Clipboard unavailable');
  }
}

export async function copyPassword() {
  if (!currentPassword) return false;
  try {
    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      await navigator.clipboard.writeText(currentPassword);
    } else {
      fallbackCopyText(currentPassword);
    }
  } catch {
    try {
      fallbackCopyText(currentPassword);
    } catch {
      setNote('Failed to copy password.');
      return false;
    }
  }

  const btn = $('copy-btn');
  if (btn) {
    btn.classList.add('copied');
    const iconCopy = btn.querySelector('.icon-copy');
    const iconCheck = btn.querySelector('.icon-check');
    if (iconCopy) iconCopy.hidden = true;
    if (iconCheck) iconCheck.hidden = false;
  }
  setNote('Password copied.');

  if (copyTimer) clearTimeout(copyTimer);
  copyTimer = setTimeout(() => {
    copyTimer = null;
    resetCopyButton();
  }, 1400);
  return true;
}

function focusFirstEmpty() {
  for (const id of ['salt', 'site', 'passphrase']) {
    const el = $(id);
    if (el && el.value === '') {
      el.focus();
      return;
    }
  }
  const pp = $('passphrase');
  if (pp) pp.focus();
}

export async function init(initialSite = '') {
  siteOptionState = OPT_STATE.NOT_FOUND;
  passwdgen.clearCache();

  const storedSalt = storage.getSalt();
  if (storedSalt != null) {
    setVal('salt', storedSalt);
  }

  try {
    defaultOptions = await loadDefaultOptions();
  } catch {
    defaultOptions = { ...DEFAULT_OPTIONS };
  }
  applyOptions({ ...defaultOptions, uname: '' });

  if (initialSite) {
    setVal('site', initialSite);
    await loadCurrentSiteOptions();
  }

  await refreshSiteSuggestions();
  setPassword('');
  focusFirstEmpty();
}
