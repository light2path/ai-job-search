// Discovery layer for remote job listings.
//
// Sources (both public, no auth):
//   - Remotive   https://remotive.com/api/remote-jobs   (primary)
//   - RemoteOK   https://remoteok.com/api                (fallback / supplement)
//
// TERMS — personal use only. These APIs are for personal, on-demand use. Do NOT
// store-and-republish listings: this CLI fetches on demand and never caches results
// to disk. RemoteOK additionally requires attribution and a link back to the original
// listing URL — we always emit `source` and the original `url` for every record.

export const REMOTIVE_BASE = "https://remotive.com/api/remote-jobs"
export const REMOTEOK_BASE = "https://remoteok.com/api"

// Polite, identifiable User-Agent. RemoteOK blocks requests without one.
const USER_AGENT = "ai-job-search-cli/1.0 (personal use; +https://github.com/MadsLorentzen/ai-job-search)"

const TIMEOUT_MS = 15_000

export function writeError(error: string, code: string): void {
  process.stderr.write(JSON.stringify({ error, code }) + "\n")
}

/**
 * Fetch JSON with a timeout, a polite User-Agent, and ONE gentle retry on
 * transient errors (429 / 5xx). No retry storms — at most two attempts total.
 */
export async function apiFetch<T>(url: string): Promise<T> {
  let lastErr: Error | null = null
  for (let attempt = 0; attempt < 2; attempt++) {
    if (attempt > 0) await new Promise((r) => setTimeout(r, 800))
    let response: Response
    try {
      response = await fetch(url, {
        headers: {
          "User-Agent": USER_AGENT,
          Accept: "application/json",
        },
        redirect: "follow",
        signal: AbortSignal.timeout(TIMEOUT_MS),
      })
    } catch (e) {
      lastErr = e instanceof Error ? e : new Error(String(e))
      if (lastErr.name === "TimeoutError" || lastErr.name === "AbortError") {
        lastErr = new Error(`Request timed out after ${TIMEOUT_MS}ms`)
      }
      continue
    }
    if (response.status === 429 || response.status >= 500) {
      lastErr = new Error(`Upstream returned ${response.status} ${response.statusText}`)
      continue
    }
    if (!response.ok) {
      throw new Error(`Request failed: ${response.status} ${response.statusText}`)
    }
    try {
      return (await response.json()) as T
    } catch {
      throw new Error("Upstream returned a response that was not valid JSON")
    }
  }
  throw lastErr ?? new Error("Request failed")
}

