---
name: remotive-search
version: 1.0.0
description: >
  Use this skill whenever the user wants to discover REMOTE job listings — find remote
  jobs, search remote openings, look for work-from-home / distributed roles, or scan the
  remote job market by keyword, category, or company. This is the discovery layer for the
  job-application workflow: it queries the Remotive and RemoteOK public APIs (no auth) and
  returns normalized listings with their original URLs, which can then be fed to the
  ats-fetch skill (for full descriptions) or to /apply. Trigger phrases include: remote
  jobs, remote job search, work from home jobs, distributed roles, find remote work,
  remote marketing jobs, remote engineering jobs, remote performance marketing, remote
  growth marketing, remote paid acquisition, remote demand generation, head of growth
  remote, director performance marketing remote, remotive, remoteok, remote ok, search
  remote listings, what remote jobs are available, remote openings this week.
context: fork
allowed-tools: Bash(bun run skills/remotive-search/cli/src/cli.ts *)
---

# Remotive Search Skill

Discover live **remote** job listings from two public APIs — no authentication required:

- **Remotive** (`remotive.com/api/remote-jobs`) — primary source.
- **RemoteOK** (`remoteok.com/api`) — fallback / supplement.

Listings may be delayed up to **~24 hours**. Both sources are remote-only by definition,
but each listing carries a `regionRestriction` field (e.g. `"USA Only"`, `"Worldwide"`) that
matters for filtering. **Personal, on-demand use only** — this tool never stores or
republishes listings, and emits `source` + the original `url` so RemoteOK attribution is preserved.

## When to use this skill

- Search remote openings by keyword, category, or company.
- Build a discovery shortlist for the job-application workflow.
- Surface listing URLs to hand off to **ats-fetch** (Greenhouse/Lever/Ashby full descriptions) or **/apply**.

## Command

```bash
bun run skills/remotive-search/cli/src/cli.ts search [flags]
```

| Flag | Description |
|------|-------------|
| `--query` / `-q` | Keyword search (title, skill, company). e.g. `"performance marketing"` |
| `--category` | Remotive category slug, e.g. `marketing`, `sales`, `software-dev` |
| `--company-name` | Filter to a specific company (Remotive only) |
| `--source` | `auto` (default), `remotive`, `remoteok`, or `both`. `auto` = Remotive, supplement with RemoteOK if results are thin |
| `--max-age-days` | Client-side filter: only listings posted within the last N days |
| `--limit` | Cap total results emitted |
| `--format` | `json` (default), `table`, `plain` |

## Output

`json` (default) emits `{ meta, results }`. Each result:

```json
{
  "id": "remotive-1234567",
  "title": "Director of Performance Marketing",
  "company": "Acme",
  "companyUrl": null,
  "location": "USA Only",
  "date": "2026-06-01",
  "url": "https://remotive.com/remote-jobs/marketing/...",
  "description": "short plaintext excerpt…",
  "salary": "$150k - $180k",
  "jobType": "full_time",
  "tags": ["marketing", "growth"],
  "remote": true,
  "regionRestriction": "USA Only",
  "source": "remotive"
}
```

The `url` is the original listing — use it with **ats-fetch** when the `description`
excerpt is thin or truncated, or pass it/the role text to **/apply**.

Errors are written to **stderr** as `{ "error": "...", "code": "..." }` and the process exits `1`.

## Examples

```bash
# Performance-marketing roles (auto: Remotive + RemoteOK supplement if thin)
bun run skills/remotive-search/cli/src/cli.ts search -q "performance marketing" --format table

# Marketing category, US-only filtering done by reading regionRestriction
bun run skills/remotive-search/cli/src/cli.ts search --category marketing --limit 20

# Head of Growth, last 14 days, both sources
bun run skills/remotive-search/cli/src/cli.ts search -q "head of growth" --source both --max-age-days 14
```

Query keywords align with `.claude/skills/job-scraper/search-queries.md`
(performance marketing, growth marketing, paid acquisition, demand generation, head of growth).

## Limitations

- ~24h listing delay (both sources).
- RemoteOK has no server-side search; the CLI filters the feed client-side by title/company/tags.
- Neither source covers LinkedIn / Workday / Indeed — use the `site:` WebSearch supplement in
  `search-queries.md` for those, then paste into `/apply`.
- Unofficial endpoints; shapes may drift. Failures degrade gracefully (clear stderr error, exit 1).
