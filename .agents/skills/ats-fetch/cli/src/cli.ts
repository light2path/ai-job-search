import { createCLI } from "@bunli/core"
import { list } from "./commands/list.js"
import { detail } from "./commands/detail.js"

const cli = await createCLI({
  name: "ats-fetch-cli",
  version: "1.0.0",
  description: "Fetch full, clean job descriptions from Greenhouse / Lever / Ashby public job boards (no auth).",
})

cli.command(list)
cli.command(detail)

await cli.run()
