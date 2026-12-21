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
    checked: 'Последняя проверка с GitHub',
    checking: 'Проверяю…',
    hereOpen: 'Сайт открывается',
    hereUp: 'Проверено сейчас с вашего устройства. Это быстрая проверка: полную, вместе с базой данных, делает GitHub.',
    hereDown: 'С вашего устройства сайт сейчас не открывается. Возможно, дело в вашей сети: попробуйте открыть его.',
    hereDownNote: 'С вашего устройства сайт сейчас не открывается: возможно, дело в вашей сети.',
    upSince: 'Отвечает с',
    always: 'Отвечает с начала проверок',
    downSince: 'Не отвечает с',
    outages: 'Последние перебои',
    none: (date) => `С начала проверок (${date}) перебоев не было.`,
    ongoing: 'продолжается',
    about: 'примерно',
    open: 'Открыть сайт',
    how: 'Сайт проверяют снаружи компьютеры GitHub: раз в 5 минут, а когда они заняты — реже. Поэтому время перебоев приблизительное, а совсем короткий перебой проверка может не заметить. Когда вы открываете эту страницу, она ещё и сама проверяет сайт с вашего устройства. Время показано по вашему устройству.',
    language: 'Язык',
  },
  en: {
    title: 'One Academy site status',
    up: 'The site is working',
    down: 'The site is not responding',
    unknown: 'Unknown right now',
    unknownWhy: 'There is no recent check. That does not mean the site is down: try opening it.',
    failed: 'The check’s data could not be loaded. That does not mean the site is down: try opening it.',
    checked: 'Last check from GitHub',
    checking: 'Checking…',
    hereOpen: 'The site opens',
    hereUp: 'Checked just now from your device. This is a quick check: the full one, database included, is GitHub’s.',
    hereDown: 'The site does not open from your device right now. It may be your network: try opening it.',
    hereDownNote: 'From your device the site does not open right now: it may be your network.',
    upSince: 'Responding since',
    always: 'Responding since the checks began',
    downSince: 'Not responding since',
    outages: 'Recent outages',
    none: (date) => `No outages since the checks began (${date}).`,
    ongoing: 'ongoing',
    about: 'about',
    open: 'Open the site',
    how: 'GitHub’s computers check the site from outside: every 5 minutes, or less often when they are busy. So the times of outages are approximate, and a very short one may go unnoticed. When you open this page, it also checks the site from your device. Times are shown in your device’s time zone.',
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

/**
 * What the page's own look at the site says (`probe`: 'up', 'down', or 'pending' while it looks), when nothing fresher
 * does. The look loads a picture, which shows that the site answers, not that its database does: so it says "opens",
 * in the page's plain colours, and leaves "working" to GitHub's check, which asks the database too.
 */
const fromHere = (probe, t) =>
  probe === 'up'
    ? { state: 'open', headline: t.hereOpen, detail: t.hereUp }
    : probe === 'down'
      ? { state: 'down', headline: t.down, detail: t.hereDown }
      : probe === 'pending'
        ? { state: 'unknown', headline: t.checking, detail: '' }
        : null

/**
 * Everything the page shows. `now` is GitHub's clock (the answer's Date header), so a wrong clock here changes nothing.
 * A fresh check from GitHub decides, as it also asks the site's database. Without one, the page's own look at the site
 * from the visitor's device (`probe`) decides, so the page never repeats an old answer and is not left without one.
 */
export function view(status, now, lang, timeZone, probe = null) {
  const t = WORDS[lang]
  const day = new Intl.DateTimeFormat(lang, { day: 'numeric', month: 'long', year: 'numeric', timeZone })
  const moment = new Intl.DateTimeFormat(lang, { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit', timeZone })
  const good = status && typeof status.up === 'boolean' && [status.checkedAt, status.since, status.started].every(isTime) && Array.isArray(status.outages)
  if (!good) return { ...(fromHere(probe, t) ?? { state: 'unknown', headline: t.unknown, detail: t.failed }), note: null, checked: null, outages: null }
  const age = now - Date.parse(status.checkedAt)
  const checked = `${ago(age, lang)} (${moment.format(new Date(status.checkedAt))})`
  const fresh = age <= FRESH_MINUTES * MINUTE
  const since = moment.format(new Date(status.since))
  const top = fresh
    ? { state: status.up ? 'up' : 'down', headline: status.up ? t.up : t.down, detail: status.up && status.since === status.started ? t.always : `${status.up ? t.upSince : t.downSince} ${since}` }
    : (fromHere(probe, t) ?? { state: 'unknown', headline: t.unknown, detail: t.unknownWhy })
  return {
    ...top,
    // GitHub reached the site a moment ago and this device does not: most likely the visitor's own network.
    note: fresh && status.up && probe === 'down' ? t.hereDownNote : null,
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
