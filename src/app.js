// Browser app. Expects window.__D4__ = { tools, platforms, categories, generated, repoUrl } and render.js inlined above.
(function () {
  const D = window.__D4__;
  const TOOLS = D.tools;
  const BY_ID = new Map(TOOLS.map(t => [t.id, t]));
  const $ = (s, el = document) => el.querySelector(s);

  const state = { q: '', category: '', platform: [], tag: [], hideArchived: false, sort: 'relevance', selected: null, open: false };
  let results = [];

  // ── Search ────────────────────────────────────────────────────────────────
  const norm = s => s.toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '');
  const squash = s => norm(s).replace(/[^a-z0-9]+/g, '');
  const reEsc = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  TOOLS.forEach(t => {
    t._name = norm(t.name); t._nameSq = squash(t.name);
    t._tags = norm(t.tags.join(' ')); t._plat = norm(t.platforms.join(' ') + ' ' + t.category);
    t._desc = norm(t.description); t._url = norm(t.url);
  });
  function score(t, words) {
    let total = 0;
    for (const w of words) {
      const wsq = w.replace(/[^a-z0-9]+/g, '');
      let s = 0;
      if (t._name === w || (wsq && t._nameSq === wsq)) s = 100;
      else if (t._name.startsWith(w) || (wsq && t._nameSq.startsWith(wsq))) s = 60;
      else if (new RegExp('\\b' + reEsc(w)).test(t._name)) s = 45;
      else if (t._name.includes(w) || (wsq.length > 2 && t._nameSq.includes(wsq))) s = 30;
      else if (t._tags.includes(w)) s = 22;
      else if (t._plat.includes(w)) s = 15;
      else if (t._desc.includes(w)) s = 6;
      else if (t._url.includes(w)) s = 3;
      if (!s) return 0;
      total += s;
    }
    return total;
  }

  function passes(t, except) {
    if (state.hideArchived && t.gh && t.gh.archived) return false;
    if (except !== 'category' && state.category && t.category !== state.category) return false;
    if (except !== 'platform' && state.platform.length && !state.platform.some(p => t.platforms.includes(p))) return false;
    if (state.tag.length && !state.tag.some(g => t.tags.includes(g))) return false;
    return true;
  }

  function compute() {
    const words = norm(state.q).split(/\s+/).filter(Boolean);
    const sc = new Map();
    const hit = t => { if (!words.length) return true; if (!sc.has(t)) sc.set(t, score(t, words)); return sc.get(t) > 0; };
    const list = TOOLS.filter(t => hit(t) && passes(t));
    const byName = (a, b) => a.name.localeCompare(b.name, 'en', { sensitivity: 'base' });
    const pushed = t => (t.gh && t.gh.pushed) ? Date.parse(t.gh.pushed) : 0;
    const stars = t => (t.gh && t.gh.stars) || 0;
    const sorts = {
      relevance: (a, b) => words.length ? (sc.get(b) - sc.get(a)) || byName(a, b) : byName(a, b),
      name: byName,
      updated: (a, b) => pushed(b) - pushed(a) || byName(a, b),
      stars: (a, b) => stars(b) - stars(a) || byName(a, b),
    };
    list.sort(sorts[state.sort] || byName);
    const catCounts = {}, platCounts = {};
    let catTotal = 0;
    for (const t of TOOLS) {
      if (!hit(t)) continue;
      if (passes(t, 'category')) { catCounts[t.category] = (catCounts[t.category] || 0) + 1; catTotal++; }
      if (passes(t, 'platform')) t.platforms.forEach(p => platCounts[p] = (platCounts[p] || 0) + 1);
    }
    return { list, catCounts, catTotal, platCounts };
  }

  // ── Render ────────────────────────────────────────────────────────────────
  const PLATS = D.platforms.filter(p => p !== 'Any').concat('Any');

  function render(opts = {}) {
    const { list, catCounts, catTotal, platCounts } = compute();
    results = list;
    const now = Date.now();
    if (state.selected && !list.some(t => t.id === state.selected)) { state.selected = null; if (state.open) closeFly(); }

    $('#list').innerHTML = list.map(t => renderRow(t, { now, selected: t.id === state.selected })).join('');
    $('#empty').hidden = list.length > 0;
    $('#empty-q').textContent = state.q ? `“${state.q}”` : 'these filters';
    $('#count').textContent = list.length === TOOLS.length ? `${list.length} tools` : `${list.length} of ${TOOLS.length} tools`;

    $('#tabs').innerHTML = renderTabs(D.categories, catCounts, catTotal, state.category);
    $('#plats').innerHTML = renderPlatforms(PLATS, platCounts, state.platform);

    const pills = state.tag.map(g => `<button type="button" class="pill" data-untag="${esc(g)}" aria-label="Remove tag filter ${esc(g)}"><b>#</b>${esc(g)}<span aria-hidden="true">×</span></button>`);
    const anything = state.q || state.category || state.platform.length || state.tag.length || state.hideArchived;
    $('#active').innerHTML = pills.join('') + (anything ? '<button type="button" class="link" data-act="clear">Clear all</button>' : '');
    $('#hide-archived').checked = state.hideArchived;
    $('#sort').value = state.sort === 'name' ? 'relevance' : state.sort;
    $('#sort-default').textContent = state.q ? 'Best match' : 'A–Z';
    if (state.open) fillFly();
    syncUrl();
    if (opts.reveal) reveal();
  }

  function reveal() {
    const el = state.selected && document.getElementById('t-' + state.selected);
    if (el) el.scrollIntoView({ block: 'nearest' });
  }

  // Highlight a row (keyboard) without opening anything.
  function highlight(id) {
    state.selected = id;
    document.querySelectorAll('.row.sel').forEach(r => r.classList.remove('sel'));
    const el = document.getElementById('t-' + id);
    if (el) el.classList.add('sel');
    if (state.open) fillFly();
    reveal();
  }

  // ── Flyout ────────────────────────────────────────────────────────────────
  const fly = $('#flyout'), scrim = $('#scrim');
  let returnFocus = null, closeTimer;

  function fillFly() {
    const t = BY_ID.get(state.selected);
    if (!t) return;
    $('#fly-body').innerHTML = renderDetail(t, { now: Date.now(), active: state });
    $('#fly-body').scrollTop = 0;
    const i = results.findIndex(r => r.id === t.id);
    $('#fly-pos').textContent = i >= 0 ? `${i + 1} of ${results.length}` : '';
    fly.querySelector('[data-act=prev]').disabled = i <= 0;
    fly.querySelector('[data-act=next]').disabled = i < 0 || i >= results.length - 1;
  }

  function openFly(id) {
    highlight(id);
    clearTimeout(closeTimer);
    if (!state.open) {
      returnFocus = document.activeElement;
      state.open = true;
      fly.hidden = false; scrim.hidden = false;
      requestAnimationFrame(() => requestAnimationFrame(() => document.body.classList.add('fly-open')));
    }
    fillFly();
    fly.querySelector('[data-act=close]').focus({ preventScroll: true });
  }

  function closeFly() {
    if (!state.open) return;
    state.open = false;
    document.body.classList.remove('fly-open');
    closeTimer = setTimeout(() => { fly.hidden = true; scrim.hidden = true; }, 260);
    const row = state.selected && document.getElementById('t-' + state.selected);
    const back = row || returnFocus;
    if (back && back.focus) back.focus({ preventScroll: true });
  }

  function step(dir) {
    if (!results.length) return;
    const i = results.findIndex(t => t.id === state.selected);
    const next = i < 0 ? 0 : Math.max(0, Math.min(results.length - 1, i + dir));
    highlight(results[next].id);
  }

  scrim.addEventListener('click', closeFly);

  // ── URL state ─────────────────────────────────────────────────────────────
  function syncUrl() {
    const p = new URLSearchParams();
    if (state.q) p.set('q', state.q);
    if (state.category) p.set('category', state.category);
    if (state.platform.length) p.set('platform', state.platform.join(','));
    if (state.tag.length) p.set('tag', state.tag.join(','));
    if (state.hideArchived) p.set('archived', 'hide');
    if (state.sort !== 'relevance') p.set('sort', state.sort);
    const qs = p.toString();
    try { history.replaceState(null, '', location.pathname + (qs ? '?' + qs : '') + location.hash); } catch { /* file:// */ }
  }
  function readUrl() {
    const p = new URLSearchParams(location.search);
    const list = k => (p.get(k) || '').split(',').map(s => s.trim()).filter(Boolean);
    state.q = p.get('q') || '';
    state.category = D.categories.includes(p.get('category')) ? p.get('category') : '';
    state.platform = list('platform');
    state.tag = list('tag');
    state.hideArchived = p.get('archived') === 'hide';
    state.sort = p.get('sort') || 'relevance';
    const m = /^#t-(.+)$/.exec(location.hash);
    if (m && BY_ID.has(decodeURIComponent(m[1]))) { state.selected = decodeURIComponent(m[1]); state.openOnLoad = true; }
    $('#q').value = state.q;
  }

  function clearAll() {
    Object.assign(state, { q: '', category: '', platform: [], tag: [], hideArchived: false });
    $('#q').value = '';
    render();
  }
  const toggleIn = (arr, v) => { const i = arr.indexOf(v); if (i >= 0) arr.splice(i, 1); else arr.push(v); };

  // ── Events ────────────────────────────────────────────────────────────────
  let qTimer;
  $('#q').addEventListener('input', e => {
    clearTimeout(qTimer);
    qTimer = setTimeout(() => { state.q = e.target.value.trim(); state.selected = null; render(); }, 70);
  });

  document.addEventListener('change', e => {
    if (e.target.id === 'hide-archived') { state.hideArchived = e.target.checked; render(); }
    else if (e.target.id === 'sort') { state.sort = e.target.value; state.selected = null; render(); }
  });

  document.addEventListener('click', e => {
    const row = e.target.closest('.row');
    if (row) {
      if (e.metaKey || e.ctrlKey || e.shiftKey || e.button === 1) return; // let the browser open it
      e.preventDefault();
      if (String(window.getSelection())) return; // the user was selecting text, not opening the tool
      openFly(row.dataset.id);
      return;
    }
    const el = e.target.closest('button, a');
    if (!el) return;
    if (el.dataset.cat !== undefined) { state.category = el.dataset.cat; state.selected = null; render(); return; }
    if (el.dataset.plat) { toggleIn(state.platform, el.dataset.plat); render(); return; }
    if (el.dataset.untag) { state.tag = state.tag.filter(g => g !== el.dataset.untag); render(); return; }
    if (el.dataset.f) {
      const { f, v } = el.dataset;
      if (f === 'category') state.category = state.category === v ? '' : v;
      else toggleIn(state[f], v);
      render({ reveal: true });
      return;
    }
    if (el.dataset.act === 'close') { closeFly(); return; }
    if (el.dataset.act === 'prev') { step(-1); return; }
    if (el.dataset.act === 'next') { step(1); return; }
    const act = el.dataset.act;
    if (!act) return;
    if (act === 'clear') { clearAll(); $('#q').focus(); }
    else if (act === 'copy') copy(el.dataset.url, 'URL copied');
    else if (act === 'permalink') { e.preventDefault(); copy(location.href.split('#')[0].split('?')[0] + el.getAttribute('href'), 'Link to this entry copied'); }
    else if (act === 'theme') cycleTheme();
    else if (act === 'dl-json') download('d4-url-hub.json', JSON.stringify(exportRows(), null, 2), 'application/json');
    else if (act === 'dl-csv') download('d4-url-hub.csv', toCsv(exportRows()), 'text/csv');
  });

  document.addEventListener('keydown', e => {
    const inField = /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement.tagName);
    const q = $('#q');
    if (e.key === 'Escape' && state.open) { e.preventDefault(); closeFly(); return; }
    if ((e.key === '/' && !inField) || (e.key.toLowerCase() === 'k' && (e.metaKey || e.ctrlKey))) {
      e.preventDefault(); if (state.open) closeFly(); q.focus(); q.select(); return;
    }
    if (e.key === 'Escape' && document.activeElement === q) {
      if (q.value) { q.value = ''; state.q = ''; render(); } else q.blur();
      return;
    }
    if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && (!inField || document.activeElement === q)) {
      e.preventDefault(); step(e.key === 'ArrowDown' ? 1 : -1); return;
    }
    if (e.key === 'Enter' && document.activeElement === q && state.selected) { e.preventDefault(); openFly(state.selected); return; }
    if (e.key === 'Tab' && state.open) { // keep focus inside the open flyout
      const f = [...fly.querySelectorAll('button:not([disabled]), a[href]')];
      if (!f.length) return;
      const first = f[0], last = f[f.length - 1];
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
      else if (!fly.contains(document.activeElement)) { e.preventDefault(); first.focus(); }
    }
  });

  window.addEventListener('hashchange', () => { readUrl(); render({ reveal: true }); if (state.openOnLoad) { state.openOnLoad = false; openFly(state.selected); } });

  // ── Clipboard, toast ──────────────────────────────────────────────────────
  let toastTimer;
  function toast(msg) {
    const el = $('#toast');
    el.textContent = msg; el.classList.add('show');
    clearTimeout(toastTimer); toastTimer = setTimeout(() => el.classList.remove('show'), 1800);
  }
  function copy(text, msg) {
    const fallback = () => {
      const ta = document.createElement('textarea');
      ta.value = text; ta.style.position = 'fixed'; ta.style.opacity = '0';
      document.body.appendChild(ta); ta.select();
      try { document.execCommand('copy'); toast(msg); } catch { toast('Copy failed'); }
      ta.remove();
    };
    if (navigator.clipboard && window.isSecureContext) navigator.clipboard.writeText(text).then(() => toast(msg), fallback);
    else fallback();
  }

  // ── Downloads (built in the browser, so they also work from the offline file) ──
  function exportRows() {
    return results.map(t => ({ name: t.name, url: t.url, description: t.description, platforms: t.platforms, category: t.category, tags: t.tags }));
  }
  function toCsv(rows) {
    const c = v => `"${String(v).replace(/"/g, '""')}"`;
    return '\ufeff' + [['Name', 'URL', 'Description', 'Platforms', 'Category', 'Tags'].map(c).join(','),
      ...rows.map(r => [r.name, r.url, r.description, r.platforms.join('; '), r.category, r.tags.join('; ')].map(c).join(','))].join('\r\n');
  }
  function download(name, content, type) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([content], { type }));
    a.download = name;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    $('#dl-menu').open = false;
    toast(`Downloaded ${results.length === TOOLS.length ? 'all ' + results.length : results.length} tools`);
  }
  document.addEventListener('click', e => { const m = $('#dl-menu'); if (m.open && !m.contains(e.target)) m.open = false; });

  // ── Theme: system → light → dark ──────────────────────────────────────────
  const THEMES = ['system', 'light', 'dark'];
  let theme = 'system';
  try { theme = localStorage.getItem('d4-theme') || 'system'; } catch {}
  function applyTheme() {
    if (theme === 'system') document.documentElement.removeAttribute('data-theme');
    else document.documentElement.setAttribute('data-theme', theme);
    try { theme === 'system' ? localStorage.removeItem('d4-theme') : localStorage.setItem('d4-theme', theme); } catch {}
    const label = theme[0].toUpperCase() + theme.slice(1);
    $('.theme-label').textContent = label;
    $('.theme-btn').setAttribute('aria-label', `Colour theme: ${label}. Click to change.`);
  }
  function cycleTheme() { theme = THEMES[(THEMES.indexOf(theme) + 1) % 3]; applyTheme(); toast(`Theme: ${theme}`); }
  applyTheme();

  readUrl();
  render({ reveal: !!state.selected });
  if (state.openOnLoad) { state.openOnLoad = false; if (BY_ID.has(state.selected) && results.some(t => t.id === state.selected)) openFly(state.selected); }
})();
