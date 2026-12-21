import { LANGUAGES, pickLanguage, view, words } from './view.mjs'

const lang = pickLanguage(location.search, navigator.languages)
const t = words(lang)
const get = (id) => document.getElementById(id)

document.documentElement.lang = lang
document.title = t.title
get('title').textContent = t.title
get('checked-label').textContent = t.checked
get('outages-title').textContent = t.outages
get('open').textContent = t.open
get('how').textContent = t.how
get('languages').setAttribute('aria-label', t.language)
for (const code of LANGUAGES) {
  if (code === lang) get(`lang-${code}`).setAttribute('aria-current', 'true')
}

let status = null
let clock = null // GitHub's time at the last answer, and this page's own stopwatch then

function draw() {
  const now = clock ? clock.server + (performance.now() - clock.here) : Date.now()
  const shown = view(status, now, lang)
  get('state').dataset.state = shown.state
  // Written only when it changes, so a screen reader hears a new state once and not every minute.
  for (const [id, text] of [['headline', shown.headline], ['detail', shown.detail]]) {
    if (get(id).textContent !== text) get(id).textContent = text
  }
  get('checked').hidden = !shown.checked
  get('checked-at').textContent = shown.checked ?? ''
  get('outages').hidden = !shown.outages
  if (!shown.outages) return
  get('none').hidden = shown.outages.length > 0
  get('none').textContent = shown.none
  get('list').hidden = shown.outages.length === 0
  get('list').replaceChildren(
    ...shown.outages.map(({ when, length }) => {
      const row = document.createElement('li')
      const [left, right] = [document.createElement('span'), document.createElement('span')]
      left.textContent = when
      right.textContent = length
      row.append(left, right)
      return row
    }),
  )
}

async function load() {
  try {
    const response = await fetch(`./status.json?t=${Date.now()}`, { cache: 'no-store', signal: AbortSignal.timeout(15_000) })
    if (!response.ok) throw new Error(String(response.status))
    const answer = await response.json()
    const date = Date.parse(response.headers.get('date') ?? '')
    status = answer
    clock = { server: Number.isNaN(date) ? Date.now() : date, here: performance.now() }
  } catch {
    // The last answer stays, and its age keeps growing until the page stops trusting it.
  }
  draw()
}

await load()
setInterval(() => (document.hidden ? undefined : load()), 60_000)
document.addEventListener('visibilitychange', () => (document.hidden ? undefined : load()))
