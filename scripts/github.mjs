// Fetches repo health (stars, last push, archived, licence, latest release) for GitHub-hosted tools.
// Uses one batched GraphQL query per 50 repos. Needs GITHUB_TOKEN; without it, returns {} and the
// site simply shows no health badges.
import { githubRepo } from './lib.mjs';

const BATCH = 50;

export async function fetchRepoHealth(tools, token = process.env.GITHUB_TOKEN) {
  const repos = [...new Set(tools.map(t => githubRepo(t.url)).filter(Boolean))];
  // Local testing: point D4_HEALTH_FILE at a saved JSON map instead of calling the API.
  if (process.env.D4_HEALTH_FILE) {
    const fs = await import('node:fs');
    return JSON.parse(fs.readFileSync(process.env.D4_HEALTH_FILE, 'utf8'));
  }
  if (!token) {
    console.log('ℹ  No GITHUB_TOKEN set, skipping repo health badges.');
    return {};
  }
  const out = {};
  for (let i = 0; i < repos.length; i += BATCH) {
    const chunk = repos.slice(i, i + BATCH);
    const fields = chunk.map((full, j) => {
      const [owner, name] = full.split('/');
      return `r${j}: repository(owner: ${JSON.stringify(owner)}, name: ${JSON.stringify(name)}) {
        nameWithOwner stargazerCount pushedAt isArchived
        licenseInfo { spdxId }
        latestRelease { tagName publishedAt }
      }`;
    }).join('\n');
    try {
      const res = await fetch('https://api.github.com/graphql', {
        method: 'POST',
        headers: { Authorization: `bearer ${token}`, 'Content-Type': 'application/json', 'User-Agent': 'd4-url-hub-build' },
        body: JSON.stringify({ query: `query {\n${fields}\n}` }),
      });
      const json = await res.json();
      if (!json.data) { console.log(`⚠  GitHub API: ${JSON.stringify(json.errors || json).slice(0, 300)}`); continue; }
      chunk.forEach((full, j) => {
        const r = json.data[`r${j}`];
        if (!r) { out[full.toLowerCase()] = { missing: true }; return; }
        out[full.toLowerCase()] = {
          stars: r.stargazerCount,
          pushed: r.pushedAt,
          archived: r.isArchived,
          license: r.licenseInfo && r.licenseInfo.spdxId !== 'NOASSERTION' ? r.licenseInfo.spdxId : null,
          release: r.latestRelease ? { tag: r.latestRelease.tagName, date: r.latestRelease.publishedAt } : null,
        };
      });
    } catch (e) {
      console.log(`⚠  GitHub API request failed: ${e.message}`);
    }
  }
  const missing = Object.entries(out).filter(([, v]) => v.missing).map(([k]) => k);
  if (missing.length) console.log(`⚠  These GitHub repos weren't found (renamed, deleted or private?): ${missing.join(', ')}`);
  console.log(`✓ Repo health fetched for ${Object.keys(out).length - missing.length}/${repos.length} GitHub repos.`);
  return out;
}
