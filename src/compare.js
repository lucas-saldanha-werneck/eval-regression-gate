// Compare two eval runs. Pure functions, no I/O.

export function validateRun(run, label) {
  if (!run || !Array.isArray(run.cases) || run.cases.length === 0) {
    throw new Error(`${label}: expected {"cases": [...]} with at least one case`);
  }
  const seen = new Set();
  for (const c of run.cases) {
    if (typeof c.id !== 'string' || c.id === '') throw new Error(`${label}: case without id`);
    if (seen.has(c.id)) throw new Error(`${label}: duplicate case id "${c.id}"`);
    seen.add(c.id);
    if (typeof c.passed !== 'boolean') throw new Error(`${label}: case "${c.id}" needs boolean "passed"`);
  }
  return run;
}

export function percentile(values, p) {
  const v = values.filter((x) => typeof x === 'number').sort((a, b) => a - b);
  if (v.length === 0) return null;
  const idx = Math.ceil((p / 100) * v.length) - 1;
  return v[Math.max(0, Math.min(v.length - 1, idx))];
}

export function summarize(run) {
  const n = run.cases.length;
  const passed = run.cases.filter((c) => c.passed).length;
  const cost = run.cases.reduce((s, c) => s + (c.cost_usd ?? 0), 0);
  return {
    n,
    passed,
    passRate: passed / n,
    cost,
    p95Latency: percentile(run.cases.map((c) => c.latency_ms), 95),
  };
}

const rel = (a, b) => (a === null || b === null || a === 0 ? 0 : (b - a) / a);

export const DEFAULTS = { maxPassDrop: 0, maxCostIncrease: 0.2, maxLatencyIncrease: 0.25, allowCaseRegressions: 0 };

export function compare(baseline, candidate, opts = {}) {
  const o = { ...DEFAULTS, ...opts };
  validateRun(baseline, 'baseline');
  validateRun(candidate, 'candidate');
  const b = new Map(baseline.cases.map((c) => [c.id, c]));
  const c = new Map(candidate.cases.map((x) => [x.id, x]));

  const regressed = [], fixed = [];
  for (const [id, bc] of b) {
    const cc = c.get(id);
    if (!cc) continue;
    if (bc.passed && !cc.passed) regressed.push(id);
    if (!bc.passed && cc.passed) fixed.push(id);
  }
  const removed = [...b.keys()].filter((id) => !c.has(id));
  const added = [...c.keys()].filter((id) => !b.has(id));

  const sb = summarize(baseline), sc = summarize(candidate);
  const passDelta = sc.passRate - sb.passRate;
  const costRel = rel(sb.cost, sc.cost);
  const latRel = rel(sb.p95Latency, sc.p95Latency);

  const failures = [];
  if (-passDelta > o.maxPassDrop + 1e-12) failures.push(`pass rate dropped ${(-passDelta * 100).toFixed(1)} points`);
  if (regressed.length > o.allowCaseRegressions) failures.push(`${regressed.length} case(s) went from pass to fail: ${regressed.join(', ')}`);
  if (costRel > o.maxCostIncrease) failures.push(`cost rose ${(costRel * 100).toFixed(0)}% (limit ${(o.maxCostIncrease * 100).toFixed(0)}%)`);
  if (latRel > o.maxLatencyIncrease) failures.push(`p95 latency rose ${(latRel * 100).toFixed(0)}% (limit ${(o.maxLatencyIncrease * 100).toFixed(0)}%)`);
  if (removed.length) failures.push(`${removed.length} baseline case(s) missing from candidate: ${removed.join(', ')}`);

  return { ok: failures.length === 0, failures, regressed, fixed, added, removed, baseline: sb, candidate: sc, passDelta, costRel, latRel };
}

export function renderMarkdown(r, names = {}) {
  const pct = (x) => `${(x * 100).toFixed(1)}%`;
  const L = [];
  L.push(`# Eval regression report: ${r.ok ? 'PASS' : 'FAIL'}`, '');
  L.push('| | baseline | candidate |', '|---|---|---|');
  L.push(`| run | ${names.baseline ?? 'baseline'} | ${names.candidate ?? 'candidate'} |`);
  L.push(`| cases | ${r.baseline.n} | ${r.candidate.n} |`);
  L.push(`| pass rate | ${pct(r.baseline.passRate)} | ${pct(r.candidate.passRate)} |`);
  L.push(`| total cost (USD) | ${r.baseline.cost.toFixed(4)} | ${r.candidate.cost.toFixed(4)} |`);
  L.push(`| p95 latency (ms) | ${r.baseline.p95Latency ?? 'n/a'} | ${r.candidate.p95Latency ?? 'n/a'} |`, '');
  L.push(`Fixed: ${r.fixed.length ? r.fixed.join(', ') : 'none'}`);
  L.push(`Regressed: ${r.regressed.length ? r.regressed.join(', ') : 'none'}`);
  if (r.added.length) L.push(`New cases: ${r.added.join(', ')}`);
  L.push('');
  if (r.ok) L.push('No gate was tripped.');
  else { L.push('Gates tripped:'); r.failures.forEach((f) => L.push(`- ${f}`)); }
  return L.join('\n') + '\n';
}