export function decodeHtmlEntities(text: string): string {
  return text
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#0?39;/g, "'")
    .replace(/&apos;/g, "'")
    .replace(/&nbsp;/g, " ")
    .replace(/&#x([0-9a-fA-F]+);/g, (_, h) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(parseInt(d, 10)))
}

/** Strip HTML tags and collapse whitespace into a clean one-line-ish excerpt. */
export function stripHtml(html: string): string {
  return decodeHtmlEntities(
    html
      .replace(/<\s*(br|\/p|\/div|\/li|\/h[1-6])\s*\/?>/gi, " ")
      .replace(/<[^>]+>/g, " ")
  )
    .replace(/\s+/g, " ")
    .trim()
}

function excerpt(html: string | null | undefined, max = 300): string | null {
  if (!html) return null
  const text = stripHtml(html)
  if (!text) return null
  return text.length > max ? text.slice(0, max).trimEnd() + "…" : text
}

/** ISO datetime / date string -> YYYY-MM-DD (or null). */
function toDate(value: string | number | null | undefined): string | null {
  if (value === null || value === undefined) return null
  const s = String(value)
  const m = s.match(/^(\d{4}-\d{2}-\d{2})/)
  if (m) return m[1]
  return null
}

export interface JobCard {
  id: string
  title: string
  company: string | null
  companyUrl: string | null
  location: string | null
  date: string | null
  url: string
  description: string | null
  // Discovery-layer extensions (remote sources are remote by definition, but the
  // region restriction is what actually matters for filtering — e.g. "USA Only").
  salary: string | null
  jobType: string | null
  tags: string[]
  remote: boolean
  regionRestriction: string | null
  source: "remotive" | "remoteok"
}

// ---- Remotive ----------------------------------------------------------------

interface RemotiveJob {
  id: number
  url: string
  title: string
  company_name: string
  category: string
  tags: string[]
  job_type: string
  publication_date: string
  candidate_required_location: string
  salary: string
  description: string
}

interface RemotiveResponse {
  "job-count": number
  jobs: RemotiveJob[]
}

export async function fetchRemotive(opts: {
  query?: string
  category?: string
  companyName?: string
}): Promise<JobCard[]> {
  const params = new URLSearchParams()
  if (opts.query) params.set("search", opts.query)
  if (opts.category) params.set("category", opts.category)
  if (opts.companyName) params.set("company_name", opts.companyName)
  const url = params.toString() ? `${REMOTIVE_BASE}?${params}` : REMOTIVE_BASE

  const data = await apiFetch<RemotiveResponse>(url)
  if (!data || !Array.isArray(data.jobs)) {
    throw new Error("Unexpected response shape from Remotive (no jobs array)")
  }
  return data.jobs.map((j) => normalizeRemotive(j))
}

function normalizeRemotive(j: RemotiveJob): JobCard {
  const region = (j.candidate_required_location || "").trim() || null
  return {
    id: `remotive-${j.id}`,
    title: (j.title || "").trim(),
    company: (j.company_name || "").trim() || null,
    companyUrl: null,
    location: region,
    date: toDate(j.publication_date),
    url: j.url,
    description: excerpt(j.description),
    salary: (j.salary || "").trim() || null,
    jobType: (j.job_type || "").trim() || null,
    tags: Array.isArray(j.tags) ? j.tags : [],
    remote: true,
    regionRestriction: region,
    source: "remotive",
  }
}

// ---- RemoteOK ----------------------------------------------------------------

interface RemoteOKLegal {
  legal: string
  last_updated?: number
}
interface RemoteOKJob {
  id: string
  slug?: string
  date: string
  company: string
  position: string
  tags?: string[]
  description?: string
  location?: string
  url: string
  apply_url?: string
  salary_min?: number
  salary_max?: number
}

function formatSalary(min?: number, max?: number): string | null {
  const fmt = (n: number) => `$${Math.round(n).toLocaleString("en-US")}`
  if (min && max) return `${fmt(min)} - ${fmt(max)}`
  if (min) return `${fmt(min)}+`
  if (max) return `up to ${fmt(max)}`
  return null
}

export async function fetchRemoteOK(opts: { query?: string }): Promise<JobCard[]> {
  // RemoteOK has no server-side search param on the public feed — fetch the feed
  // and filter client-side against title/company/tags.
  const data = await apiFetch<(RemoteOKLegal | RemoteOKJob)[]>(REMOTEOK_BASE)
  if (!Array.isArray(data) || data.length === 0) {
    throw new Error("Unexpected response shape from RemoteOK (expected a non-empty array)")
  }
  // The FIRST array element is a legal/metadata notice — skip it (per RemoteOK terms).
  const jobs = data.slice(1).filter((x): x is RemoteOKJob => !!x && "position" in x)

  const q = (opts.query || "").toLowerCase().trim()
  const matched = q
    ? jobs.filter((j) => {
        const hay = [j.position, j.company, ...(j.tags ?? [])].join(" ").toLowerCase()
        return q.split(/\s+/).every((term) => hay.includes(term))
      })
    : jobs

  return matched.map((j) => normalizeRemoteOK(j))
}

function normalizeRemoteOK(j: RemoteOKJob): JobCard {
  const region = (j.location || "").trim() || null
  return {
    id: `remoteok-${j.id}`,
    title: (j.position || "").trim(),
    company: (j.company || "").trim() || null,
    companyUrl: null,
    location: region,
    date: toDate(j.date),
    // Attribution: link back to the original RemoteOK listing (required by their terms).
    url: j.url,
    description: excerpt(j.description),
    salary: formatSalary(j.salary_min, j.salary_max),
    jobType: null,
    tags: Array.isArray(j.tags) ? j.tags : [],
    remote: true,
    regionRestriction: region,
    source: "remoteok",
  }
}

// ---- shared post-processing --------------------------------------------------

export function filterByAge(cards: JobCard[], maxAgeDays: number | undefined, today: Date): JobCard[] {
  if (!maxAgeDays || maxAgeDays <= 0) return cards
  const cutoff = today.getTime() - maxAgeDays * 86_400_000
  return cards.filter((c) => {
    if (!c.date) return true // keep undated rather than silently dropping
    const t = Date.parse(c.date)
    return Number.isNaN(t) ? true : t >= cutoff
  })
}
