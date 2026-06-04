# Job Scraper

**name:** job-scraper
**description:** Scrapes remote + LA job sources for new positions matching your profile. Deduplicates across runs. Triggers on: job scrape, find jobs, search jobs, new jobs, job search, scrape jobs, /scrape
**allowed-tools:** Read, Write, Edit, Glob, Grep, WebFetch, WebSearch, Agent, AskUserQuestion, Bash(bun run .agents/skills/remotive-search/cli/src/cli.ts *), Bash(bun run .agents/skills/ats-fetch/cli/src/cli.ts *)

---

## How It Works

This skill discovers remote listings via the **`remotive-search` CLI** (Remotive + RemoteOK public APIs) as the **primary** source, then **supplements** with targeted `site:` WebSearch queries for coverage those APIs don't reach (LinkedIn, Workday, specific ATS boards, LA-local roles). For any Greenhouse/Lever/Ashby listing it pulls the full description via the **`ats-fetch` CLI**. It deduplicates against previously seen jobs and the application tracker, and presents new matches with a quick fit assessment.

## Invocation

The user triggers this skill by saying things like:
- "Find new jobs"
- "Scrape for jobs"
- "Any new positions?"
- "/scrape"

Optional arguments:
- A focus area, e.g. "/scrape data science" or "/scrape geophysics"
- "broad" to run all search categories, e.g. "/scrape broad"

---

## Execution Steps

### Step 0: Load State

1. Read `job_scraper/seen_jobs.json` (create if missing - start with `{"seen": {}}`)
2. Read `job_search_tracker.csv` to extract already-applied companies+roles
3. Read `search-queries.md` (this directory) for the search strategy

### Step 1: Search

Follow the strategy in `search-queries.md`, which defines both the CLI keywords and the `site:` supplement.

**1a. PRIMARY — `remotive-search` CLI (remote listings).** Run the discovery CLI for the relevant keyword categories. By default run the top 3 priority categories; run all if the user said "broad"; if the user gave a focus area (e.g. "fintech"), prioritize that category's keywords.

```bash
bun run .agents/skills/remotive-search/cli/src/cli.ts search -q "<keywords>" --max-age-days 14 --format json
```

- Run once per keyword cluster from `search-queries.md` (e.g. `"performance marketing"`, `"head of growth"`, `"paid acquisition"`, `"demand generation"`).
- Parse the JSON `results` array directly — each item already has `title`, `company`, `location`, `regionRestriction`, `date`, `url`, `description`, `salary`, `source`. No WebFetch needed for these.
- One-time setup: if a CLI errors with a missing-module/`react` message, its deps aren't installed — run `bun install` in `.agents/skills/remotive-search/cli` (and `.agents/skills/ats-fetch/cli`) once, then retry.

**1b. SUPPLEMENT — `site:` WebSearch (coverage the APIs miss).** The Remotive/RemoteOK APIs are remote-only and don't index LinkedIn, Workday, Indeed, or LA-local postings. Run the `site:` queries from `search-queries.md` via **WebSearch** to cover those, targeting the configured geography (Remote US + Los Angeles) and the last 14 days.

### Step 2: Fetch & Parse

- **CLI results (Step 1a)** are already structured — use their fields directly; no fetch needed for the table. Only pull the full description when you actually evaluate a role (see below).
- **WebSearch supplement results (Step 1b)**: use `WebFetch` to retrieve the posting page and extract **job title**, **company**, **location**, **posting date** (or "recent"), **URL**, **key requirements** (brief), **application deadline** (if listed).
- **For any Greenhouse/Lever/Ashby URL** (from either source), prefer the `ats-fetch` CLI over WebFetch — it returns the clean full description and compensation:

```bash
bun run .agents/skills/ats-fetch/cli/src/cli.ts detail "<job-url>" --format plain
```

- Skip if the URL or company+title combo already exists in `seen_jobs.json`.
- Skip if the company+role already appears in `job_search_tracker.csv`.

### Step 3: Quick Fit Assessment

For each new job, do a rapid fit check (NOT the full evaluation from `04-job-evaluation.md` - just a quick signal):

- **High match**: Role directly involves your core skills
- **Medium match**: Role is adjacent to your experience
- **Low match**: Role requires significant skills you lack

### Step 4: Deduplicate & Store

1. Add ALL fetched jobs (new and skipped) to `seen_jobs.json` with structure:
```json
{
  "seen": {
    "<url_or_company_title_key>": {
      "title": "...",
      "company": "...",
      "url": "...",
      "first_seen": "YYYY-MM-DD",
      "fit": "high/medium/low",
      "status": "new/skipped/evaluated"
    }
  }
}
```
2. Only present jobs NOT already in the seen list or tracker.

### Step 5: Present Results

Present new jobs in a table sorted by fit (high first):

```
## New Job Matches - YYYY-MM-DD

Found X new positions (Y high, Z medium, W low match).

| # | Fit | Title | Company | Location | Deadline | URL |
|---|-----|-------|---------|----------|----------|-----|
| 1 | High | ... | ... | ... | ... | [Link](...) |

### High-Match Highlights
For each high-match job, add 2-3 bullet points:
- Why it matches your profile
- Key requirements to check
- Any red flags
```

After presenting, ask:
> "Want me to evaluate any of these in detail? Just give me the number(s)."

If the user picks a number, invoke the **job-application-assistant** skill workflow (fit evaluation first, then CV + cover letter if approved).

### Step 6: Update Tracker (Optional)

If the user decides to apply to any job, add a row to `job_search_tracker.csv`.

---

## Important Rules

1. **Never fabricate job postings.** Only present jobs found via actual WebSearch/WebFetch results.
2. **Respect deduplication.** Always check seen_jobs.json AND job_search_tracker.csv before presenting.
3. **Focus on configured geographic area.** Skip jobs that require relocation or are clearly outside commute range.
4. **Only open positions.** Skip postings with expired deadlines or those marked as closed.
5. **Be efficient with WebFetch.** Don't fetch every search result - use titles and snippets to pre-filter before fetching.
6. **Parallel searches.** Use the Agent tool or parallel WebSearch calls to speed up the search phase.
