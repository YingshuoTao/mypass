// Site-name parsing, ported from src/lib/util.coffee.

function host_is_ip(host) {
  const parts = host.split('.');
  if (parts.length !== 4) return false;
  for (const pt of parts) {
    if (pt.length === 0 || pt.length > 3) return false;
    const n = Number(pt);
    if (Number.isNaN(n) || n < 0 || n > 255) return false;
  }
  return true;
}

const top_level_dm = new Set(['net', 'org', 'edu', 'com', 'ac', 'co']);

function parse_hostname(url) {
  try {
    return new URL(url).hostname;
  } catch {
    return '';
  }
}

export function host2domain(host) {
  if (!host || host_is_ip(host)) return ''; // IP address has no domain
  const lastDot = host.lastIndexOf('.');
  if (lastDot === -1) return ''; // simple host name has no domain

  const parts = host.split('.');
  const n = parts.length;
  if (n > 2 && top_level_dm.has(parts[n - 2])) {
    return parts.slice(n - 3, n).join('.');
  }
  return parts.slice(n - 2, n).join('.');
}

export function parse_site(url) {
  if (!url) return '';
  if (url.startsWith('chrome://') || url.startsWith('file://')) return '';
  return host2domain(parse_hostname(url));
}
