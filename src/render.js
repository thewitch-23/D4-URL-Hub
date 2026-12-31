// Shared rendering: imported by the build (to pre-render HTML) and inlined into the page (for live filtering).
// Pure string functions, no DOM access.

export const CAT_CLASS = {
  'Acquisition': 'k-acq', 'Parsing & Viewing': 'k-parse', 'Analysis': 'k-anal',
  'Decryption & Cracking': 'k-dec', 'Utilities': 'k-util', 'Online & Reference': 'k-ref',
};

export function esc(s) {
  return String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

export function fmtStars(n) {
  if (n >= 10000) return Math.round(n / 1000) + 'k';
  if (n >= 1000) return (n / 1000).toFixed(1).replace(/\.0$/, '') + 'k';
  return String(n);
}

export function ago(iso, now = Date.now()) {
  const days = Math.max(0, Math.floor((now - new Date(iso).getTime()) / 86400000));
  if (days < 1) return 'today';
  if (days < 2) return 'yesterday';
  if (days < 30) return `${days} days ago`;
  const months = Math.floor(days / 30.44);
  if (months < 12) return `${months} month${months > 1 ? 's' : ''} ago`;
  const years = Math.floor(days / 365.25);
  return `${years} year${years > 1 ? 's' : ''} ago`;
}

export const STALE_DAYS = 730;
export function isStale(gh, now = Date.now()) {
  return !!(gh && gh.pushed && !gh.archived && (now - new Date(gh.pushed).getTime()) / 86400000 > STALE_DAYS);
}

export function shortUrl(url) {
  try {
    const u = new URL(url);
    return (u.hostname.replace(/^www\./, '') + u.pathname).replace(/\/$/, '');
  } catch { return url; }
}

// One line in the tool list. It's a real link, so it works without JavaScript;
// the script turns a plain click into "show details".
export function renderRow(t, { now = Date.now(), selected = false } = {}) {
  const gh = t.gh;
  // Stars, plus a visible word when the repo is archived or inactive (not just a colour or tooltip).
  let stat = '<span class="dim">–</span>';
  if (gh && gh.archived) stat = `${fmtStars(gh.stars)}<span class="flag flag-red">Archived</span>`;
  else if (isStale(gh, now)) stat = `${fmtStars(gh.stars)}<span class="flag flag-amber" title="No commits for over two years">Inactive</span>`;
  else if (gh) stat = fmtStars(gh.stars);
  return `<li><a class="row ${CAT_CLASS[t.category] || ''}${selected ? ' sel' : ''}" id="t-${esc(t.id)}" data-id="${esc(t.id)}" href="${esc(t.url)}" target="_blank" rel="noopener noreferrer" draggable="false">
<span class="r-name">${esc(t.name)}</span><span class="r-desc">${esc(t.description)}</span>
<span class="r-cat">${esc(t.category)}</span><span class="r-plat">${esc(t.platforms.join(', '))}</span><span class="r-stat">${stat}</span></a></li>`;
}

// The details panel (right side on desktop, under the row on phones).
export function renderDetail(t, { now = Date.now(), active = {} } = {}) {
  if (!t) return '<p class="det-empty">Select a tool to see its details.</p>';
  const gh = t.gh;
  let status = '';
  if (gh && gh.archived) status = '<p class="note note-red">The author has archived this repository. It still works, but it no longer gets updates or fixes.</p>';
  else if (isStale(gh, now)) status = `<p class="note note-amber">No commits since ${esc(new Date(gh.pushed).toLocaleDateString('en-GB', { month: 'long', year: 'numeric' }))}. Check that it still works with current data.</p>`;

  const stats = gh ? `<dl class="stats">
  <div><dt>Stars</dt><dd>${fmtStars(gh.stars)}</dd></div>
  <div><dt>Last commit</dt><dd>${gh.pushed ? ago(gh.pushed, now) : '–'}</dd></div>
  <div><dt>Latest release</dt><dd>${gh.release ? esc(gh.release.tag) : '–'}</dd></div>
  <div><dt>Licence</dt><dd>${gh.license ? esc(gh.license) : '–'}</dd></div>
</dl>` : '';

  const chip = (f, v, cls) => `<button type="button" class="chip ${cls}${(active[f] || []).includes(v) ? ' on' : ''}" data-f="${f}" data-v="${esc(v)}" title="Show only ${esc(v)} tools">${esc(v)}</button>`;
  return `<article class="det ${CAT_CLASS[t.category] || ''}" data-id="${esc(t.id)}">
  <p class="det-cat"><button type="button" class="cat" data-f="category" data-v="${esc(t.category)}" title="Show only ${esc(t.category)} tools">${esc(t.category)}</button></p>
  <h2 class="det-name" id="fly-title">${esc(t.name)}</h2>
  <p class="det-desc">${esc(t.description)}</p>
  ${status}
  <div class="det-actions">
    <a class="btn btn-primary" href="${esc(t.url)}" target="_blank" rel="noopener noreferrer">Open tool<svg aria-hidden="true"><use href="#i-ext"/></svg></a>
    <button type="button" class="btn" data-act="copy" data-url="${esc(t.url)}">Copy URL</button>
    <a class="btn" href="#t-${esc(t.id)}" data-act="permalink" title="Copy a link to this entry on D4 URL Hub">Share</a>
  </div>
  <p class="det-url">${esc(shortUrl(t.url))}</p>
  ${stats}
  <div class="chips">${t.platforms.map(p => chip('platform', p, 'chip-plat')).join('')}${t.tags.map(g => chip('tag', g, 'chip-tag')).join('')}</div>
</article>`;
}

export function renderTabs(categories, counts, total, selected) {
  const tab = (v, label, n) => `<button type="button" class="tab ${CAT_CLASS[v] || ''}${selected === v ? ' on' : ''}" data-cat="${esc(v)}" aria-pressed="${selected === v}"${n === 0 && selected !== v ? ' disabled' : ''}>${esc(label)}<span>${n}</span></button>`;
  return tab('', 'All', total) + categories.map(c => tab(c, c, counts[c] || 0)).join('');
}

export function renderPlatforms(platforms, counts, selected) {
  return platforms.map(p => {
    const on = selected.includes(p);
    return `<button type="button" class="plat${on ? ' on' : ''}" data-plat="${esc(p)}" aria-pressed="${on}"${!counts[p] && !on ? ' disabled' : ''}>${esc(p)}</button>`;
  }).join('');
}
