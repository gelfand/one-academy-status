// What a check changes, with no network and no files: `node --test` runs these rules as they are.

/** How many outages the state keeps; the page gets the newest of them. */
export const KEPT = 50
export const SHOWN = 10

/**
 * The state after a check. Times are ISO strings, outages newest first, and `to: null` is one that goes on.
 * `told` is false until the message about the last change was delivered, so a failed one is sent at the next check.
 */
export function next(state, up, now) {
  if (!state) return { up, since: now, started: now, told: up, outages: up ? [] : [{ from: now, to: null }] }
  if (state.up === up) return state
  const outages = up
    ? [{ ...state.outages[0], to: now }, ...state.outages.slice(1)]
    : [{ from: now, to: null }, ...state.outages].slice(0, KEPT)
  return { ...state, up, since: now, told: false, outages }
}

const thai = new Intl.DateTimeFormat('ru', { timeZone: 'Asia/Bangkok', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' })
const at = (iso) => `${thai.format(new Date(iso))} по Таиланду`

/** The message about the last change. */
export function message(state) {
  const [last] = state.outages
  return state.up
    ? `One Academy: сайт снова отвечает (${at(state.since)}). Не отвечал с ${at(last.from)}.`
    : `One Academy: сайт не отвечает, проверено дважды снаружи (${at(state.since)}).`
}

/** What the page reads: this check's own time, so the page can tell a fresh answer from an old one. */
export const published = (state, now) => ({ checkedAt: now, up: state.up, since: state.since, started: state.started, outages: state.outages.slice(0, SHOWN) })
