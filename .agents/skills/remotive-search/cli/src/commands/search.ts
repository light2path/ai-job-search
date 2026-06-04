import { defineCommand, option } from "@bunli/core"
import { z } from "zod"
import {
  fetchRemotive,
  fetchRemoteOK,
  filterByAge,
  writeError,
  type JobCard,
} from "../helpers.js"

const THIN_THRESHOLD = 5 // below this many Remotive hits, supplement with RemoteOK in "auto" mode

export const search = defineCommand({
  name: "search",
  description: "Search remote job listings from Remotive (primary) and RemoteOK (supplement).",
  options: {
    query: option(z.string().optional(), {
      short: "q",
      description: "Keyword search (job title, skill, company). e.g. \"performance marketing\"",
    }),
    category: option(z.string().optional(), {
      description: "Remotive category slug, e.g. \"marketing\", \"sales\", \"software-dev\"",
    }),
    "company-name": option(z.string().optional(), {
      description: "Filter to a specific company name (Remotive only)",
    }),
    source: option(z.enum(["auto", "remotive", "remoteok", "both"]).default("auto"), {
      description:
        "Which source(s) to query. auto=Remotive, supplement with RemoteOK if results are thin. (default: auto)",
    }),
    "max-age-days": option(z.coerce.number().int().positive().optional(), {
      description: "Client-side filter: only listings posted within the last N days",
    }),
    limit: option(z.coerce.number().int().positive().optional(), {
      description: "Cap the total number of results emitted (client-side)",
    }),
    format: option(z.enum(["json", "table", "plain"]).default("json"), {
      description: "Output format (default: json)",
    }),
  },
  handler: async ({ flags }) => {
    const query = flags.query
    const category = flags.category
    const companyName = flags["company-name"]
    const source = flags.source
    const usedSources: string[] = []

    try {
      let cards: JobCard[] = []

      if (source === "remotive" || source === "both" || source === "auto") {
        const remotive = await fetchRemotive({ query, category, companyName })
        cards.push(...remotive)
        usedSources.push("remotive")
      }

      const wantRemoteOK =
        source === "remoteok" ||
        source === "both" ||
        (source === "auto" && cards.length < THIN_THRESHOLD)

      if (wantRemoteOK) {
        try {
          const remoteok = await fetchRemoteOK({ query })
          cards.push(...remoteok)
          usedSources.push("remoteok")
        } catch (e) {
          // In auto/both mode a RemoteOK failure must not sink a good Remotive result.
          if (source === "remoteok") throw e
          process.stderr.write(
            `note: RemoteOK supplement unavailable (${(e as Error).message}); continuing with Remotive only\n`
          )
        }
      }

      // Client-side age filter (Remotive/RemoteOK have no server-side date param).
      if (flags["max-age-days"]) {
        cards = filterByAge(cards, flags["max-age-days"], new Date())
      }

      const total = cards.length
      if (flags.limit) cards = cards.slice(0, flags.limit)

      const meta = {
        total,
        returned: cards.length,
        sources: usedSources,
        query: query ?? null,
        category: category ?? null,
        companyName: companyName ?? null,
        attribution:
          usedSources.includes("remoteok")
            ? "Results from RemoteOK (https://remoteok.com) — link back to the original listing URL when republishing."
            : undefined,
        note: "Listings may be delayed up to ~24h. Remote-only sources; check regionRestriction for geo limits.",
      }

      if (flags.format === "json") {
        console.log(JSON.stringify({ meta, results: cards }, null, 2))
      } else if (flags.format === "table") {
        printTable(cards)
      } else {
        printPlain(cards, meta)
      }
    } catch (e) {
      writeError((e as Error).message, classify(e as Error))
      process.exit(1)
    }
  },
})

function classify(e: Error): string {
  const m = e.message.toLowerCase()
  if (m.includes("timed out")) return "TIMEOUT"
  if (m.includes("not valid json") || m.includes("unexpected response")) return "PARSE_ERROR"
  if (m.includes("failed") || m.includes("returned")) return "API_ERROR"
  return "ERROR"
}

function printTable(cards: JobCard[]): void {
  if (cards.length === 0) {
    console.log("No results.")
    return
  }
  const rows = cards.map((c) => ({
    Source: c.source,
    Title: trunc(c.title, 40),
    Company: trunc(c.company ?? "—", 24),
    Region: trunc(c.regionRestriction ?? "—", 18),
    Date: c.date ?? "—",
  }))
  console.table(rows)
}

function printPlain(cards: JobCard[], meta: { total: number; sources: string[] }): void {
  if (cards.length === 0) {
    console.log("No results.")
    return
  }
  console.log(`${cards.length} of ${meta.total} listings (sources: ${meta.sources.join(", ")})\n`)
  for (const c of cards) {
    console.log(`• ${c.title}`)
    console.log(`  ${c.company ?? "Unknown company"} — ${c.regionRestriction ?? "region n/a"}${c.salary ? ` — ${c.salary}` : ""}`)
    console.log(`  posted ${c.date ?? "n/a"} | ${c.source}`)
    if (c.description) console.log(`  ${trunc(c.description, 160)}`)
    console.log(`  ${c.url}\n`)
  }
}

function trunc(s: string, n: number): string {
  return s.length > n ? s.slice(0, n - 1) + "…" : s
}
