# ats-fetch-cli

Fetch full, clean job descriptions from **Greenhouse**, **Lever**, and **Ashby** public
job boards (no authentication). Accepts a full job-posting URL (the ATS, board token, and
job ID are auto-detected) or a bare board token with `--ats`.

| ATS | Endpoint |
|-----|----------|
| Greenhouse | `GET https://boards-api.greenhouse.io/v1/boards/{token}/jobs[?content=true]` |
| Lever | `GET https://api.lever.co/v0/postings/{company}[/{id}]?mode=json` |
| Ashby | `GET https://api.ashbyhq.com/posting-api/job-board/{name}?includeCompensation=true` |

## Install

```bash
cd skills/ats-fetch/cli
bun install
```

## `list` — list open jobs on a board

```bash
bun run src/cli.ts list <board-url-or-token> [--ats greenhouse|lever|ashby] [--remote-only] [--limit N] [--format json|table|plain]
```

Emits `{ meta, results }`; each result is a `JobListing`:
`{ id, title, location, url, applyUrl, remote, workplaceType, department, team, employmentType, updated, source }`.

- Ashby results are filtered to `isListed` (publicly visible) jobs.
- `--remote-only` keeps jobs where remote was detected (per each ATS's location / `isRemote` / `workplaceType`).

## `detail` — one job's full description

```bash
bun run src/cli.ts detail <job-url-or-token> [--ats ...] [--job-id ID] [--format json|plain]
```

Returns a `JobDetail` (the `JobListing` fields plus `company`, `deadline`, `compensation`,
and a clean markdown `description`). `--format plain` prints a header block + the
description — ideal to pipe into `/apply`.

### Compensation

Included when the API exposes it:
- **Ashby:** `compensation.compensationTierSummary` (e.g. `€76K – €185K • Offers Equity`)
- **Lever:** `salaryRange { min, max, currency, interval }`
- **Greenhouse:** `pay_input_ranges` (only present on some boards)

## Description cleaning

The raw HTML (Greenhouse returns it entity-escaped) is decoded, structural tags are
converted to markdown (`##` headings, `-` bullets, `**bold**`), all remaining tags are
stripped, and entities are decoded again — so the output has **no HTML tags and no entity
garbage**.

## Errors

Written to **stderr** as JSON; exit code `1`:

```json
{ "error": "Board or job not found (404)", "code": "NOT_FOUND" }
{ "error": "\"acme\" looks like a bare board token — pass --ats …", "code": "BAD_INPUT" }
{ "error": "A job ID is required for `detail` …", "code": "ERROR" }
{ "error": "Request timed out after 15000ms", "code": "TIMEOUT" }
```

## Limitations

- Workday / LinkedIn / Indeed are **not** supported (no public, no-auth job API) — paste manually into `/apply`.
- Unofficial endpoints; response shapes are validated before parsing and may drift.
