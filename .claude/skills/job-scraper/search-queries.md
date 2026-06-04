# Search Queries for Job Scraper

<!-- Configured by /setup for Jeff Gonse. US market, remote-first. -->

> **Discovery strategy (two layers):**
> 1. **PRIMARY — `remotive-search` CLI.** Run the **CLI keyword clusters** below against the
>    Remotive + RemoteOK public APIs for remote listings:
>    `bun run .agents/skills/remotive-search/cli/src/cli.ts search -q "<keywords>" --max-age-days 14 --format json`
> 2. **SUPPLEMENT — `site:` WebSearch.** The APIs are remote-only and don't index LinkedIn,
>    Workday, Indeed, or LA-local roles. Run the `site:` query categories below via WebSearch to
>    cover those. For any Greenhouse/Lever/Ashby URL surfaced by either layer, pull the full
>    description with `ats-fetch`:
>    `bun run .agents/skills/ats-fetch/cli/src/cli.ts detail "<job-url>" --format plain`
>
> You can still paste any posting directly into `/apply`.

## CLI Keyword Clusters (remotive-search — primary)

Run one `search` per cluster (priority order matches the `site:` categories below):

```
"performance marketing"
"growth marketing"
"head of growth"
"paid acquisition"
"demand generation"
"director performance marketing"
```

Filter the JSON `results` by `regionRestriction` for US eligibility, and read `salary` against
the compensation filter below. Then run the `site:` supplement for non-API coverage:

## Search Sites

Primary (chosen by Jeff):
- **builtinla.com** / **builtin.com** - LA tech & startup growth-marketing roles
- **indeed.com** - broad coverage, higher volume to filter
- **Company career pages** - direct Greenhouse / Lever / Ashby postings at target companies

Secondary (standard for director-level roles, optional):
- **linkedin.com/jobs** - filter to Remote (US) and Los Angeles

## Work-Mode Emphasis (remote-first)

Run every query in a **remote (US)** variant first, then an **LA** variant. Remote is the primary
mode and must never be deprioritized vs. LA-local. Append `remote` / `"remote"` to queries, and
separately `"Los Angeles"`.

## Query Categories

### Priority 1: Head of Growth / Director-VP Performance Marketing

Strongest and most desired direction.

```
site:linkedin.com/jobs "Head of Growth" remote
site:linkedin.com/jobs ("Director of Performance Marketing" OR "VP Performance Marketing") remote
site:builtin.com ("Head of Growth" OR "Director, Growth") "Los Angeles" OR remote
site:indeed.com ("VP Marketing" OR "Director Performance Marketing") remote
site:lever.co OR site:greenhouse.io "Head of Growth" remote
```

### Priority 2: Domain - Paid Acquisition (Search/Social) at scale

Where the $15M+ track record is strongest.

```
site:linkedin.com/jobs ("Director Paid Media" OR "Head of Paid Acquisition") remote
site:indeed.com "Paid Search" director (SaaS OR ecommerce OR fintech) remote
site:builtin.com ("paid acquisition" OR "performance marketing") "Los Angeles"
```

### Priority 3: Senior Performance Marketing Manager / player-coach

Strong senior-IC / player-coach roles (incl. equity-heavy startups, $150k+ band).

```
site:linkedin.com/jobs "Senior Performance Marketing Manager" remote
site:indeed.com ("Growth Marketing Manager" OR "Performance Marketing Manager") senior remote
site:greenhouse.io ("Senior Growth" OR "Performance Marketing Lead") remote
```

### Priority 4: Growth / Marketing Technology leaning

Roles that leverage the Python / attribution / AI-systems angle.

```
site:linkedin.com/jobs ("Growth Engineering" OR "Marketing Technology" lead) remote
site:indeed.com "marketing analytics" OR "attribution" director remote
```

## Sector Weighting

When ranking results, weight toward (in order): **D2C / e-commerce**, **SaaS / B2B**, **fintech**.
These match where Jeff has scaled acquisition (Shopify, SaaS/B2B clients, TransUnion / Dun & Bradstreet / Xe.com).

## Location & Work-Mode Filter

- **Remote (US):** IDEAL - primary preference, never deprioritize
- **Los Angeles metro (onsite/hybrid):** ACCEPTABLE, but only worth it for an outstanding role
- **Onsite/hybrid outside LA:** REJECT (deal-breaker)
- **Requires relocation:** REJECT (deal-breaker)

## Compensation Filter

- Auto-flag roles below **$150k base**.
- Do **not** auto-flag the **$150k-$180k** band - strong senior-manager / player-coach roles at
  equity-heavy startups live there and are in scope.

## Date Filter

Only include jobs posted within the last 14 days, or with an application deadline that has not yet
passed. If a posting date cannot be determined, include it but flag as "date unknown".

## Adapting Queries

If the user specifies a focus area, select queries from the matching category and also generate 2-3
custom queries for that focus. For example:
- "/scrape fintech" -> Priority 1/2 queries scoped to fintech + 2-3 custom fintech queries
