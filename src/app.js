// Browser app. Expects window.__D4__ = { tools, platforms, categories, generated, repoUrl } and render.js inlined above.
(function () {
  const D = window.__D4__;
  const TOOLS = D.tools;
  const $ = (s, el = document) => el.querySelector(s);
  const $$ = (s, el = document) => [...el.querySelectorAll(s)];
  const GROUPS = ['platform', 'category', 'tag'];
  const TAG_PREVIEW = 14;

  const state = { q: '', platform: [], category: [], tag: [], hideArchived: false, sort: 'relevance', allTags: false, tagQuery: '' };

  // ── Search index ──────────────────────────────────────────────────────────
  const norm = s => s.toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '');
  const squash = s => norm(s).replace(/[^a-z0-9]+/g, '');
  TOOLS.forEach(t => {
    t._name = norm(t.name);
    t._nameSq = squash(t.name);
    t._tags = norm(t.tags.join(' '));
    t._plat = norm(t.platforms.join(' ') + ' ' + t.category);
    t._desc = norm(t.description);
    t._host = (() => { try { return norm(new URL(t.url).hostname + new URL(t.url).pathname); } catch { return ''; } })();
  });

  // Every query word must match somewhere; better places score higher.
  function score(t, words) {
    let total = 0;
    for (const w of words) {
      const wsq = w.replace(/[^a-z0-9]+/g, '');
      let s = 0;
      if (t._name === w || t._nameSq === wsq) s = 100;
      else if (t._name.startsWith(w) || (wsq && t._nameSq.startsWith(wsq))) s = 60;
      else if (new RegExp('\\b' + w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).test(t._name)) s = 45;
      else if (t._name.includes(w) || (wsq.length > 2 && t._nameSq.includes(wsq))) s = 30;
      else if (t._tags.includes(w)) s = 22;
      else if (t._plat.includes(w)) s = 15;
      else if (t._desc.includes(w)) s = 6;
      else if (t._host.includes(w)) s = 3;
      if (!s) return 0;
      total += s;
    }
    return total;
  }

  function matchesFacets(t, except) {
    if (state.hideArchived && t.gh && t.gh.archived) return false;
    if (except !== 'platform' && state.platform.length && !state.platform.some(p => t.platforms.includes(p))) return false;
    if (except !== 'category' && state.category.length && !state.category.includes(t.category)) return false;
    if (except !== 'tag' && state.tag.length && !state.tag.some(g => t.tags.includes(g))) return false;
    return true;
  }

  function compute() {
    const words = norm(state.q).split(/\s+/).filter(Boolean);
    const scored = new Map();
    const searchOk = t => {
      if (!words.length) return true;
      if (!scored.has(t)) scored.set(t, score(t, words));
      return scored.get(t) > 0;
    };
    const results = TOOLS.filter(t => searchOk(t) && matchesFacets(t));

    const byName = (a, b) => a.name.localeCompare(b.name, 'en', { sensitivity: 'base' });
    const pushed = t => (t.gh && t.gh.pushed) ? Date.parse(t.gh.pushed) : 0;
    const stars = t => (t.gh && t.gh.stars) || 0;
    const sorters = {
      relevance: (a, b) => words.length ? (scored.get(b) - scored.get(a)) || byName(a, b) : byName(a, b),
      name: byName,
      updated: (a, b) => pushed(b) - pushed(a) || byName(a, b),
      stars: (a, b) => stars(b) - stars(a) || byName(a, b),
    };
    results.sort(sorters[state.sort] || byName);

    // Facet counts: each group counted with the other groups' filters applied (OR within a group, AND across).
    const counts = {};
    for (const g of GROUPS) {
      counts[g] = {};
      for (const t of TOOLS) {
        if (!searchOk(t) || !matchesFacets(t, g)) continue;
        const vals = g === 'platform' ? t.platforms : g === 'category' ? [t.category] : t.tags;
        for (const v of vals) counts[g][v] = (counts[g][v] || 0) + 1;
      }
    }
    return { results, counts };
  }

  // ── Rendering ─────────────────────────────────────────────────────────────
  const allTags = (() => {
    const c = {};
    TOOLS.forEach(t => t.tags.forEach(g => c[g] = (c[g] || 0) + 1));
    return Object.keys(c).sort((a, b) => c[b] - c[a] || a.localeCompare(b));
  })();

  function render() {
    const { results, counts } = compute();
    const now = Date.now();
    const list = $('#results');
    list.innerHTML = results.map(t => renderCard(t, { now, active: state })).join('');
    $('#empty').hidden = results.length > 0;
    $('#empty-q').textContent = state.q ? `"${state.q}"` : 'these filters';

    const n = results.length, total = TOOLS.length;
    $('#count').textContent = n === total ? `${total} tools` : `${n} of ${total} tools`;

    $('#facet-platform').innerHTML = renderFacetOptions('platform', D.platforms.filter(p => p !== 'Any').concat('Any'), counts.platform, state.platform);
    $('#facet-category').innerHTML = renderFacetOptions('category', D.categories, counts.category, state.category);

    // Tags: selected first, then most common; optional search box when expanded.
    const tq = norm(state.tagQuery);
    let tagList = allTags.filter(g => !tq || norm(g).includes(tq));
    if (!state.allTags && !tq) {
      const top = tagList.filter(g => (counts.tag[g] || 0) > 0).slice(0, TAG_PREVIEW);
      tagList = [...new Set([...state.tag, ...top])];
    }
    $('#facet-tag').innerHTML = renderFacetOptions('tag', tagList, counts.tag, state.tag);
    $('#tag-more').textContent = state.allTags ? 'Show fewer' : `Show all ${allTags.length}`;
    $('#tag-more').setAttribute('aria-expanded', String(state.allTags));
    $('#tag-search-wrap').hidden = !state.allTags;

    // Active filter chips
    const chips = [];
    for (const g of GROUPS) for (const v of state[g]) chips.push(`<button type="button" class="pill" data-remove="${g}" data-v="${esc(v)}" aria-label="Remove filter ${esc(v)}">${esc(v)}<span aria-hidden="true">×</span></button>`);
    if (state.hideArchived) chips.push(`<button type="button" class="pill" data-remove="archived" aria-label="Show archived repos again">Hiding archived<span aria-hidden="true">×</span></button>`);
    $('#active').innerHTML = chips.join('') + (chips.length || state.q ? '<button type="button" class="link-btn" data-act="clear">Clear all</button>' : '');

    const nf = GROUPS.reduce((a, g) => a + state[g].length, 0) + (state.hideArchived ? 1 : 0);
    $('#filters-btn-n').textContent = nf ? String(nf) : '';
    $('#hide-archived').checked = state.hideArchived;
    $('#sort').value = state.sort;
    syncUrl();
  }

  // ── URL state (shareable filtered views) ──────────────────────────────────
  function syncUrl() {
    const p = new URLSearchParams();
    if (state.q) p.set('q', state.q);
    for (const g of GROUPS) if (state[g].length) p.set(g, state[g].join(','));
    if (state.hideArchived) p.set('archived', 'hide');
    if (state.sort !== 'relevance') p.set('sort', state.sort);
    const qs = p.toString();
    const url = location.pathname + (qs ? '?' + qs : '') + location.hash;
    try { history.replaceState(null, '', url); } catch { /* file:// in some browsers */ }
  }

  function readUrl() {
    const p = new URLSearchParams(location.search);
    state.q = p.get('q') || '';
    for (const g of GROUPS) state[g] = (p.get(g) || '').split(',').map(s => s.trim()).filter(Boolean);
    state.hideArchived = p.get('archived') === 'hide';
    state.sort = p.get('sort') || 'relevance';
    $('#q').value = state.q;
  }

  // ── Events ────────────────────────────────────────────────────────────────
  function toggle(group, value) {
    const arr = state[group];
    const i = arr.indexOf(value);
    if (i >= 0) arr.splice(i, 1); else arr.push(value);
    render();
  }

  function clearAll() {
    state.q = ''; $('#q').value = '';
    GROUPS.forEach(g => state[g] = []);
    state.hideArchived = false;
    render();
  }

  let qTimer;
  $('#q').addEventListener('input', e => {
    clearTimeout(qTimer);
    qTimer = setTimeout(() => { state.q = e.target.value.trim(); render(); }, 80);
  });

  document.addEventListener('change', e => {
    const el = e.target;
    if (el.matches('input[type=checkbox][data-f]')) toggle(el.dataset.f, el.value);
    else if (el.id === 'hide-archived') { state.hideArchived = el.checked; render(); }
    else if (el.id === 'sort') { state.sort = el.value; render(); }
  });

  $('#tag-search').addEventListener('input', e => { state.tagQuery = e.target.value; render(); });
  $('#tag-more').addEventListener('click', () => { state.allTags = !state.allTags; state.tagQuery = ''; $('#tag-search').value = ''; render(); });

  document.addEventListener('click', e => {
    const el = e.target.closest('button, a');
    if (!el) return;
    if (el.dataset.f && el.matches('.chip, .cat')) { toggle(el.dataset.f, el.dataset.v); return; }
    if (el.dataset.remove) {
      if (el.dataset.remove === 'archived') state.hideArchived = false;
      else state[el.dataset.remove] = state[el.dataset.remove].filter(v => v !== el.dataset.v);
      render(); return;
    }
    const act = el.dataset.act;
    if (act === 'clear') { clearAll(); $('#q').focus(); }
    else if (act === 'copy') copy(el.dataset.url, 'Link copied');
    else if (act === 'filters') openFilters(true);
    else if (act === 'close-filters') openFilters(false);
    else if (act === 'theme') setTheme(el.dataset.theme);
    else if (act === 'dl-json') download('d4-url-hub.json', JSON.stringify(exportRows(), null, 2), 'application/json');
    else if (act === 'dl-csv') download('d4-url-hub.csv', toCsv(exportRows()), 'text/csv');
    else if (act === 'share') copy(location.href, 'Link to this view copied');
  });

  document.addEventListener('keydown', e => {
    const typing = /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement.tagName);
    if (e.key === '/' && !typing) { e.preventDefault(); $('#q').focus(); $('#q').select(); }
    else if (e.key === 'Escape' && document.activeElement === $('#q') && $('#q').value) { $('#q').value = ''; state.q = ''; render(); }
    else if (e.key === 'Escape' && document.body.classList.contains('filters-open')) openFilters(false);
  });

  // ── Mobile filter drawer ──────────────────────────────────────────────────
  function openFilters(open) {
    document.body.classList.toggle('filters-open', open);
    $('#filters-btn').setAttribute('aria-expanded', String(open));
    if (open) $('#sidebar').focus();
  }
  $('#scrim').addEventListener('click', () => openFilters(false));

  // ── Clipboard + toast ─────────────────────────────────────────────────────
  let toastTimer;
  function toast(msg) {
    const el = $('#toast');
    el.textContent = msg;
    el.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove('show'), 2000);
  }
  function copy(text, msg) {
    const done = () => toast(msg);
    if (navigator.clipboard && window.isSecureContext) navigator.clipboard.writeText(text).then(done, () => fallbackCopy(text, done));
    else fallbackCopy(text, done);
  }
  function fallbackCopy(text, done) {
    const ta = document.createElement('textarea');
    ta.value = text; ta.style.position = 'fixed'; ta.style.opacity = '0';
    document.body.appendChild(ta); ta.select();
    try { document.execCommand('copy'); done(); } catch { toast('Copy failed'); }
    ta.remove();
  }

  // ── Downloads (built in the browser so they also work from the offline file) ──
  function exportRows() {
    const { results } = compute();
    return results.map(t => ({ name: t.name, url: t.url, description: t.description, platforms: t.platforms, category: t.category, tags: t.tags }));
  }
  function toCsv(rows) {
    const c = v => `"${String(v).replace(/"/g, '""')}"`;
    const head = ['Name', 'URL', 'Description', 'Platforms', 'Category', 'Tags'];
    return '\ufeff' + [head.map(c).join(','), ...rows.map(r => [r.name, r.url, r.description, r.platforms.join('; '), r.category, r.tags.join('; ')].map(c).join(','))].join('\r\n');
  }
  function download(name, content, type) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([content], { type }));
    a.download = name;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    $('#dl-menu').open = false;
    const filtered = exportRows().length;
    toast(`Downloaded ${filtered === TOOLS.length ? 'all' : filtered} tools`);
  }
  document.addEventListener('click', e => {
    const m = $('#dl-menu');
    if (m.open && !m.contains(e.target)) m.open = false;
  });

  // ── Theme: system / light / dark ──────────────────────────────────────────
  function setTheme(t) {
    if (t === 'system') { document.documentElement.removeAttribute('data-theme'); try { localStorage.removeItem('d4-theme'); } catch {} }
    else { document.documentElement.setAttribute('data-theme', t); try { localStorage.setItem('d4-theme', t); } catch {} }
    $$('[data-act=theme]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.theme === t)));
  }
  let saved = 'system';
  try { saved = localStorage.getItem('d4-theme') || 'system'; } catch {}
  setTheme(saved);

  // ── Permalinks ────────────────────────────────────────────────────────────
  function focusHash() {
    const m = /^#t-(.+)$/.exec(location.hash);
    if (!m) return;
    let el = document.getElementById('t-' + decodeURIComponent(m[1]));
    if (!el && TOOLS.some(t => t.id === m[1])) { clearAll(); el = document.getElementById('t-' + m[1]); }
    if (!el) return;
    $$('.card.flash').forEach(c => c.classList.remove('flash'));
    el.classList.add('flash');
    el.scrollIntoView({ block: 'center' });
  }
  window.addEventListener('hashchange', focusHash);

  document.documentElement.classList.add('js');
  readUrl();
  render();
  focusHash();
})();
