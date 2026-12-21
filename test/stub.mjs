// Loaded before check.mjs in its tests: every address answers from ANSWERS, and nothing reaches the network.
import { appendFileSync } from 'node:fs'
const answers = JSON.parse(process.env.ANSWERS)
globalThis.fetch = async (url, options) => {
  const { host } = new URL(url)
  appendFileSync(process.env.CALLS, `${JSON.stringify({ host, body: options.body ?? null })}\n`)
  // [status, body] at every call, or a list of those, one for each call in turn.
  const answer = Array.isArray(answers[host]?.[0]) ? answers[host].shift() : answers[host]
  if (!answer) throw new Error(`no answer from ${url}`)
  return { status: answer[0], ok: answer[0] < 300, json: async () => JSON.parse(answer[1] ?? 'not json') }
}
