// ATS full-description layer.
//
// Given any Greenhouse / Lever / Ashby job-board URL or token, return the full, clean
// job description (plaintext/markdown) for /apply. All endpoints are public, no auth:
//
//   Greenhouse  https://boards-api.greenhouse.io/v1/boards/{token}/jobs[?content=true]
//   Lever       https://api.lever.co/v0/postings/{company}[/{id}]?mode=json
//   Ashby       https://api.ashbyhq.com/posting-api/job-board/{name}?includeCompensation=true
//
// These are unofficial/undocumented-stability endpoints — we validate response shape
// before parsing and fail with a clear message rather than a stack trace.

const USER_AGENT = "ai-job-search-cli/1.0 (personal use; +https://github.com/MadsLorentzen/ai-job-search)"
const TIMEOUT_MS = 15_000

export type Ats = "greenhouse" | "lever" | "ashby"

export function writeError(error: string, code: string): void {
  process.stderr.write(JSON.stringify({ error, code }) + "\n")
}

export async function apiFetch<T>(url: string): Promise<T> {
  let lastErr: Error | null = null
  for (let attempt = 0; attempt < 2; attempt++) {
    if (attempt > 0) await new Promise((r) => setTimeout(r, 800))
    let response: Response
    try {
      response = await fetch(url, {
        headers: { "User-Agent": USER_AGENT, Accept: "application/json" },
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
    if (response.status === 404) throw new Error("Board or job not found (404)")
    if (response.status === 429 || response.status >= 500) {
      lastErr = new Error(`Upstream returned ${response.status} ${response.statusText}`)
      continue
    }
    if (!response.ok) throw new Error(`Request failed: ${response.status} ${response.statusText}`)
    try {
      return (await response.json()) as T
    } catch {
      throw new Error("Upstream returned a response that was not valid JSON")
    }
  }
  throw lastErr ?? new Error("Request failed")
}

// ---- ATS / URL detection -----------------------------------------------------

export interface Target {
  ats: Ats
  board: string // token / company slug / board name
  jobId?: string
}

/**
 * Resolve an input (full URL or bare token) into { ats, board, jobId? }.
 * For a bare token, `explicitAts` must be supplied (via --ats).
 */
export function resolveTarget(input: string, explicitAts?: Ats): Target {
  const raw = input.trim()

  // Bare token (no scheme, no dots that look like a host, no slashes)
  const looksLikeUrl = /^https?:\/\//i.test(raw) || /\.[a-z]{2,}/i.test(raw)
  if (!looksLikeUrl) {
    if (!explicitAts) {
      throw new Error(
        `"${raw}" looks like a bare board token — pass --ats greenhouse|lever|ashby to disambiguate`
      )
    }
    return { ats: explicitAts, board: raw }
  }

  let url: URL
  try {
    url = new URL(raw.replace(/^http:/i, "https:"))
  } catch {
    throw new Error(`Could not parse "${raw}" as a URL`)
  }
  const host = url.hostname.toLowerCase()
  const parts = url.pathname.split("/").filter(Boolean)

  // Greenhouse: boards.greenhouse.io/{token}/jobs/{id}, job-boards.greenhouse.io/{token}/jobs/{id},
  //             boards-api.greenhouse.io/v1/boards/{token}/jobs/{id}
  if (host.endsWith("greenhouse.io")) {
    if (parts[0] === "v1" && parts[1] === "boards") {
      return { ats: "greenhouse", board: parts[2], jobId: parts[4] }
    }
    const jobsIdx = parts.indexOf("jobs")
    const board = parts[0]
    const jobId = jobsIdx >= 0 ? parts[jobsIdx + 1] : undefined
    if (!board) throw new Error(`Could not extract a Greenhouse board token from "${raw}"`)
    return { ats: "greenhouse", board, jobId }
  }

  // Lever: jobs.lever.co/{company}/{id}, api.lever.co/v0/postings/{company}/{id}
  if (host.endsWith("lever.co")) {
    if (parts[0] === "v0" && parts[1] === "postings") {
      return { ats: "lever", board: parts[2], jobId: parts[3] }
    }
    const board = parts[0]
    if (!board) throw new Error(`Could not extract a Lever company slug from "${raw}"`)
    return { ats: "lever", board, jobId: parts[1] }
  }

  // Ashby: jobs.ashbyhq.com/{name}/{id}, api.ashbyhq.com/posting-api/job-board/{name}
  if (host.endsWith("ashbyhq.com")) {
    const jbIdx = parts.indexOf("job-board")
    if (jbIdx >= 0) {
      return { ats: "ashby", board: parts[jbIdx + 1], jobId: parts[jbIdx + 2] }
    }
    const board = parts[0]
    if (!board) throw new Error(`Could not extract an Ashby board name from "${raw}"`)
    return { ats: "ashby", board, jobId: parts[1] }
  }

  if (explicitAts) return { ats: explicitAts, board: parts[0] ?? host, jobId: parts[1] }
  throw new Error(
    `Unrecognized ATS host "${host}". Supported: greenhouse.io, lever.co, ashbyhq.com (or pass --ats)`
  )
}

// ---- HTML -> clean markdown/plaintext ---------------------------------------

function decodeEntities(text: string): string {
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

/**
 * Convert an HTML job description to clean markdown-ish plaintext.
 * Handles entity-escaped HTML (Greenhouse returns `&lt;p&gt;...`) by decoding once
 * to expose tags, converting structure, then decoding any remaining entities.
 */
export function htmlToMarkdown(input: string | null | undefined): string {
  if (!input) return ""
  let html = input
  // Greenhouse double-encodes its HTML; decode once if tags are still escaped.
  if (/&lt;|&gt;/.test(html) && !/<[a-z/!][^>]*>/i.test(html)) {
    html = decodeEntities(html)
  }

  let out = html
    .replace(/<\s*(script|style)[^>]*>[\s\S]*?<\/\s*\1\s*>/gi, "")
    .replace(/<\s*br\s*\/?>/gi, "\n")
    .replace(/<\s*\/\s*(p|div)\s*>/gi, "\n\n")
    .replace(/<\s*li[^>]*>/gi, "\n- ")
    .replace(/<\s*\/\s*li\s*>/gi, "")
    .replace(/<\s*\/\s*(ul|ol)\s*>/gi, "\n")
    .replace(/<\s*h[1-6][^>]*>/gi, "\n\n## ")
    .replace(/<\s*\/\s*h[1-6]\s*>/gi, "\n")
    .replace(/<\s*(strong|b)(\s[^>]*)?>/gi, "**")
    .replace(/<\s*\/\s*(strong|b)\s*>/gi, "**")
    .replace(/<\s*(em|i)(\s[^>]*)?>/gi, "*")
    .replace(/<\s*\/\s*(em|i)\s*>/gi, "*")
    .replace(/<[^>]+>/g, "") // strip any remaining tags

  out = decodeEntities(out)

  // Tidy whitespace: trim each line, collapse 3+ blank lines to 2.
  out = out
    .split("\n")
    .map((l) => l.replace(/[ \t]+/g, " ").trimEnd())
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim()

  return out
}

// ---- normalized output -------------------------------------------------------

export interface JobListing {
  id: string
  title: string
  location: string | null
  url: string
  applyUrl: string | null
  remote: boolean
  workplaceType: string | null
  department: string | null
  team: string | null
  employmentType: string | null
  updated: string | null
  source: Ats
}

export interface JobDetail extends JobListing {
  company: string | null
  deadline: string | null
  compensation: string | null
  description: string // clean markdown/plaintext
}

function looksRemote(...vals: (string | null | undefined)[]): boolean {
  return vals.some((v) => typeof v === "string" && /remote/i.test(v))
}

function toDate(value: string | number | null | undefined): string | null {
  if (value === null || value === undefined) return null
  if (typeof value === "number") {
    // epoch ms or s
    const ms = value > 1e12 ? value : value * 1000
    return new Date(ms).toISOString().slice(0, 10)
  }
  const m = String(value).match(/^(\d{4}-\d{2}-\d{2})/)
  return m ? m[1] : null
}

// ===== Greenhouse =============================================================

interface GhJob {
  id: number
  title: string
  location?: { name?: string }
  absolute_url: string
  updated_at?: string
  content?: string
  company_name?: string
  departments?: { name?: string }[]
  offices?: { name?: string }[]
  metadata?: { name?: string; value?: unknown }[]
  pay_input_ranges?: { min_cents?: number; max_cents?: number; currency_type?: string; title?: string }[]
}

export async function ghList(board: string): Promise<JobListing[]> {
  const data = await apiFetch<{ jobs?: GhJob[] }>(
    `https://boards-api.greenhouse.io/v1/boards/${encodeURIComponent(board)}/jobs`
  )
  if (!data || !Array.isArray(data.jobs)) throw new Error("Unexpected Greenhouse response (no jobs array)")
  return data.jobs.map(ghListing)
}

export async function ghDetail(board: string, jobId: string): Promise<JobDetail> {
  const j = await apiFetch<GhJob>(
    `https://boards-api.greenhouse.io/v1/boards/${encodeURIComponent(board)}/jobs/${encodeURIComponent(jobId)}?content=true`
  )
  if (!j || typeof j.id === "undefined") throw new Error("Unexpected Greenhouse job response")
  return {
    ...ghListing(j),
    company: j.company_name ?? null,
    deadline: null,
    compensation: ghCompensation(j),
    description: htmlToMarkdown(j.content),
  }
}

function ghListing(j: GhJob): JobListing {
  const loc = j.location?.name ?? null
  return {
    id: String(j.id),
    title: j.title ?? "",
    location: loc,
    url: j.absolute_url,
    applyUrl: j.absolute_url,
    remote: looksRemote(loc),
    workplaceType: looksRemote(loc) ? "remote" : null,
    department: j.departments?.[0]?.name ?? null,
    team: null,
    employmentType: null,
    updated: toDate(j.updated_at),
    source: "greenhouse",
  }
}

function ghCompensation(j: GhJob): string | null {
  const r = j.pay_input_ranges?.[0]
  if (r && (r.min_cents || r.max_cents)) {
    const cur = r.currency_type ?? "USD"
    const fmt = (c?: number) => (c ? `${cur} ${(c / 100).toLocaleString("en-US")}` : "?")
    return `${fmt(r.min_cents)} - ${fmt(r.max_cents)}`
  }
  return null
}

// ===== Lever ==================================================================

interface LeverPosting {
  id: string
  text: string
  categories?: { commitment?: string; location?: string; team?: string; department?: string; allLocations?: string[] }
  workplaceType?: string
  createdAt?: number
  descriptionPlain?: string
  description?: string
  additionalPlain?: string
  additional?: string
  lists?: { text?: string; content?: string }[]
  hostedUrl?: string
  applyUrl?: string
  country?: string
  salaryRange?: { min?: number; max?: number; currency?: string; interval?: string }
  salaryDescriptionPlain?: string
}

export async function leverList(board: string): Promise<JobListing[]> {
  const data = await apiFetch<LeverPosting[]>(
    `https://api.lever.co/v0/postings/${encodeURIComponent(board)}?mode=json`
  )
  if (!Array.isArray(data)) throw new Error("Unexpected Lever response (expected an array)")
  return data.map(leverListing)
}

export async function leverDetail(board: string, jobId: string): Promise<JobDetail> {
  const j = await apiFetch<LeverPosting>(
    `https://api.lever.co/v0/postings/${encodeURIComponent(board)}/${encodeURIComponent(jobId)}?mode=json`
  )
  if (!j || !j.id) throw new Error("Unexpected Lever job response")
  return leverDetailFrom(j)
}

function leverDetailFrom(j: LeverPosting): JobDetail {
  // Assemble the full description: opening + body + each named list + additional notes.
  const sections: string[] = []
  if (j.descriptionPlain || j.description) sections.push(htmlToMarkdown(j.description ?? j.descriptionPlain))
  for (const l of j.lists ?? []) {
    if (l.text) sections.push(`## ${l.text}`)
    if (l.content) sections.push(htmlToMarkdown(l.content))
  }
  if (j.additional || j.additionalPlain) sections.push(htmlToMarkdown(j.additional ?? j.additionalPlain))
  return { ...leverListing(j), company: null, deadline: null, compensation: leverComp(j), description: sections.join("\n\n").trim() }
}

function leverListing(j: LeverPosting): JobListing {
  const loc = j.categories?.location ?? j.categories?.allLocations?.join(", ") ?? null
  const wt = j.workplaceType ?? null
  return {
    id: j.id,
    title: j.text ?? "",
    location: loc,
    url: j.hostedUrl ?? "",
    applyUrl: j.applyUrl ?? j.hostedUrl ?? null,
    remote: looksRemote(wt, loc, ...(j.categories?.allLocations ?? [])),
    workplaceType: wt,
    department: j.categories?.department ?? null,
    team: j.categories?.team ?? null,
    employmentType: j.categories?.commitment ?? null,
    updated: toDate(j.createdAt),
    source: "lever",
  }
}

function leverComp(j: LeverPosting): string | null {
  if (j.salaryRange && (j.salaryRange.min || j.salaryRange.max)) {
    const cur = j.salaryRange.currency ?? "USD"
    const iv = j.salaryRange.interval ? ` / ${j.salaryRange.interval}` : ""
    const fmt = (n?: number) => (n ? `${cur} ${n.toLocaleString("en-US")}` : "?")
    return `${fmt(j.salaryRange.min)} - ${fmt(j.salaryRange.max)}${iv}`
  }
  return j.salaryDescriptionPlain?.trim() || null
}

// ===== Ashby ==================================================================

interface AshbyJob {
  id: string
  title: string
  department?: string
  team?: string
  employmentType?: string
  location?: string
  secondaryLocations?: { location?: string }[]
  publishedAt?: string
  isListed?: boolean
  isRemote?: boolean
  workplaceType?: string
  jobUrl?: string
  applyUrl?: string
  descriptionHtml?: string
  descriptionPlain?: string
  compensation?: {
    compensationTierSummary?: string
    scrapeableCompensationSalarySummary?: string
  }
}

async function ashbyFetchBoard(board: string): Promise<AshbyJob[]> {
  const data = await apiFetch<{ jobs?: AshbyJob[] }>(
    `https://api.ashbyhq.com/posting-api/job-board/${encodeURIComponent(board)}?includeCompensation=true`
  )
  if (!data || !Array.isArray(data.jobs)) throw new Error("Unexpected Ashby response (no jobs array)")
  return data.jobs
}

export async function ashbyList(board: string): Promise<JobListing[]> {
  const jobs = await ashbyFetchBoard(board)
  // Only surface listed (publicly visible) jobs.
  return jobs.filter((j) => j.isListed !== false).map(ashbyListing)
}

export async function ashbyDetail(board: string, jobId: string): Promise<JobDetail> {
  const jobs = await ashbyFetchBoard(board)
  const j = jobs.find((x) => x.id === jobId)
  if (!j) throw new Error(`Job ${jobId} not found on Ashby board "${board}" (it may be unlisted)`)
  return {
    ...ashbyListing(j),
    company: null,
    deadline: null,
    compensation:
      j.compensation?.compensationTierSummary ||
      j.compensation?.scrapeableCompensationSalarySummary ||
      null,
    description: htmlToMarkdown(j.descriptionHtml ?? j.descriptionPlain),
  }
}

function ashbyListing(j: AshbyJob): JobListing {
  return {
    id: j.id,
    title: j.title ?? "",
    location: j.location ?? null,
    url: j.jobUrl ?? "",
    applyUrl: j.applyUrl ?? j.jobUrl ?? null,
    remote: j.isRemote === true || looksRemote(j.workplaceType, j.location),
    workplaceType: j.workplaceType ?? null,
    department: j.department ?? null,
    team: j.team ?? null,
    employmentType: j.employmentType ?? null,
    updated: toDate(j.publishedAt),
    source: "ashby",
  }
}

// ---- dispatch ----------------------------------------------------------------

export function listBoard(t: Target): Promise<JobListing[]> {
  if (t.ats === "greenhouse") return ghList(t.board)
  if (t.ats === "lever") return leverList(t.board)
  return ashbyList(t.board)
}

export function fetchDetail(t: Target): Promise<JobDetail> {
  if (!t.jobId) throw new Error("A job ID is required for `detail` (none found in the URL/args)")
  if (t.ats === "greenhouse") return ghDetail(t.board, t.jobId)
  if (t.ats === "lever") return leverDetail(t.board, t.jobId)
  return ashbyDetail(t.board, t.jobId)
}
