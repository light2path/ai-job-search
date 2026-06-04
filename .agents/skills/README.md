# Job-search CLI skills

Two self-contained Bun + `@bunli/core` CLIs power the job-discovery and full-description
layers of the application workflow. Each is a "fork-context" skill (`SKILL.md` frontmatter
with `allowed-tools: Bash(bun run skills/<name>/cli/src/cli.ts *)`) and is invoked the same
way the previous Danish portal CLIs were:

```bash
bun run skills/<skill>/cli/src/cli.ts <command> [flags]
```

> These two tools **replace** the former Danish portal CLIs (Jobindex, Jobnet, Jobbank,
> Jobdanmark), which targeted the Danish market and no longer apply to this US, remote-first
> workspace. The framework's `/scrape` and `/apply` flows are unchanged in their interface.

Output is JSON on stdout (default); errors are `{ "error", "code" }` on stderr with exit
code `1`. Both ship a `--format` flag. Install deps once per CLI with `bun install` in the
`cli/` directory.

> ⚠️ **This directory is gitignored at the repo level** (`.gitignore` has `.agents/`). Existing
> tracked files commit normally, but any **new** file added to a skill here is invisible to git
> until you `git add -f <path>`. A plain `git add` / `git commit -a` will **silently skip it**.
> When adding files to these CLIs, force-add the new source files explicitly — and never
> force-add `node_modules/` or `bun.lock` (both separately ignored, install-on-demand).

---

## 1. `remotive-search` — discovery layer

Discovers **remote** listings from the Remotive (primary) and RemoteOK (supplement) public
APIs. Personal, on-demand use only — never stores or republishes listings; emits `source` +
original `url` to preserve RemoteOK attribution.

```bash
bun run skills/remotive-search/cli/src/cli.ts search [flags]
```

| Flag | Default | Description |
|------|---------|-------------|
| `--query` / `-q` | — | Keyword search (title/skill/company) |
| `--category` | — | Remotive category slug (`marketing`, `sales`, `software-dev`, …) |
| `--company-name` | — | Filter to a company (Remotive only) |
| `--source` | `auto` | `auto` \| `remotive` \| `remoteok` \| `both` (`auto` supplements with RemoteOK when Remotive is thin) |
| `--max-age-days` | — | Client-side recency filter |
| `--limit` | — | Cap results |
| `--format` | `json` | `json` \| `table` \| `plain` |

Emits `{ meta, results }` where each result carries `regionRestriction` (e.g. `"USA Only"`)
for geo filtering. See `remotive-search/cli/README.md`.

## 2. `ats-fetch` — full-description layer

Given any **Greenhouse / Lever / Ashby** board URL or token, lists open jobs or returns one
job's full, clean description (markdown — no HTML/entities) for `/apply`. Compensation is
included when the API exposes it.

```bash
bun run skills/ats-fetch/cli/src/cli.ts list   <board-url-or-token> [--ats …] [--remote-only] [--limit N] [--format json|table|plain]
bun run skills/ats-fetch/cli/src/cli.ts detail <job-url-or-token>   [--ats …] [--job-id ID] [--format json|plain]
```

ATS is auto-detected from the host; a bare token needs `--ats greenhouse|lever|ashby`. See
`ats-fetch/cli/README.md`.

---

## Typical flow

1. `remotive-search search -q "performance marketing"` → shortlist with listing URLs.
2. For a listing on Greenhouse/Lever/Ashby: `ats-fetch detail <url> --format plain` → clean JD.
3. Paste that text (or hand the URL) to `/apply`.

## Known limitations

- **Remotive ~24h delay** — listings can lag up to a day.
- **Remote-only sources** — Remotive/RemoteOK return remote roles only; check `regionRestriction` for geo limits.
- **No LinkedIn / Workday / Indeed** — no public, no-auth API. Postings on those (or any
  unsupported ATS) must be **pasted into `/apply` manually**. The `site:` WebSearch queries in
  `.claude/skills/job-scraper/search-queries.md` remain the documented supplement for that coverage.
- **Unofficial endpoints** — Remotive/RemoteOK/Greenhouse/Lever/Ashby APIs are undocumented for
  stability. Response shapes are validated before parsing; on drift the tools fail with a clear
  stderr error (exit 1) rather than a stack trace. Reasonable 15s timeouts, one gentle retry, polite User-Agent.
