// Builds dist/: index.html (self-contained), d4-url-hub-offline.html, tools.json, tools.csv, favicon.ico
import fs from 'node:fs';
import path from 'node:path';
import { loadTools, githubRepo, PLATFORMS, CATEGORIES, ROOT } from './lib.mjs';
import { fetchRepoHealth } from './github.mjs';
import * as R from '../src/render.js';

const DIST = path.join(ROOT, 'dist');
const REPO = process.env.SITE_REPO_URL ||
  (process.env.GITHUB_REPOSITORY ? `https://github.com/${process.env.GITHUB_REPOSITORY}` : 'https://github.com/thewitch-23/D4-URL-Hub');

const { tools, errors, warnings } = loadTools();
warnings.forEach(w => console.log(`⚠  ${w}`));
if (errors.length) {
  errors.forEach(e => console.log(`✗  ${e}`));
  console.log('\nBuild stopped: fix tools.yaml first (run: npm run validate).');
  process.exit(1);
}

const health = await fetchRepoHealth(tools);
for (const t of tools) {
  const r = githubRepo(t.url);
  const h = r && health[r.toLowerCase()];
  if (h && !h.missing) t.gh = h;
}

const now = Date.now();
const generated = new Date().toISOString();
const read = f => fs.readFileSync(path.join(ROOT, 'src', f), 'utf8');

// Counts for the pre-rendered (no filters) page
const catCounts = {}, platCounts = {};
for (const t of tools) {
  catCounts[t.category] = (catCounts[t.category] || 0) + 1;
  t.platforms.forEach(p => platCounts[p] = (platCounts[p] || 0) + 1);
}
const platOrder = PLATFORMS.filter(p => p !== 'Any').concat('Any');

// Fonts are embedded so the page (and the offline copy) makes no outside requests.
const font = f => 'data:font/woff2;base64,' + fs.readFileSync(path.join(ROOT, 'src', 'fonts', f)).toString('base64');
const fontFace = `@font-face{font-family:"Geist";src:url(${font('geist.woff2')}) format("woff2");font-weight:100 900;font-display:swap}
@font-face{font-family:"Geist Pixel";src:url(${font('geist-pixel.woff2')}) format("woff2");font-display:swap}
`;

// Browser bundle: render.js without `export`, then the app.
const js = read('render.js').replace(/^export /gm, '') + '\n' + read('app.js');
const data = { tools, platforms: PLATFORMS, categories: CATEGORIES, generated, repoUrl: REPO };
const dataJson = JSON.stringify(data).replace(/</g, '\\u003c');

const updated = new Date(generated).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
const hasHealth = tools.some(t => t.gh);

const fill = {
  CSS: fontFace + read('styles.css'),
  JS: js.replace(/<\/script/gi, '<\\/script'),
  DATA: dataJson,
  N: String(tools.length),
  REPO: R.esc(REPO),
  UPDATED: updated,
  HEALTH_NOTE: hasHealth ? ' &nbsp; <span>GitHub stats refresh daily</span>' : '',
  ROWS: tools.map(t => R.renderRow(t, { now })).join('\n'),
  DETAIL: R.renderDetail(tools[0], { now }),
  TABS: R.renderTabs(CATEGORIES, catCounts, tools.length, ''),
  PLATS: R.renderPlatforms(platOrder, platCounts, []),
};
const html = read('template.html').replace(/\{\{(\w+)\}\}/g, (m, k) => (k in fill ? fill[k] : m));

fs.rmSync(DIST, { recursive: true, force: true });
fs.mkdirSync(DIST, { recursive: true });
fs.writeFileSync(path.join(DIST, 'index.html'), html);
fs.writeFileSync(path.join(DIST, '404.html'), html);

// Offline copy: same page, but links to repo/files are absolute so it works from a USB stick.
const site = process.env.SITE_URL || (process.env.GITHUB_REPOSITORY
  ? `https://${process.env.GITHUB_REPOSITORY.split('/')[0].toLowerCase()}.github.io/${process.env.GITHUB_REPOSITORY.split('/')[1]}/`
  : 'https://thewitch-23.github.io/D4-URL-Hub/');
// Embed the original logo so the offline copy shows it without internet.
const favPath = path.join(ROOT, 'favicon.ico');
const logoData = fs.existsSync(favPath) ? 'data:image/x-icon;base64,' + fs.readFileSync(favPath).toString('base64') : 'favicon.ico';
const offline = html
  .replaceAll('"favicon.ico"', `"${logoData}"`)
  .replace(/href="(tools\.json|tools\.csv|d4-url-hub-offline\.html|\.\/)"/g, (m, f) => `href="${site}${f === './' ? '' : f}"`)
  .replace('<title>D4 URL Hub', '<title>D4 URL Hub (offline copy)');
fs.writeFileSync(path.join(DIST, 'd4-url-hub-offline.html'), offline);

const plain = tools.map(({ id, name, url, description, platforms, category, tags, gh }) =>
  ({ id, name, url, description, platforms, category, tags, ...(gh ? { github: gh } : {}) }));
fs.writeFileSync(path.join(DIST, 'tools.json'), JSON.stringify({ generated, count: plain.length, tools: plain }, null, 2));

const c = v => `"${String(v ?? '').replace(/"/g, '""')}"`;
const csv = [['Name', 'URL', 'Description', 'Platforms', 'Category', 'Tags', 'GitHub stars', 'Last updated', 'Archived'].map(c).join(',')]
  .concat(tools.map(t => [t.name, t.url, t.description, t.platforms.join('; '), t.category, t.tags.join('; '),
    t.gh?.stars ?? '', t.gh?.pushed?.slice(0, 10) ?? '', t.gh ? (t.gh.archived ? 'yes' : 'no') : ''].map(c).join(',')));
fs.writeFileSync(path.join(DIST, 'tools.csv'), '\ufeff' + csv.join('\r\n'));

const fav = path.join(ROOT, 'favicon.ico');
if (fs.existsSync(fav)) fs.copyFileSync(fav, path.join(DIST, 'favicon.ico'));
fs.writeFileSync(path.join(DIST, '.nojekyll'), '');

console.log(`✓ Built ${tools.length} tools → dist/ (${(html.length / 1024).toFixed(0)} KB page)`);
