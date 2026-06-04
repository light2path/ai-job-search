export function classify(e: Error): string {
  const m = e.message.toLowerCase()
  if (m.includes("not found") || m.includes("404")) return "NOT_FOUND"
  if (m.includes("timed out")) return "TIMEOUT"
  if (m.includes("bare board token") || m.includes("required") || m.includes("could not parse") || m.includes("could not extract") || m.includes("unrecognized")) return "BAD_INPUT"
  if (m.includes("not valid json") || m.includes("unexpected")) return "PARSE_ERROR"
  if (m.includes("failed") || m.includes("returned")) return "API_ERROR"
  return "ERROR"
}
