# eval-regression-gate

Compares two runs of an LLM eval suite and exits with code 1 when something got worse. It looks at single cases, not only the average. A new model can raise the pass rate and still break a case that used to work.

Independent demo, not affiliated with Aldelia (cliente não diz). I built it after applying for a Senior Deployed AI Engineer role, because the posting asks for evaluation suites and regression tests on LLM features. It uses no company data.

## Run it

Node 20 or newer. No dependencies.

```
npm test
node src/cli.js examples/baseline.json examples/candidate.json
```

Each run file is JSON: `{"cases": [{"id": "...", "passed": true, "cost_usd": 0.002, "latency_ms": 1200}]}`. `cost_usd` and `latency_ms` are optional.

The gates, with their defaults:

| Option | Default | Trips when |
|---|---|---|
| `--allow-case-regressions` | 0 | more cases than this go from pass to fail |
| `--max-pass-drop` | 0 | the pass rate falls by more than this (0 to 1) |
| `--max-cost-increase` | 0.2 | total cost rises by more than 20% |
| `--max-latency-increase` | 0.25 | p95 latency rises by more than 25% |

A case that exists in the baseline but not in the candidate also trips the gate. New cases are listed but do not trip it. Add `--json` for machine output. Exit codes: 0 pass, 1 gate tripped, 2 bad input.

## Example output

The files in `examples/` are invented. In them, the candidate fixes two cases and the pass rate goes from 75.0% to 87.5%. The gate still fails, because `pii-redaction` went from pass to fail.

## What was tested

- 14 automated tests with `node --test`, all offline: percentile math, each gate on its own, the average-up-but-one-case-down situation, missing and extra cases, bad input, missing cost or latency fields, CLI exit codes.
- The same tests and one CLI run on the example files run in GitHub Actions on every push.

## What was not tested

- Real eval output. The format is my own and the example data is made up. No adapter exists for promptfoo, LangSmith, Langfuse or any other tool.
- Large files, or any Node version other than the ones in CI (22) and my machine (26).
- Statistics. The gate does not account for noise: with a non-deterministic model, one flipped case may be luck. The `--allow-case-regressions` option is the only tolerance.
- The p95 uses nearest rank and is only meaningful with a reasonable number of cases.

## License

MIT
