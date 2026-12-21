import assert from 'node:assert/strict'
import { execFileSync, spawnSync } from 'node:child_process'
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, it } from 'node:test'

import { FRESH_MINUTES, ago, duration, pickLanguage, view, words } from '../page/view.mjs'
import { KEPT, message, next, published } from '../rules.mjs'

const REPO = join(import.meta.dirname, '..')
const T = (minutes) => new Date(Date.parse('2026-12-21T07:00:00Z') + minutes * 60_000).toISOString()

describe('the state', () => {
  it('starts up with nothing to tell, or down with one outage to tell', () => {
    assert.deepEqual(next(null, true, T(0)), { up: true, since: T(0), started: T(0), told: true, outages: [] })
    assert.deepEqual(next(null, false, T(0)), { up: false, since: T(0), started: T(0), told: false, outages: [{ from: T(0), to: null }] })
  })
  it('opens an outage once, closes it once, and is the same object while nothing changes', () => {
    const up = next(null, true, T(0))
    assert.equal(next(up, true, T(5)), up)
    const down = next(up, false, T(10))
    assert.deepEqual([down.up, down.since, down.told, down.outages], [false, T(10), false, [{ from: T(10), to: null }]])
    assert.equal(next(down, false, T(15)), down)
    const back = next(down, true, T(20))
    assert.deepEqual([back.up, back.since, back.told, back.started, back.outages], [true, T(20), false, T(0), [{ from: T(10), to: T(20) }]])
  })
  it('keeps the newest outages first, and no more than KEPT', () => {
    let state = next(null, true, T(0))
    for (let i = 1; i <= KEPT + 5; i++) state = next(next(state, false, T(i * 10)), true, T(i * 10 + 5))
    assert.equal(state.outages.length, KEPT)
    assert.deepEqual(state.outages[0], { from: T((KEPT + 5) * 10), to: T((KEPT + 5) * 10 + 5) })
  })
  it('says when, in Thailand’s time', () => {
    const down = next(next(null, true, T(0)), false, T(10))
    assert.match(message(down), /не отвечает, проверено дважды снаружи \(21 декабря в 14:10 по Таиланду\)/)
    assert.match(message(next(down, true, T(20))), /снова отвечает \(21 декабря в 14:20 по Таиланду\)\. Не отвечал с 21 декабря в 14:10/)
  })
})

