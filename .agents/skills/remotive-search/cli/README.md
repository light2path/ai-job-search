# remotive-cli

Discover **remote** job listings via two public APIs (no authentication):

- **Remotive** — `GET https://remotive.com/api/remote-jobs?search={q}&category={c}&company_name={n}` (primary)
- **RemoteOK** — `GET https://remoteok.com/api` (fallback/supplement; first array element is a legal notice and is skipped)

> **Personal use only.** Fetches on demand; never stores or republishes listings. RemoteOK
> requires attribution — every record carries `source` and the original listing `url`.

## Install

```bash
cd skills/remotive-search/cli
bun install
```

## `search`

```bash
bun run src/cli.ts search [flags]
```

| Flag | Type | Default | Description |
|------|------|---------|-------------|
| `--query` / `-q` | string | — | Keyword search (title, skill, company) |
| `--category` | string | — | Remotive category slug (`marketing`, `sales`, `software-dev`, …) |
| `--company-name` | string | — | Filter to a specific company (Remotive only) |
| `--source` | enum | `auto` | `auto` \| `remotive` \| `remoteok` \| `both`. `auto` supplements with RemoteOK when Remotive returns < 5 hits |
| `--max-age-days` | number | — | Client-side recency filter |
| `--limit` | number | — | Cap total results emitted |
| `--format` | enum | `json` | `json` \| `table` \| `plain` |

### Response shape (`json`)

```json
{
  "meta": {
    "total": 24,
    "returned": 10,
    "sources": ["remotive"],
    "query": "performance marketing",
    "category": null,
    "companyName": null,
    "note": "Listings may be delayed up to ~24h. Remote-only sources; check regionRestriction for geo limits."
  },
  "results": [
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
  ]
}
```

When `sources` includes `remoteok`, `meta.attribution` is populated.

## Errors

Written to **stderr** as JSON; exit code `1`:

```json
{ "error": "Request timed out after 15000ms", "code": "TIMEOUT" }
{ "error": "Upstream returned a response that was not valid JSON", "code": "PARSE_ERROR" }
{ "error": "Request failed: 503 Service Unavailable", "code": "API_ERROR" }
```

## Notes & limitations

- ~24h listing delay (both sources).
- RemoteOK feed is filtered client-side (no server-side search param).
- Remote-only sources — neither covers LinkedIn/Workday/Indeed.
- Unofficial endpoints; response shapes are validated before parsing and may drift.
