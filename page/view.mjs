// What the page says, worked out from status.json alone: no DOM and no network, so `node --test` runs it as it is.

/**
 * How old a check may be before the page stops trusting it. GitHub starts the check every 5 minutes at best and may
 * start it late or skip some when it is busy, so six missed ones in a row still count as an answer, and no more.
 */
export const FRESH_MINUTES = 30

export const LANGUAGES = ['ru', 'en']

const WORDS = {
  ru: {
    title: 'Состояние сайта One Academy',
    up: 'Сайт работает',
    down: 'Сайт не отвечает',
    unknown: 'Сейчас неизвестно',
    unknownWhy: 'Свежей проверки нет. Это не значит, что сайт не работает: попробуйте открыть его.',
    failed: 'Не удалось загрузить данные проверки. Это не значит, что сайт не работает: попробуйте открыть его.',
    checked: 'Последняя проверка',
    upSince: 'Отвечает с',
    always: 'Отвечает с начала проверок',
    downSince: 'Не отвечает с',
    outages: 'Последние перебои',
    none: (date) => `С начала проверок (${date}) перебоев не было.`,
    ongoing: 'продолжается',
    about: 'примерно',
    open: 'Открыть сайт',
    how: 'Сайт проверяют снаружи компьютеры GitHub: раз в 5 минут, а когда они заняты — реже. Поэтому время перебоев приблизительное, а совсем короткий перебой проверка может не заметить. Время показано по вашему устройству.',
    language: 'Язык',
  },
  en: {
    title: 'One Academy site status',
    up: 'The site is working',
    down: 'The site is not responding',
    unknown: 'Unknown right now',
    unknownWhy: 'There is no recent check. That does not mean the site is down: try opening it.',
    failed: 'The check’s data could not be loaded. That does not mean the site is down: try opening it.',
    checked: 'Last check',
    upSince: 'Responding since',
    always: 'Responding since the checks began',
    downSince: 'Not responding since',
    outages: 'Recent outages',
    none: (date) => `No outages since the checks began (${date}).`,
    ongoing: 'ongoing',
    about: 'about',
    open: 'Open the site',
    how: 'GitHub’s computers check the site from outside: every 5 minutes, or less often when they are busy. So the times of outages are approximate, and a very short one may go unnoticed. Times are shown in your device’s time zone.',
    language: 'Language',
  },
}
export const words = (lang) => WORDS[lang]

/** The language asked for in the address, else the browser's first one the page has, else Russian. */
export function pickLanguage(search, browser = []) {
  const asked = new URLSearchParams(search).get('lang')
  if (LANGUAGES.includes(asked)) return asked
  return browser.map((tag) => tag.toLowerCase().split('-')[0]).find((tag) => LANGUAGES.includes(tag)) ?? 'ru'
}

const MINUTE = 60_000
const isTime = (value) => typeof value === 'string' && !Number.isNaN(Date.parse(value))

export function duration(ms, lang) {
  const unit = (count, name) => new Intl.NumberFormat(lang, { style: 'unit', unit: name, unitDisplay: 'long' }).format(count)
  const minutes = Math.max(1, Math.round(ms / MINUTE))
  const [days, hours, rest] = [Math.floor(minutes / 1440), Math.floor((minutes % 1440) / 60), minutes % 60]
  if (days) return [unit(days, 'day'), hours && unit(hours, 'hour')].filter(Boolean).join(' ')
  return [hours && unit(hours, 'hour'), (rest || !hours) && unit(rest, 'minute')].filter(Boolean).join(' ')
}

export function ago(ms, lang) {
  const minutes = Math.max(0, Math.floor(ms / MINUTE))
  const say = new Intl.RelativeTimeFormat(lang, { numeric: 'auto' })
  if (minutes < 60) return minutes === 0 ? { ru: 'только что', en: 'just now' }[lang] : say.format(-minutes, 'minute')
  if (minutes < 1440) return say.format(-Math.floor(minutes / 60), 'hour')
  return say.format(-Math.floor(minutes / 1440), 'day')
}

/** Everything the page shows. `now` is GitHub's clock (the answer's Date header), so a wrong clock here changes nothing. */
export function view(status, now, lang, timeZone) {
  const t = WORDS[lang]
  const day = new Intl.DateTimeFormat(lang, { day: 'numeric', month: 'long', year: 'numeric', timeZone })
  const moment = new Intl.DateTimeFormat(lang, { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit', timeZone })
  const good = status && typeof status.up === 'boolean' && [status.checkedAt, status.since, status.started].every(isTime) && Array.isArray(status.outages)
  if (!good) return { state: 'unknown', headline: t.unknown, detail: t.failed, checked: null, outages: null }
  const age = now - Date.parse(status.checkedAt)
  const checked = `${ago(age, lang)} (${moment.format(new Date(status.checkedAt))})`
  const fresh = age <= FRESH_MINUTES * MINUTE
  const state = !fresh ? 'unknown' : status.up ? 'up' : 'down'
  const since = moment.format(new Date(status.since))
  return {
    state,
    headline: t[state],
    detail: state === 'unknown' ? t.unknownWhy : status.up && status.since === status.started ? t.always : `${status.up ? t.upSince : t.downSince} ${since}`,
    checked,
    none: t.none(day.format(new Date(status.started))),
    outages: status.outages
      .filter(({ from, to }) => isTime(from) && (to === null || isTime(to)))
      .map(({ from, to }) => ({
        when: to ? moment.formatRange(new Date(from), new Date(to)) : moment.format(new Date(from)),
        length: to ? `${t.about} ${duration(Date.parse(to) - Date.parse(from), lang)}` : t.ongoing,
      })),
  }
}
