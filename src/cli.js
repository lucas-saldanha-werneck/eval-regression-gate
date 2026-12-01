#!/usr/bin/env node
import { readFileSync } from 'node:fs';
import { compare, renderMarkdown, DEFAULTS } from './compare.js';

const HELP = `Usage: eval-regression-gate <baseline.json> <candidate.json> [options]
  --max-pass-drop <points 0-1>      default ${DEFAULTS.maxPassDrop}
  --max-cost-increase <ratio>       default ${DEFAULTS.maxCostIncrease}
  --max-latency-increase <ratio>    default ${DEFAULTS.maxLatencyIncrease}
  --allow-case-regressions <n>      default ${DEFAULTS.allowCaseRegressions}
  --json                            print JSON instead of Markdown
Exit code: 0 = pass, 1 = a gate tripped, 2 = bad input.`;

function num(v, name) {
  const x = Number(v);
  if (!Number.isFinite(x) || x < 0) throw new Error(`${name} needs a number >= 0`);
  return x;
}

export function main(argv) {
  const files = [], opts = {};
  let json = false;
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--help' || a === '-h') { console.log(HELP); return 0; }
    else if (a === '--json') json = true;
    else if (a === '--max-pass-drop') opts.maxPassDrop = num(argv[++i], a);
    else if (a === '--max-cost-increase') opts.maxCostIncrease = num(argv[++i], a);
    else if (a === '--max-latency-increase') opts.maxLatencyIncrease = num(argv[++i], a);
    else if (a === '--allow-case-regressions') opts.allowCaseRegressions = num(argv[++i], a);
    else if (a.startsWith('--')) throw new Error(`unknown option ${a}`);
    else files.push(a);
  }
  if (files.length !== 2) { console.error(HELP); return 2; }
  const [bf, cf] = files;
  const read = (f) => { try { return JSON.parse(readFileSync(f, 'utf8')); } catch (e) { throw new Error(`cannot read ${f}: ${e.message}`); } };
  const r = compare(read(bf), read(cf), opts);
  process.stdout.write(json ? JSON.stringify(r, null, 2) + '\n' : renderMarkdown(r, { baseline: bf, candidate: cf }));
  return r.ok ? 0 : 1;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  try { process.exitCode = main(process.argv.slice(2)); }
  catch (e) { console.error(`error: ${e.message}`); process.exitCode = 2; }
}
