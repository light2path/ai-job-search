import { createCLI } from "@bunli/core"
import { search } from "./commands/search.js"

const cli = await createCLI({
  name: "remotive-cli",
  version: "1.0.0",
  description: "Discover remote job listings from Remotive (primary) and RemoteOK (supplement). Personal use only.",
})

cli.command(search)

await cli.run()
