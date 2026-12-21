// One check of the site from outside. Writes data/state.json when the site goes down or comes back, and
// page/status.json at every check. No packages: Node's own fetch.
import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { setTimeout as wait } from 'node:timers/promises'

import { message, next, published } from './rules.mjs'

const SITE = 'https://onechurch.academy/api/health'
/** Answers when this computer's own internet works; not behind the network the site uses, so an outage there still counts. */
const ELSEWHERE = 'https://www.google.com/generate_204'
const STATE = 'data/state.json'

async function answers(url, good) {
  try {
    const response = await fetch(url, { signal: AbortSignal.timeout(20_000), redirect: 'error', cache: 'no-store' })
    return { ok: await good(response), code: response.status }
  } catch {
    return { ok: false, code: 0 }
  }
}
// The site says "ok" only while its database works too.
const site = () => answers(SITE, async (response) => response.status === 200 && (await response.json()).status === 'ok')

/** Sends one Telegram message. True once delivered, or when there is nobody to send it to. */
async function tell(text) {
  const { TG_TOKEN: token, TG_CHAT: chat } = process.env
  if (!token || !chat) {
    console.log('no Telegram secrets: nothing sent')
    return true
  }
  // The log is public: never print the address, which holds the token, or an error that may quote it.
  try {
    const response = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
      method: 'POST',
      signal: AbortSignal.timeout(20_000),
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ chat_id: chat, text }),
    })
    console.log(`telegram ${response.status}`)
    return response.ok
  } catch {
    console.log('telegram did not answer')
    return false
  }
}

let result = await site()
if (!result.ok) {
  await wait(Number(process.env.RETRY_MS ?? 30_000))
  result = await site()
}
if (!result.ok && !(await answers(ELSEWHERE, (response) => response.status === 204)).ok) {
  // This computer has no internet: that says nothing about the site. The page goes stale and says it does not know.
  console.log('this computer reaches nothing: no verdict')
  process.exit(0)
}

const now = new Date().toISOString()
const before = existsSync(STATE) ? readFileSync(STATE, 'utf8') : null
let state = next(before && JSON.parse(before), result.ok, now)
console.log(`${result.ok ? 'up' : 'down'} (${result.code}) ${now}`)
if (!state.told && (await tell(message(state)))) state = { ...state, told: true }
// Asked for by hand (Actions → uptime → Run workflow): proves that a message arrives, and changes nothing.
if (process.env.TEST_MESSAGE === 'true') await tell(`One Academy: пробное сообщение проверки сайта. Сайт сейчас ${result.ok ? 'отвечает' : 'не отвечает'}.`)

const after = `${JSON.stringify(state, null, 2)}\n`
if (after !== before) {
  mkdirSync('data', { recursive: true })
  writeFileSync(STATE, after)
}
writeFileSync('page/status.json', `${JSON.stringify(published(state, now))}\n`)
// Tells the workflow that there is a check to publish.
if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, 'checked=true\n')
