// Shared rendering: imported by the build (to pre-render HTML) and inlined into the page (for live filtering).
// Pure string functions, no DOM access.

export const CATEGORY_CLASS = {
  'Acquisition': 'c-acq',
  'Parsing & Viewing': 'c-parse',
  'Analysis': 'c-anal',
  'Decryption & Cracking': 'c-dec',
  'Utilities': 'c-util',
  'Online & Reference': 'c-ref',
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
  if (months < 12) return `${months} mo ago`;
  const years = Math.floor(days / 365.25);
  return `${years} yr${years > 1 ? 's' : ''} ago`;
}

export const STALE_DAYS = 730;

export function isStale(gh, now = Date.now()) {
  return !!(gh && gh.pushed && !gh.archived && (now - new Date(gh.pushed).getTime()) / 86400000 > STALE_DAYS);
}

function host(url) {
  try { return new URL(url).hostname.replace(/^www\./, ''); } catch { return ''; }
}

const ICON_COPY = '<svg aria-hidden="true"><use href="#i-copy"/></svg>';
const ICON_LINK = '<svg aria-hidden="true"><use href="#i-link"/></svg>';
const ICON_EXT = '<svg class="ext" aria-hidden="true"><use href="#i-ext"/></svg>';
const ICON_STAR = '<svg aria-hidden="true"><use href="#i-star"/></svg>';

export function renderCard(t, { now = Date.now(), active = {} } = {}) {
  const gh = t.gh;
  const cat = CATEGORY_CLASS[t.category] || '';
  const meta = [];
  if (gh && !gh.missing) {
    if (gh.archived) meta.push('<span class="badge badge-archived" title="The author has archived this repository. It is read-only and no longer maintained.">Archived</span>');
    else if (isStale(gh, now)) meta.push(`<span class="badge badge-stale" title="No commits for over two years">No updates in 2+ yrs</span>`);
    meta.push(`<span class="m" title="GitHub stars">${ICON_STAR}${fmtStars(gh.stars)}</span>`);
    if (gh.pushed) meta.push(`<span class="m" title="Last commit ${esc(gh.pushed.slice(0, 10))}">Updated ${ago(gh.pushed, now)}</span>`);
    if (gh.release) meta.push(`<span class="m" title="Latest release, ${esc(gh.release.date.slice(0, 10))}">${esc(gh.release.tag)}</span>`);
    if (gh.license) meta.push(`<span class="m" title="Licence">${esc(gh.license)}</span>`);
  } else {
    meta.push(`<span class="m">${esc(host(t.url))}</span>`);
  }

  const plats = t.platforms.map(p =>
    `<button type="button" class="chip chip-plat${active.platform && active.platform.includes(p) ? ' on' : ''}" data-f="platform" data-v="${esc(p)}">${esc(p)}</button>`).join('');
  const tags = t.tags.map(g =>
    `<button type="button" class="chip chip-tag${active.tag && active.tag.includes(g) ? ' on' : ''}" data-f="tag" data-v="${esc(g)}">${esc(g)}</button>`).join('');

  return `<li class="card" id="t-${esc(t.id)}" data-id="${esc(t.id)}">
  <div class="card-head">
    <h3 class="card-title"><a href="${esc(t.url)}" target="_blank" rel="noopener noreferrer">${esc(t.name)}${ICON_EXT}</a></h3>
    <button type="button" class="cat ${cat}" data-f="category" data-v="${esc(t.category)}">${esc(t.category)}</button>
    <div class="card-actions">
      <button type="button" class="icon-btn" data-act="copy" data-url="${esc(t.url)}" aria-label="Copy link to ${esc(t.name)}" title="Copy tool URL">${ICON_COPY}</button>
      <a class="icon-btn" href="#t-${esc(t.id)}" aria-label="Permalink to ${esc(t.name)} on this page" title="Link to this entry">${ICON_LINK}</a>
    </div>
  </div>
  <p class="desc">${esc(t.description)}</p>
  <div class="card-foot">
    <div class="chips">${plats}${tags}</div>
    <div class="meta">${meta.join('')}</div>
  </div>
</li>`;
}

export function renderFacetOptions(group, values, counts, selected) {
  return values.map(v => {
    const n = counts[v] || 0;
    const on = selected.includes(v);
    const id = `f-${group}-${v.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`;
    return `<li><label class="opt${n === 0 && !on ? ' zero' : ''}" for="${esc(id)}">
      <input type="checkbox" id="${esc(id)}" data-f="${group}" value="${esc(v)}"${on ? ' checked' : ''}>
      <span class="opt-label">${esc(v)}</span><span class="opt-n">${n}</span></label></li>`;
  }).join('');
}
