// Options page controller, aligned with MyPass v2.0.0:
// - all four default options (including Generation)
// - alphabetically sorted site table with count, filter (>4 rows), and 2^N hashes
// - two-step trash / Confirm / Cancel deletion with floating toast feedback
// - persistent System / Light / Dark theme preference
import { DEFAULT_OPTIONS, THEME_KEY } from './config.js';
import {
  storage,
  isInternalKey,
  parseOptions,
  loadDefaultOptions,
  saveDefaultOptions,
} from './storage.js';
import { initTheme, getStoredTheme, setTheme } from './theme.js';

initTheme();

const $ = (id) => document.getElementById(id);

let defaultOptions = { ...DEFAULT_OPTIONS };
let rows = [];
let loaded = false;
let pendingDelete = null;
let filterQuery = '';
let toastTimer = null;

function flash(msg) {
  const toast = $('toast');
  const text = $('toast-text');
  if (!toast || !text) return;
  text.textContent = msg;
  toast.hidden = false;
  if (toastTimer) clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    toast.hidden = true;
    toastTimer = null;
  }, 2200);
}

function applyDefaultsToForm(opt) {
  $('num_symbol').value = String(opt.nsym);
  $('length').value = String(opt.len);
  $('generation').value = String(opt.gen);
  $('hashes').value = String(opt.hashes);
}

function readDefaultsFromForm() {
  return {
    nsym: Number($('num_symbol').value),
    len: Number($('length').value),
    gen: Number($('generation').value),
    hashes: Number($('hashes').value),
  };
}

function createTrashIcon() {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('width', '12');
  svg.setAttribute('height', '12');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('fill', 'none');
  svg.setAttribute('stroke', 'currentColor');
  svg.setAttribute('stroke-width', '2');
  svg.setAttribute('stroke-linecap', 'round');
  svg.setAttribute('stroke-linejoin', 'round');
  const path = document.createElementNS(ns, 'path');
  path.setAttribute(
    'd',
    'M3 6h18M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2',
  );
  svg.appendChild(path);
  return svg;
}

function makeActionCell(site) {
  const td = document.createElement('td');
  td.className = 'col-actions';

  if (pendingDelete === site) {
    const confirmBtn = document.createElement('button');
    confirmBtn.type = 'button';
    confirmBtn.className = 'btn-confirm';
    confirmBtn.textContent = 'Confirm';
    confirmBtn.addEventListener('click', () => { void confirmDelete(site); });

    const cancelBtn = document.createElement('button');
    cancelBtn.type = 'button';
    cancelBtn.className = 'btn-cancel';
    cancelBtn.textContent = 'Cancel';
    cancelBtn.addEventListener('click', () => {
      pendingDelete = null;
      renderSites();
    });

    td.appendChild(confirmBtn);
    td.appendChild(cancelBtn);
  } else {
    const delBtn = document.createElement('button');
    delBtn.type = 'button';
    delBtn.className = 'btn-trash';
    delBtn.title = 'Delete';
    delBtn.setAttribute('aria-label', `Delete ${site}`);
    delBtn.appendChild(createTrashIcon());
    delBtn.addEventListener('click', () => {
      pendingDelete = site;
      renderSites();
    });
    td.appendChild(delBtn);
  }

  return td;
}

function renderSites() {
  const countEl = $('site-count');
  const filterEl = $('site-filter');
  const loadingEl = $('sites-loading');
  const emptyEl = $('sites-empty');
  const noMatchEl = $('sites-no-match');
  const tableWrap = $('sites-table-wrap');
  const tbody = $('site-opt');

  countEl.textContent = `(${rows.length})`;
  filterEl.hidden = rows.length <= 4;

  if (!loaded) {
    loadingEl.hidden = false;
    emptyEl.hidden = true;
    noMatchEl.hidden = true;
    tableWrap.hidden = true;
    return;
  }

  loadingEl.hidden = true;

  if (rows.length === 0) {
    emptyEl.hidden = false;
    noMatchEl.hidden = true;
    tableWrap.hidden = true;
    tbody.textContent = '';
    return;
  }

  emptyEl.hidden = true;

  const q = filterQuery.trim().toLowerCase();
  const filtered = q
    ? rows.filter(
      (r) => r.site.toLowerCase().includes(q) || r.uname.toLowerCase().includes(q),
    )
    : rows;

  if (filtered.length === 0) {
    noMatchEl.hidden = false;
    tableWrap.hidden = true;
    tbody.textContent = '';
    return;
  }

  noMatchEl.hidden = true;
  tableWrap.hidden = false;
  tbody.textContent = '';

  for (const row of filtered) {
    const tr = document.createElement('tr');

    const siteTd = document.createElement('td');
    siteTd.className = 'cell-site mono';
    siteTd.textContent = row.site;
    tr.appendChild(siteTd);

    const userTd = document.createElement('td');
    userTd.className = 'cell-user';
    userTd.textContent = row.uname || '—';
    tr.appendChild(userTd);

    const cells = [
      String(row.nsym),
      String(row.len),
      String(row.gen),
      `2^${row.hashes}`,
    ];
    for (const value of cells) {
      const td = document.createElement('td');
      td.className = 'col-center cell-dim';
      td.textContent = value;
      tr.appendChild(td);
    }

    tr.appendChild(makeActionCell(row.site));
    tbody.appendChild(tr);
  }
}

async function loadSites() {
  try {
    const entries = await storage.allEntries();
    const out = [];
    for (const [key, json] of Object.entries(entries)) {
      if (isInternalKey(key)) continue;
      const opt = parseOptions(json, defaultOptions);
      out.push({
        site: key,
        uname: opt.uname ?? '',
        nsym: opt.nsym,
        len: opt.len,
        gen: opt.gen,
        hashes: opt.hashes,
      });
    }
    out.sort((a, b) => a.site.localeCompare(b.site));
    rows = out;
  } catch (err) {
    rows = [];
    flash(`Failed to load sites: ${err.message}`);
  } finally {
    loaded = true;
    renderSites();
  }
}

async function confirmDelete(site) {
  try {
    await storage.remove(site);
    pendingDelete = null;
    flash(`Removed ${site}`);
    await loadSites();
  } catch (err) {
    flash(`Failed to remove ${site}: ${err.message}`);
  }
}

async function handleDefaultChange() {
  const next = readDefaultsFromForm();
  try {
    await saveDefaultOptions(next);
    defaultOptions = next;
    flash('Default options saved.');
  } catch (err) {
    flash(`Failed to save defaults: ${err.message}`);
  }
}

async function init() {
  const themeSelect = $('theme-choice');
  themeSelect.value = getStoredTheme();
  themeSelect.addEventListener('change', () => {
    themeSelect.value = setTheme(themeSelect.value);
  });
  window.addEventListener('storage', (event) => {
    if (event.key === THEME_KEY || event.key === null) {
      themeSelect.value = getStoredTheme();
    }
  });

  $('site-filter').addEventListener('input', (e) => {
    filterQuery = e.target.value;
    renderSites();
  });

  for (const id of ['num_symbol', 'length', 'generation', 'hashes']) {
    $(id).addEventListener('change', () => { void handleDefaultChange(); });
  }

  renderSites();

  try {
    defaultOptions = await loadDefaultOptions();
  } catch {
    defaultOptions = { ...DEFAULT_OPTIONS };
  }
  applyDefaultsToForm(defaultOptions);
  await loadSites();
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', () => { void init(); });
} else {
  void init();
}
