// Used by the "Approve tool submission" workflow.
// Reads the issue (from the GitHub event file, never from the shell), appends the tool to tools.yaml,
// and validates the result. Writes a message for the issue comment to $RESULT_FILE.
import fs from 'node:fs';
import { parseTools, TOOLS_FILE, PLATFORMS } from './lib.mjs';

const event = JSON.parse(fs.readFileSync(process.env.GITHUB_EVENT_PATH, 'utf8'));
const body = event.issue?.body || '';
const resultFile = process.env.RESULT_FILE || '/tmp/result.md';
const fail = msg => { fs.writeFileSync(resultFile, msg); console.log(msg); process.exit(1); };

// Issue forms render as "### Label\n\nvalue" blocks.
const sections = {};
for (const part of body.split(/^###\s+/m).slice(1)) {
  const nl = part.indexOf('\n');
  const label = part.slice(0, nl).trim().toLowerCase();
  let value = part.slice(nl + 1).trim();
  if (value === '_No response_') value = '';
  sections[label] = value;
}
const get = k => (Object.entries(sections).find(([label]) => label.startsWith(k)) || [, ''])[1];

const name = get('tool name').replace(/\s+/g, ' ').trim();
const url = get('url').trim();
const description = get('description').replace(/\s+/g, ' ').trim();
const platforms = [...get('platforms').matchAll(/^- \[[xX]\] (.+)$/gm)].map(m => m[1].trim()).filter(p => PLATFORMS.includes(p));
const category = get('category').trim();
const tags = get('tags').split(',').map(s => s.trim()).filter(Boolean);

if (!name || !url) fail('Could not read a tool name and URL from this issue. Was it created with the "Suggest a tool" form?');
if (!platforms.length) fail('No platform was ticked. Edit the issue to tick at least one platform, then add the `approved` label again.');

const q = s => JSON.stringify(s);
const block = [
  `- name: ${q(name)}`,
  `  url: ${url}`,
  `  description: ${q(description)}`,
  `  platforms: [${platforms.map(q).join(', ')}]`,
  `  category: ${q(category)}`,
  ...(tags.length ? [`  tags: [${tags.map(q).join(', ')}]`] : []),
].join('\n');

const current = fs.readFileSync(TOOLS_FILE, 'utf8');
const next = current.replace(/\s*$/, '\n\n') + block + '\n';
const { errors } = parseTools(next);
if (errors.length) fail('This submission can\'t be added yet:\n\n' + errors.map(e => `- ${e}`).join('\n') +
  '\n\nEdit the issue to fix it, then add the `approved` label again.');

fs.writeFileSync(TOOLS_FILE, next);
fs.writeFileSync(resultFile, `Added **${name}** to the list. The site will update in a minute or two. Thanks!`);
fs.appendFileSync(process.env.GITHUB_OUTPUT || '/dev/null', `name=${name.replace(/[\r\n]/g, ' ')}\n`);
console.log(block);