describe('the page', () => {
  const up = next(null, true, T(0))
  const show = (state, checked, now, lang = 'ru') => view(published(state, T(checked)), Date.parse(T(now)), lang, 'Asia/Bangkok')
  it('trusts a check up to FRESH_MINUTES old and not a minute more, up or down', () => {
    const down = next(up, false, T(10))
    assert.equal(show(up, 0, FRESH_MINUTES).state, 'up')
    assert.equal(show(up, 0, FRESH_MINUTES + 1).state, 'unknown')
    assert.equal(show(down, 10, 10 + FRESH_MINUTES).state, 'down')
    assert.equal(show(down, 10, 11 + FRESH_MINUTES).state, 'unknown')
  })
  it('never says up without a whole, readable answer', () => {
    for (const bad of [null, {}, [], 'up', { up: true }, { ...published(up, T(0)), checkedAt: 'soon' }, { ...published(up, T(0)), up: 'yes' }, { ...published(up, T(0)), outages: null }]) {
      assert.equal(view(bad, Date.parse(T(0)), 'ru').state, 'unknown')
    }
  })
  it('without a fresh check, the page’s own look at the site decides, and says where it looked from', () => {
    const down = next(up, false, T(10))
    const stale = (state, probe, lang = 'ru') => view(published(state, T(0)), Date.parse(T(FRESH_MINUTES + 5)), lang, 'Asia/Bangkok', probe)
    // A picture loaded: the site opens. Only GitHub's check, which asks the database, may say "working".
    assert.deepEqual([stale(up, 'up').state, stale(up, 'up').headline, stale(up, 'up').detail], ['open', words('ru').hereOpen, words('ru').hereUp])
    assert.notEqual(words('ru').hereOpen, words('ru').up)
    assert.deepEqual([stale(up, 'down').state, stale(up, 'down').detail], ['down', words('ru').hereDown])
    assert.deepEqual([stale(up, 'pending').state, stale(up, 'pending').headline], ['unknown', words('ru').checking])
    assert.deepEqual([stale(up, null).state, stale(up, null).detail], ['unknown', words('ru').unknownWhy])
    // An old "down" is not repeated either: the look decides.
    assert.equal(view(published(down, T(10)), Date.parse(T(45 + FRESH_MINUTES)), 'en', 'Asia/Bangkok', 'up').state, 'open')
    // Data that cannot be read: the look still answers.
    assert.equal(view(null, Date.parse(T(0)), 'en', undefined, 'up').detail, words('en').hereUp)
    assert.equal(view({}, Date.parse(T(0)), 'en', undefined, 'down').state, 'down')
  })
  it('a fresh check from GitHub decides whatever this device sees, with a note when the two differ', () => {
    const down = next(up, false, T(10))
    assert.equal(view(published(down, T(10)), Date.parse(T(12)), 'ru', 'Asia/Bangkok', 'up').state, 'down')
    assert.equal(view(published(down, T(10)), Date.parse(T(12)), 'ru', 'Asia/Bangkok', 'up').note, null)
    const mixed = view(published(up, T(0)), Date.parse(T(2)), 'ru', 'Asia/Bangkok', 'down')
    assert.deepEqual([mixed.state, mixed.note], ['up', words('ru').hereDownNote])
    assert.equal(view(published(up, T(0)), Date.parse(T(2)), 'ru', 'Asia/Bangkok', 'up').note, null)
    assert.equal(view(published(up, T(0)), Date.parse(T(2)), 'ru', 'Asia/Bangkok', 'pending').state, 'up')
  })
  it('lists outages with their length, and one that goes on', () => {
    const down = next(next(next(up, false, T(10)), true, T(16)), false, T(60))
    const ru = show(down, 65, 66)
    assert.deepEqual(ru.outages.map(({ length }) => length), ['продолжается', 'примерно 6 минут'])
    assert.match(ru.outages[1].when, /21 декабря.*14:10.*14:16/)
    assert.deepEqual(show(down, 65, 66, 'en').outages.map(({ length }) => length), ['ongoing', 'about 6 minutes'])
  })
  it('words lengths and ages in both languages', () => {
    assert.deepEqual([20_000, 60_000, 3_600_000, 7_500_000, 100_800_000].map((ms) => duration(ms, 'ru')), ['1 минута', '1 минута', '1 час', '2 часа 5 минут', '1 день 4 часа'])
    assert.deepEqual([-5_000, 30_000, 180_000, 7_200_000].map((ms) => ago(ms, 'en')), ['just now', 'just now', '3 minutes ago', '2 hours ago'])
    assert.equal(ago(180_000, 'ru'), '3 минуты назад')
    assert.deepEqual(Object.keys(words('ru')), Object.keys(words('en')))
  })
  it('picks the language asked for, then the browser’s, then Russian', () => {
    assert.equal(pickLanguage('?lang=en', ['ru']), 'en')
    assert.equal(pickLanguage('?lang=de', ['de-DE', 'en-US', 'ru']), 'en')
    assert.equal(pickLanguage('', ['th']), 'ru')
  })
})

