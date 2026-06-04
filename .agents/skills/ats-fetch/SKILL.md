---
name: ats-fetch
version: 1.0.0
description: >
  Use this skill whenever the user has a Greenhouse, Lever, or Ashby job-board link (or
  board token) and wants the FULL job description — to read a specific posting, list every
  open role on a company's board, or pull clean description text to feed into /apply. This
  is the full-description layer of the job-application workflow: given any
  boards.greenhouse.io / jobs.lever.co / jobs.ashbyhq.com URL it auto-detects the ATS,
  extracts the board token and job ID, and returns clean plaintext/markdown (no HTML, no
  entities) plus compensation when available. Trigger phrases include: greenhouse job,
  lever job, ashby job, fetch job description, full job posting, get the JD, open roles at
  this company, list jobs on this board, boards.greenhouse.io, jobs.lever.co,
  jobs.ashbyhq.com, pull this job description, clean job description for my application,
  what does this posting say, scrape this ATS board (public API, no auth).
context: fork
allowed-tools: Bash(bun run skills/ats-fetch/cli/src/cli.ts *)
---

# ATS Fetch Skill

Given any **Greenhouse / Lever / Ashby** job-board URL or board token, return the full,
clean job description (markdown/plaintext) for **/apply**. All endpoints are public — no auth:

| ATS | Detected hosts | API |
|-----|----------------|-----|
| Greenhouse | `boards.greenhouse.io`, `job-boards.greenhouse.io`, `boards-api.greenhouse.io` | `boards-api.greenhouse.io/v1/boards/{token}/jobs[?content=true]` |
| Lever | `jobs.lever.co`, `api.lever.co` | `api.lever.co/v0/postings/{company}[/{id}]?mode=json` |
| Ashby | `jobs.ashbyhq.com`, `api.ashbyhq.com` | `api.ashbyhq.com/posting-api/job-board/{name}?includeCompensation=true` |

The description is unescaped and converted to clean markdown — **no HTML tags, no entity
garbage** — so it can be fed straight to `/apply`. Compensation is included when the API
exposes it (Ashby `includeCompensation`, Lever `salaryRange`, Greenhouse pay ranges).

## Commands

### `list` — all open jobs on a board

```bash
bun run skills/ats-fetch/cli/src/cli.ts list <board-url-or-token> [flags]
```

| Flag | Description |
|------|-------------|
| `--ats` | `greenhouse` \| `lever` \| `ashby` — required only for a bare token (auto-detected from a URL) |
| `--remote-only` | Only include jobs detected as remote |
| `--limit` | Cap jobs emitted |
| `--format` | `json` (default), `table`, `plain` |

### `detail` — one job's full description

```bash
bun run skills/ats-fetch/cli/src/cli.ts detail <job-url-or-token> [flags]
```

| Flag | Description |
|------|-------------|
| `--ats` | ATS type (only needed for a bare token) |
| `--job-id` | Job ID — only needed when the URL/token doesn't already contain it |
| `--format` | `json` (default) or `plain` (prints the clean description, ideal for /apply) |

## Examples

```bash
# List remote roles on a Greenhouse board
bun run skills/ats-fetch/cli/src/cli.ts list https://boards.greenhouse.io/gitlab --remote-only --format table

# One Greenhouse job, clean text for /apply
bun run skills/ats-fetch/cli/src/cli.ts detail "https://boards.greenhouse.io/gitlab/jobs/8503792002" --format plain

# Lever board + a specific posting
bun run skills/ats-fetch/cli/src/cli.ts list https://jobs.lever.co/mistral
bun run skills/ats-fetch/cli/src/cli.ts detail https://jobs.lever.co/mistral/<job-id>

# Ashby (bare token + explicit ATS), with compensation
bun run skills/ats-fetch/cli/src/cli.ts list Ashby --ats ashby
bun run skills/ats-fetch/cli/src/cli.ts detail https://jobs.ashbyhq.com/Ashby/<job-id>
```

## Output

`detail --format json` returns:

```json
{
  "id": "8503792002",
  "title": "Account Executive - Italy",
  "company": "GitLab",
  "location": "Remote, Italy",
  "url": "https://job-boards.greenhouse.io/gitlab/jobs/8503792002",
  "applyUrl": "https://job-boards.greenhouse.io/gitlab/jobs/8503792002",
  "remote": true,
  "workplaceType": "remote",
  "department": "EMEA - Commercial",
  "team": null,
  "employmentType": null,
  "deadline": null,
  "compensation": "€76K – €185K • Offers Equity",
  "updated": "2026-05-22",
  "source": "greenhouse",
  "description": "GitLab is the intelligent orchestration platform… (clean markdown)"
}
```

Errors are written to **stderr** as `{ "error": "...", "code": "..." }`; exit code `1`.

## Typical flow with the other skills

1. **remotive-search** surfaces a listing with its `url`.
2. If that listing lives on Greenhouse/Lever/Ashby, run **ats-fetch detail** on the URL.
3. Pipe `detail --format plain` text into **/apply**.

## Limitations

- Workday / LinkedIn / Indeed postings are **not** supported — paste those into `/apply` manually.
- Greenhouse `list` has no descriptions (use `detail`); department only appears on `detail`.
- Unofficial endpoints; response shapes are validated before parsing and may drift over time.
