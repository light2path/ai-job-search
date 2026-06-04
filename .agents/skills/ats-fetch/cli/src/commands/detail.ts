import { defineCommand, option } from "@bunli/core"
import { z } from "zod"
import { resolveTarget, fetchDetail, writeError, type Ats, type JobDetail } from "../helpers.js"
import { classify } from "./shared.js"

export const detail = defineCommand({
  name: "detail",
  description: "Fetch one job's full, clean description (markdown) from a Greenhouse / Lever / Ashby URL or token+id.",
  options: {
    ats: option(z.enum(["greenhouse", "lever", "ashby"]).optional(), {
      description: "ATS type — required when passing a bare token (auto-detected from a URL)",
    }),
    "job-id": option(z.string().optional(), {
      description: "Job ID — required when the URL/token does not already contain it",
    }),
    format: option(z.enum(["json", "plain"]).default("json"), {
      description: "Output format (default: json). `plain` prints the clean description for /apply.",
    }),
  },
  handler: async ({ flags, positional }) => {
    const input = positional[0]
    if (!input) {
      writeError("Provide a job URL (or board token) as the first argument", "MISSING_REQUIRED")
      process.exit(1)
    }
    try {
      const target = resolveTarget(input, flags.ats as Ats | undefined)
      if (flags["job-id"]) target.jobId = flags["job-id"]
      const job = await fetchDetail(target)

      if (flags.format === "json") {
        console.log(JSON.stringify(job, null, 2))
      } else {
        printPlain(job)
      }
    } catch (e) {
      writeError((e as Error).message, classify(e as Error))
      process.exit(1)
    }
  },
})

function printPlain(j: JobDetail): void {
  const head: string[] = [`# ${j.title}`]
  const meta: string[] = []
  if (j.company) meta.push(j.company)
  if (j.location) meta.push(j.location)
  if (j.workplaceType || j.remote) meta.push(j.remote ? "Remote" : j.workplaceType!)
  if (j.employmentType) meta.push(j.employmentType)
  if (meta.length) head.push(meta.join(" · "))
  if (j.compensation) head.push(`Compensation: ${j.compensation}`)
  if (j.department || j.team) head.push(`Team: ${[j.department, j.team].filter(Boolean).join(" / ")}`)
  head.push(`Source: ${j.source} · ${j.url}`)
  if (j.applyUrl && j.applyUrl !== j.url) head.push(`Apply: ${j.applyUrl}`)

  console.log(head.join("\n"))
  console.log("\n---\n")
  console.log(j.description || "(no description text returned)")
}
