import { defineCommand, option } from "@bunli/core"
import { z } from "zod"
import { resolveTarget, listBoard, writeError, type Ats, type JobListing } from "../helpers.js"
import { classify } from "./shared.js"

export const list = defineCommand({
  name: "list",
  description: "List all open jobs on a Greenhouse / Lever / Ashby board (URL or token).",
  options: {
    ats: option(z.enum(["greenhouse", "lever", "ashby"]).optional(), {
      description: "ATS type — required only when passing a bare board token (auto-detected from a URL)",
    }),
    "remote-only": option(z.coerce.boolean().default(false), {
      description: "Only include jobs detected as remote",
    }),
    limit: option(z.coerce.number().int().positive().optional(), {
      description: "Cap the number of jobs emitted",
    }),
    format: option(z.enum(["json", "table", "plain"]).default("json"), {
      description: "Output format (default: json)",
    }),
  },
  handler: async ({ flags, positional }) => {
    const input = positional[0]
    if (!input) {
      writeError("Provide a board URL or token as the first argument", "MISSING_REQUIRED")
      process.exit(1)
    }
    try {
      const target = resolveTarget(input, flags.ats as Ats | undefined)
      let jobs = await listBoard(target)
      const total = jobs.length
      if (flags["remote-only"]) jobs = jobs.filter((j) => j.remote)
      const remoteCount = jobs.length
      if (flags.limit) jobs = jobs.slice(0, flags.limit)

      const meta = {
        ats: target.ats,
        board: target.board,
        total,
        remote: remoteCount,
        returned: jobs.length,
        remoteOnly: flags["remote-only"],
      }

      if (flags.format === "json") {
        console.log(JSON.stringify({ meta, results: jobs }, null, 2))
      } else if (flags.format === "table") {
        printTable(jobs)
      } else {
        printPlain(jobs, meta)
      }
    } catch (e) {
      writeError((e as Error).message, classify(e as Error))
      process.exit(1)
    }
  },
})

function printTable(jobs: JobListing[]): void {
  if (jobs.length === 0) return void console.log("No jobs.")
  console.table(
    jobs.map((j) => ({
      Title: trunc(j.title, 44),
      Location: trunc(j.location ?? "—", 22),
      Remote: j.remote ? "yes" : "no",
      Dept: trunc(j.department ?? j.team ?? "—", 18),
      Id: trunc(j.id, 14),
    }))
  )
}

function printPlain(jobs: JobListing[], meta: { ats: string; board: string }): void {
  if (jobs.length === 0) return void console.log("No jobs.")
  console.log(`${jobs.length} jobs on ${meta.ats} board "${meta.board}"\n`)
  for (const j of jobs) {
    console.log(`• ${j.title}${j.remote ? "  [remote]" : ""}`)
    console.log(`  ${j.location ?? "location n/a"}${j.employmentType ? ` — ${j.employmentType}` : ""}`)
    console.log(`  id=${j.id}`)
    console.log(`  ${j.url}\n`)
  }
}

function trunc(s: string, n: number): string {
  return s.length > n ? s.slice(0, n - 1) + "…" : s
}
