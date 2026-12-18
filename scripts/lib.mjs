// Shared: load tools.yaml, validate it, and normalise it into the data the site uses.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import yaml from 'js-yaml';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const TOOLS_FILE = path.join(ROOT, 'tools.yaml');

// Keep these in sync with the comment at the top of tools.yaml and the issue form.
export const PLATFORMS = ['Windows', 'macOS', 'Linux', 'iOS', 'Android', 'Cloud', 'Web', 'Other devices', 'Any'];
export const CATEGORIES = ['Acquisition', 'Parsing & Viewing', 'Analysis', 'Decryption & Cracking', 'Utilities', 'Online & Reference'];
const FIELDS = ['name', 'url', 'description', 'platforms', 'category', 'tags'];

export function slugify(s) {
  return s.toLowerCase().normalize('NFKD').replace(/[^\w\s-]/g, '').trim().replace(/[\s_]+/g, '-').replace(/-+/g, '-');
}

// Case-insensitive match against an allowed list; returns the canonical spelling or null.
function canon(value, allowed) {
  const v = String(value).trim().toLowerCase();
  return allowed.find(a => a.toLowerCase() === v) ?? null;
}

function closest(value, allowed) {
  const v = String(value).toLowerCase();
  return allowed.find(a => a.toLowerCase().startsWith(v.slice(0, 3))) ?? null;
}

/**
 * Parse and validate YAML text.
 * Returns { tools, errors, warnings }. errors/warnings are human-readable strings with line numbers.
 */
export function parseTools(text) {
  const errors = [];
  const warnings = [];
  let doc;
  try {
    doc = yaml.load(text);
  } catch (e) {
    const line = e.mark ? e.mark.line + 1 : '?';
    errors.push(`Line ${line}: the file isn't valid YAML (${e.reason || e.message}). ` +
      `Common causes: a tab instead of spaces, a missing "- " before name, or a description containing ": " that isn't wrapped in "double quotes".`);
    return { tools: [], errors, warnings };
  }
  if (!Array.isArray(doc)) {
    errors.push('The file should be a list of tools, each starting with "- name:".');
    return { tools: [], errors, warnings };
  }

  // Map each entry to the line its "- name:" starts on, for friendlier messages.
  const entryLines = [];
  text.split('\n').forEach((l, i) => { if (/^-\s/.test(l)) entryLines.push(i + 1); });

  const tools = [];
  const seenSlug = new Map();
  const seenUrl = new Map();

  doc.forEach((raw, i) => {
    const line = entryLines[i] ?? '?';
    const label = raw && raw.name ? `"${raw.name}" (line ${line})` : `Entry at line ${line}`;
    const err = msg => errors.push(`${label}: ${msg}`);

    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) { err('should be a block of fields like name:, url:, ...'); return; }

    for (const k of Object.keys(raw)) {
      if (!FIELDS.includes(k)) err(`unknown field "${k}". Allowed fields: ${FIELDS.join(', ')}.`);
    }

    const name = typeof raw.name === 'string' ? raw.name.trim() : (raw.name != null ? String(raw.name) : '');
    if (!name) err('is missing a name.');

    let url = typeof raw.url === 'string' ? raw.url.trim() : '';
    if (!url) err('is missing a url.');
    else {
      try {
        const u = new URL(url);
        if (!/^https?:$/.test(u.protocol)) err(`url must start with https:// (got "${url}").`);
        else if (u.protocol === 'http:') warnings.push(`${label}: url uses http://, consider https://.`);
      } catch { err(`url "${url}" isn't a valid web address.`); }
    }

    const description = typeof raw.description === 'string' ? raw.description.replace(/\s+/g, ' ').trim() : '';
    if (!description) err('is missing a description.');

    let platforms = raw.platforms;
    if (typeof platforms === 'string') platforms = platforms.split(',');
    if (!Array.isArray(platforms) || platforms.length === 0) {
      err(`needs platforms, e.g. platforms: [Windows]. Choose from: ${PLATFORMS.join(', ')}.`);
      platforms = [];
    }
    platforms = platforms.map(p => {
      const c = canon(p, PLATFORMS);
      if (!c) {
        const hint = closest(p, PLATFORMS);
        err(`unknown platform "${p}".${hint ? ` Did you mean "${hint}"?` : ''} Choose from: ${PLATFORMS.join(', ')}.`);
      }
      return c;
    }).filter(Boolean);

    const category = raw.category != null ? canon(raw.category, CATEGORIES) : null;
    if (raw.category == null) err(`needs a category. Choose one of: ${CATEGORIES.join(', ')}.`);
    else if (!category) {
      const hint = closest(raw.category, CATEGORIES);
      err(`unknown category "${raw.category}".${hint ? ` Did you mean "${hint}"?` : ''} Choose one of: ${CATEGORIES.join(', ')}.`);
    }

    let tags = raw.tags ?? [];
    if (typeof tags === 'string') tags = tags.split(',');
    if (!Array.isArray(tags)) { err('tags should be a list, e.g. tags: [Registry, NTFS].'); tags = []; }
    tags = [...new Set(tags.map(t => String(t).trim()).filter(Boolean))];

    if (!name) return;
    let id = slugify(name) || `tool-${i}`;
    if (seenSlug.has(id)) {
      err(`has the same name as "${seenSlug.get(id)}". Names must be unique.`);
      return;
    }
    seenSlug.set(id, name);

    if (url) {
      const key = url.replace(/\/+$/, '').toLowerCase();
      if (seenUrl.has(key)) warnings.push(`${label}: same url as "${seenUrl.get(key)}". Fine if they're two tools on one page; otherwise it's a duplicate.`);
      else seenUrl.set(key, name);
    }

    tools.push({ id, name, url, description, platforms, category, tags });
  });

  tools.sort((a, b) => a.name.localeCompare(b.name, 'en', { sensitivity: 'base' }));
  return { tools, errors, warnings };
}

export function loadTools(file = TOOLS_FILE) {
  return parseTools(fs.readFileSync(file, 'utf8'));
}

/** owner/repo for GitHub URLs, else null. */
export function githubRepo(url) {
  const m = /^https?:\/\/(?:www\.)?github\.com\/([\w.-]+)\/([\w.-]+)/i.exec(url);
  if (!m) return null;
  const repo = m[2].replace(/\.git$/, '');
  if (['orgs', 'topics', 'sponsors', 'features', 'marketplace'].includes(m[1].toLowerCase())) return null;
  return `${m[1]}/${repo}`;
}
