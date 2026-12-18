// Prints every tool URL, one per line (input for the weekly link check).
import { loadTools } from './lib.mjs';
const { tools } = loadTools();
console.log(tools.map(t => t.url).join('\n'));