describe('check.mjs, whole', () => {
  const OK = [200, '{"status":"ok"}']
  const NET = { 'www.google.com': [204], 'api.telegram.org': [200] }
  const TOKEN = '123456:TEST-token-that-must-not-show'
  const folder = () => {
    const dir = mkdtempSync(join(tmpdir(), 'uptime-'))
    for (const name of ['check.mjs', 'rules.mjs']) cpSync(join(REPO, name), join(dir, name))
    mkdirSync(join(dir, 'page'))
    return dir
  }
  const run = (dir, answers, env = {}) => {
    const calls = join(dir, 'calls')
    writeFileSync(calls, '')
    writeFileSync(join(dir, 'output'), '')
    const { status, stdout, stderr } = spawnSync(process.execPath, ['--import', join(REPO, 'test', 'stub.mjs'), 'check.mjs'], {
      cwd: dir,
      encoding: 'utf8',
      env: { PATH: process.env.PATH, RETRY_MS: '1', ANSWERS: JSON.stringify(answers), CALLS: calls, GITHUB_OUTPUT: join(dir, 'output'), TG_TOKEN: TOKEN, TG_CHAT: '42', ...env },
    })
    assert.ok(!`${stdout}${stderr}`.includes(TOKEN), 'the public log holds the token')
    const json = (path) => (existsSync(join(dir, path)) ? JSON.parse(readFileSync(join(dir, path), 'utf8')) : null)
    const sent = readFileSync(calls, 'utf8').split('\n').filter(Boolean).map((line) => JSON.parse(line)).filter(({ host }) => host === 'api.telegram.org')
    return { status, stdout, state: status === 0 ? json('data/state.json') : null, page: json('page/status.json'), sent, output: readFileSync(join(dir, 'output'), 'utf8') }
  }
  const SITE = 'onechurch.academy'

  it('tells once when the site goes down and once when it is back', () => {
    const dir = folder()
    const steps = [OK, OK, [502], [502], OK, OK].map((answer) => run(dir, { ...NET, [SITE]: answer }))
    assert.deepEqual(steps.map(({ sent }) => sent.length), [0, 0, 1, 0, 1, 0])
    assert.deepEqual(steps.map(({ page }) => page.up), [true, true, false, false, true, true])
    assert.deepEqual(steps.map(({ output }) => output), Array(6).fill('checked=true\n'))
    assert.match(JSON.parse(steps[2].sent[0].body).text, /не отвечает/)
    assert.ok(steps[5].page.checkedAt > steps[4].page.checkedAt)
  })
  it('needs two failures in a row, and an answer that says ok', () => {
    assert.equal(run(folder(), { ...NET, [SITE]: [[502], OK] }).page.up, true)
    assert.equal(run(folder(), { ...NET, [SITE]: [200, '{"status":"error"}'] }).page.up, false)
    assert.equal(run(folder(), { ...NET, [SITE]: [200, '<html>'] }).page.up, false)
  })
  it('gives no verdict when this computer reaches nothing at all', () => {
    const { status, state, page, sent, output } = run(folder(), {})
    assert.deepEqual([status, state, page, sent, output], [0, null, null, [], ''])
  })
  it('sends a message that failed at the next check', () => {
    const dir = folder()
    run(dir, { ...NET, [SITE]: OK })
    const failed = run(dir, { ...NET, [SITE]: [502], 'api.telegram.org': [500] })
    assert.deepEqual([failed.sent.length, failed.state.told, failed.page.up], [1, false, false])
    const silent = run(dir, { [SITE]: [502], 'www.google.com': [204] }) // Telegram does not answer at all
    assert.deepEqual([silent.sent.length, silent.state.told, silent.status], [1, false, 0])
    const retried = run(dir, { ...NET, [SITE]: [502] })
    assert.deepEqual([retried.sent.length, retried.state.told], [1, true])
    assert.equal(run(dir, { ...NET, [SITE]: [502] }).sent.length, 0)
  })
  it('sends one test message when asked, and the state stays as it was', () => {
    const dir = folder()
    const before = run(dir, { ...NET, [SITE]: OK }).state
    const { sent, state } = run(dir, { ...NET, [SITE]: OK }, { TEST_MESSAGE: 'true' })
    assert.equal(sent.length, 1)
    assert.match(JSON.parse(sent[0].body).text, /пробное сообщение.*Сайт сейчас отвечает/)
    assert.deepEqual(state, before)
    for (const value of ['false', '']) assert.equal(run(dir, { ...NET, [SITE]: OK }, { TEST_MESSAGE: value }).sent.length, 0)
  })
  it('works without Telegram’s secrets', () => {
    const { sent, page, status } = run(folder(), { ...NET, [SITE]: [502] }, { TG_TOKEN: '', TG_CHAT: '' })
    assert.deepEqual([sent.length, page.up, status], [0, false, 0])
  })
  it('stops on a state it cannot read rather than forget the outages', () => {
    const dir = folder()
    mkdirSync(join(dir, 'data'))
    writeFileSync(join(dir, 'data', 'state.json'), '{"up": tr')
    const { status, page, output } = run(dir, { ...NET, [SITE]: OK })
    assert.notEqual(status, 0)
    assert.deepEqual([page, output], [null, ''])
  })
})

describe('keep.sh', () => {
  const git = (cwd, args, env = {}) => execFileSync('git', args, { cwd, encoding: 'utf8', env: { ...process.env, GIT_CONFIG_GLOBAL: '/dev/null', ...env } }).trim()
  const made = (daysAgo) => {
    const dir = mkdtempSync(join(tmpdir(), 'uptime-git-'))
    const when = new Date(Date.now() - daysAgo * 86_400_000).toISOString()
    git(dir, ['init', '-q', '--bare', 'remote.git'])
    git(dir, ['init', '-q', '-b', 'main', 'work'])
    const work = join(dir, 'work')
    git(work, ['remote', 'add', 'origin', join(dir, 'remote.git')])
    git(work, ['-c', 'user.name=t', '-c', 'user.email=t@example.com', 'commit', '-q', '--allow-empty', '-m', 'first'], { GIT_AUTHOR_DATE: when, GIT_COMMITTER_DATE: when })
    git(work, ['push', '-q', '-u', 'origin', 'main'])
    return work
  }
  const keep = (work) => execFileSync('sh', [join(REPO, 'keep.sh')], { cwd: work, env: { ...process.env, GIT_CONFIG_GLOBAL: '/dev/null' } })
  const pushed = (work) => Number(git(work, ['rev-list', '--count', 'origin/main']))

  it('commits and pushes a changed state, and nothing when nothing changed', () => {
    const work = made(1)
    keep(work)
    assert.equal(pushed(work), 1)
    writeFileSync(join(work, 'data', 'state.json'), '{}\n')
    keep(work)
    assert.equal(pushed(work), 2)
    keep(work)
    assert.equal(pushed(work), 2)
  })
  it('makes one commit after a quiet month, so GitHub keeps the schedule on', () => {
    const work = made(31)
    keep(work)
    keep(work)
    assert.equal(pushed(work), 2)
  })
})
