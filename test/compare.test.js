import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { compare, percentile, summarize, validateRun, renderMarkdown } from '../src/compare.js';
import { main } from '../src/cli.js';

const run = (cases) => ({ cases });
const c = (id, passed, cost_usd = 0.001, latency_ms = 1000) => ({ id, passed, cost_usd, latency_ms });

test('percentile picks nearest rank', () => {
  assert.equal(percentile([1, 2, 3, 4, 5, 6, 7, 8, 9, 10], 95), 10);
  assert.equal(percentile([5], 95), 5);
  assert.equal(percentile([], 95), null);
});

test('summarize counts pass rate and cost', () => {
  const s = summarize(run([c('a', true, 0.5), c('b', false, 0.25)]));
  assert.equal(s.passRate, 0.5);
  assert.equal(s.cost, 0.75);
});

test('identical runs pass', () => {
  const r = compare(run([c('a', true)]), run([c('a', true)]));
  assert.equal(r.ok, true);
  assert.deepEqual(r.failures, []);
});

test('average improves but one case regresses: gate fails', () => {
  const base = run([c('a', true), c('b', false), c('d', false)]);
  const cand = run([c('a', false), c('b', true), c('d', true)]);
  const r = compare(base, cand);
  assert.ok(r.passDelta > 0);
  assert.equal(r.ok, false);
  assert.deepEqual(r.regressed, ['a']);
  assert.deepEqual(r.fixed.sort(), ['b', 'd']);
});

test('allow-case-regressions lets one flip through', () => {
  const base = run([c('a', true), c('b', false), c('d', false)]);
  const cand = run([c('a', false), c('b', true), c('d', true)]);
  assert.equal(compare(base, cand, { allowCaseRegressions: 1 }).ok, true);
});

test('pass rate drop beyond limit fails', () => {
  const r = compare(run([c('a', true), c('b', true)]), run([c('a', true), c('b', false)]), { allowCaseRegressions: 5, maxPassDrop: 0.1 });
  assert.equal(r.ok, false);
  assert.match(r.failures[0], /pass rate dropped 50.0 points/);
});

test('cost increase over limit fails, under limit passes', () => {
  const base = run([c('a', true, 1)]);
  assert.equal(compare(base, run([c('a', true, 1.3)])).ok, false);
  assert.equal(compare(base, run([c('a', true, 1.1)])).ok, true);
});

test('p95 latency increase over limit fails', () => {
  const r = compare(run([c('a', true, 0.001, 1000)]), run([c('a', true, 0.001, 1500)]));
  assert.equal(r.ok, false);
  assert.match(r.failures.join(' '), /p95 latency rose 50%/);
});

test('missing baseline case fails; new case is only reported', () => {
  const r = compare(run([c('a', true), c('b', true)]), run([c('a', true), c('n', true)]));
  assert.deepEqual(r.removed, ['b']);
  assert.deepEqual(r.added, ['n']);
  assert.equal(r.ok, false);
});

test('validation rejects bad input', () => {
  assert.throws(() => validateRun({}, 'x'), /at least one case/);
  assert.throws(() => validateRun(run([c('a', true), c('a', false)]), 'x'), /duplicate/);
  assert.throws(() => validateRun(run([{ id: 'a', passed: 'yes' }]), 'x'), /boolean/);
});

test('missing cost and latency fields do not crash', () => {
  const r = compare(run([{ id: 'a', passed: true }]), run([{ id: 'a', passed: true }]));
  assert.equal(r.ok, true);
  assert.match(renderMarkdown(r), /n\/a/);
});

test('markdown report names the tripped gates', () => {
  const r = compare(run([c('a', true)]), run([c('a', false)]));
  const md = renderMarkdown(r);
  assert.match(md, /FAIL/);
  assert.match(md, /Regressed: a/);
});

test('example files: candidate has higher pass rate but trips the gate on pii-redaction', () => {
  const b = JSON.parse(readFileSync(new URL('../examples/baseline.json', import.meta.url)));
  const d = JSON.parse(readFileSync(new URL('../examples/candidate.json', import.meta.url)));
  const r = compare(b, d);
  assert.ok(r.candidate.passRate > r.baseline.passRate);
  assert.equal(r.ok, false);
  assert.deepEqual(r.regressed, ['pii-redaction']);
});

test('cli exit codes: 1 on gate, 0 with allowance, 2 on bad input', () => {
  const ex = (f) => new URL(`../examples/${f}`, import.meta.url).pathname;
  const log = console.log, w = process.stdout.write.bind(process.stdout), err = console.error;
  process.stdout.write = () => true; console.error = () => {};
  try {
    assert.equal(main([ex('baseline.json'), ex('candidate.json')]), 1);
    assert.equal(main([ex('baseline.json'), ex('candidate.json'), '--allow-case-regressions', '1', '--max-cost-increase', '1', '--max-latency-increase', '1']), 0);
    assert.equal(main(['only-one.json']), 2);
    assert.throws(() => main([ex('baseline.json'), '/nonexistent.json']), /cannot read/);
  } finally { process.stdout.write = w; console.log = log; console.error = err; }
});
