// Checks tools.yaml. Exits non-zero (and prints what to fix) if anything is wrong.
import { loadTools, TOOLS_FILE } from './lib.mjs';

const file = process.argv[2] || TOOLS_FILE;
const { tools, errors, warnings } = loadTools(file);
const gh = process.env.GITHUB_ACTIONS === 'true';

for (const w of warnings) console.log(gh ? `::warning file=tools.yaml::${w}` : `⚠  ${w}`);
if (errors.length) {
  for (const e of errors) console.log(gh ? `::error file=tools.yaml::${e}` : `✗  ${e}`);
  console.log(`\n${errors.length} problem${errors.length > 1 ? 's' : ''} found in tools.yaml. Nothing was published.`);
  process.exit(1);
}
console.log(`✓ tools.yaml is valid: ${tools.length} tools${warnings.length ? `, ${warnings.length} warning(s)` : ''}.`);
