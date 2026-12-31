import test from 'node:test'
import assert from 'node:assert/strict'
import { setImmediate as flush } from 'node:timers/promises'
import { dateTime, duration, format, styles, weekly } from './usage.mjs'
import { start } from './main.mjs'
import { download, parseSchedule, PERIOD } from './schedule.mjs'

const now = Date.parse('2026-12-29T18:30:00+08:00')
const at = Date.parse('2026-12-30T16:00:00+08:00')
const key = 'local|codex|default|weekly'
const snapshot = (used = 42) => ({
  version: 1, series: {
    [key]: { windowMinutes: 10080, points: [[now/1000 - 120, used, at/1000 + 86400]] },
    'local|codex|default|session': { windowMinutes: 300, points: [[now/1000, 9, now/1000 + 180]] },
    'local|antigravity|default|gemini-weekly': { windowMinutes: 10080, points: [[now/1000, 84, now/1000 + 120]] },
  }
})
const acct = weekly(snapshot(), now)
const watch = (time, extra = {}) => ({
  open: true, type: 'reset', scheduledAt: new Date(time).toISOString(),
  scheduledAtEstimated: false, scope: 'all', url: 'https://x.com/example/status/12', ...extra,
})
const feed = (rows, extra = {}) => JSON.stringify({
  dataSchemaVersion: 'public-api-1', generatedAt: new Date(now).toISOString(),
  source: 'live', watch: rows, ...extra,
})
const json = feed({ codex: watch(at) })
const ad = parseSchedule(json, now)

test('只用本机默认 Codex 的周读数', () => {
  assert.equal(acct.used, 42)
  assert.equal(acct.reset, at + 86400000)
  const bad = snapshot()
  delete bad.series[key]
  assert.equal(weekly(bad, now), null)
  for (const p of [-1, 101, null, '40']) assert.equal(weekly(snapshot(p), now), null)
})
test('三家已公布的未来重置各自生效，保留范围与原帖', () => {
  const data = parseSchedule(feed({
    codex: watch(at), claude: watch(at - 60000, {scope:'unknown'}), gemini: watch(now + 60000),
  }), now)
  assert.equal(data.events.codex.at, at)
  assert.equal(data.events.claude.scope, '范围不明')
  assert.equal(data.events.antigravity.source, 'https://x.com/example/status/12')
  assert.match(format(acct, data, now, 'claude'), /12\/30 15:59/)
  assert.match(format(acct, data, now, 'antigravity'), /12\/29 18:31/)
  assert.match(format({...acct, reset:now + 30000}, data, now, 'claude'), /12\/29 18:30/)
})

test('拒绝估算、历史、无时区、作废和卡片，按服务隔离', () => {
  for (const invalid of [
    {open:false}, {type:'card'}, {silent:true}, {provisional:true}, {cancelled:true},
    {scheduledAtEstimated:true}, {scheduledAtEstimated:undefined},
    {scheduledAt:'2026-12-30T16:00:00'}, {scheduledAt:'2026-02-31T00:00:00Z'},
    {scheduledAt:new Date(now).toISOString()}, {provider:'gemini'},
  ]) {
    const data = parseSchedule(feed({claude:watch(at,invalid),gemini:watch(at)}),now)
    assert.equal(data.events.claude, null)
    assert.equal(data.events.antigravity.at, at)
  }
  const data = parseSchedule(feed({codex:null},{stats:{codex:{estimatedNextAt:at}}}),now)
  assert.equal(data.events.codex, null)
})

test('无效或过期接口响应不能成为公开计划', () => {
  assert.throws(() => parseSchedule(json, now + 7200000))
  assert.throws(() => parseSchedule(feed({}, {expiresAt:new Date(now).toISOString()}),now))
  assert.throws(() => parseSchedule(feed({}, {source:'offline'}),now))
  assert.throws(() => parseSchedule('<json></json>', now))
})
test('优先较早的公开预告，默认紧凑格式并保留完整倒计时单位', () => {
  assert.equal(format(acct, ad, now), 'Codex 42% · 21h30m (12/30 16:00)')
  assert.equal(format(acct, ad, now, 'codex', 'full'), 'Codex 42% 重置倒计时 21小时 30分钟 重置于 12月30日 16:00')
  assert.equal(duration(90 * 60000), '1小时 30分钟')
  assert.equal(duration(49 * 3600000), '2天 1小时')
  assert.equal(duration(1), '1分钟')
  assert.equal(duration(90 * 60000, 'compact'), '1h30m')
  assert.equal(duration(49 * 3600000, 'compact'), '2d1h')
  assert.equal(duration(48 * 3600000, 'compact'), '2d')
  assert.equal(duration(1, 'compact'), '1m')
  assert.equal(duration(90 * 60000, 'compact-spaced'), '1h 30min')
  assert.equal(duration(90 * 60000, 'zh-compact'), '1时30分')
})
test('支持所有显示样式，未知样式回退到紧凑且长度不超过 64 字符', () => {
  assert.equal(format(acct, ad, now, 'codex', 'compact'), 'Codex 42% · 21h30m (12/30 16:00)')
  assert.equal(format(acct, ad, now, 'codex', 'minimal'), 'Codex 42% · 21h30m')
  assert.equal(format(acct, ad, now, 'codex', 'time'), 'Codex 42% → 12/30 16:00')
  assert.equal(format(acct, ad, now, 'codex', 'compact-spaced'), 'Codex 42% 21h 30min · 12/30 16:00')
  assert.equal(format(acct, ad, now, 'codex', 'zh-compact'), 'Codex 42% · 剩21时30分 (12/30 16:00)')
  assert.equal(format(acct, ad, now, 'codex', 'full'), 'Codex 42% 重置倒计时 21小时 30分钟 重置于 12月30日 16:00')
  assert.equal(format(acct, ad, now, 'codex', 'unknown'), 'Codex 42% · 21h30m (12/30 16:00)')
  const maxAcct = { at: now, used: 100, reset: now + 23 * 3600000 + 59 * 60000 }
  for (const style of styles) {
    const text = format(maxAcct, null, now, 'antigravity', style)
    assert.ok(text.length <= 64, `${style}: ${text}`)
  }
})
test('账户时间更近时优先账户，公开计划无效或过期时回到账户', () => {
  assert.equal(format({ ...acct, reset: now + 60_000 }, ad, now), 'Codex 42% · 1m (12/29 18:31)')
  for (const row of [null, { ...ad, validUntil: now }, { ...ad, events: {codex: { at: now - 1 }} }])
    assert.equal(format(acct, row, now), 'Codex 42% · 1d21h (12/31 16:00)')
  assert.match(format(null, null, now), /获取失败/)
  assert.match(format({ ...acct, reset: now }, null, now), /已过期/)
})
test('北京时间跨日、跨年、午夜不显示 24 点', () => {
  assert.equal(dateTime(Date.parse('2026-12-31T16:00Z')), '1月1日 00:00')
  assert.equal(dateTime(Date.parse('2026-01-31T16:05Z')), '2月1日 00:05')
  assert.equal(dateTime(Date.parse('2026-12-31T16:00Z'), true), '1/1 00:00')
  assert.equal(dateTime(Date.parse('2026-01-31T16:05Z'), true), '2/1 00:05')
})
test('只发送无凭据的固定公开 GET', async t => {
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    assert.equal(url, 'https://data.whenreset.dev/resets.json')
    assert.equal(options.method, 'GET')
    assert.equal(options.credentials, 'omit')
    assert.equal(options.redirect, 'error')
    assert.equal(options.body, undefined)
    assert.equal(options.headers, undefined)
    return new Response(json)
  })
  assert.equal(await download(new AbortController().signal), json)
})

test('Claude 和 Antigravity 使用各自的本机时间，不受 Codex 预告影响', () => {
  const data = snapshot()
  data.series['local|claude|default|weekly'] = {
    windowMinutes: 10080, points: [[now / 1000, 27, at / 1000 + 3600]],
  }
  const claude = weekly(data, now, 'claude')
  const ag = weekly(data, now, 'antigravity')
  assert.equal(format(claude, ad, now, 'claude'), 'Claude 27% · 22h30m (12/30 17:00)')
  assert.equal(format(ag, ad, now, 'antigravity'), 'Antigravity 84% · 2m (12/29 18:32)')
})

test('拒绝其他主机、非默认账号与过期记录', () => {
  const data = snapshot()
  data.series['local|codex|another|weekly'] = data.series[key]
  data.series['remote|codex|default|weekly'] = data.series[key]
  delete data.series[key]
  assert.equal(weekly(data, now), null)
  assert.equal(weekly(snapshot(), now + 15 * 86400000), null)
})

function fixture(settings, load) {
  const updates = new Map()
  const jobs = new Map()
  let time = now
  let used = 42
  let seq = 0
  const clock = {
    setTimeout(fn, delay) { jobs.set(++seq, {fn, delay}); return seq },
    clearTimeout(id) { jobs.delete(id) },
  }
  const host = {
    async call(method, params) {
      if (method === 'settings.get') return { settings }
      if (method !== 'statusBar.update') throw Error('Unexpected host call')
      updates.set(params.id, params)
    },
  }
  const stop = start({host}, {clock, now: () => time, read: async () => snapshot(used), load})
  return {
    stop, jobs, updates,
    async poll(elapsed, percent = used) {
      used = percent
      const [id, job] = [...jobs].find(([, j]) => j.delay === 10000)
      jobs.delete(id)
      time += elapsed
      await job.fn()
      await flush()
    },
  }
}

test('偏好即时生效，关闭预告后停止联网，切换样式即时更新', async () => {
  let calls = 0
  const settings = { announcements: false }
  const h = fixture(settings, async () => { calls++; return json })
  await flush()
  assert.equal(calls, 0)
  assert.match(h.updates.get('codex').text, /12\/31/)
  settings.style = 'minimal'
  await h.poll(10000)
  assert.equal(h.updates.get('codex').text, 'Codex 42% · 1d21h')
  settings.codex = false
  settings.antigravity = true
  settings.announcements = true
  settings.style = 'compact'
  await h.poll(10000)
  assert.equal(calls, 1)
  assert.equal(h.updates.get('codex').visible, false)
  assert.match(h.updates.get('antigravity').text, /Antigravity 84%/)
  h.stop()
  assert.equal(h.jobs.size, 0)
})

test('更新百分比与倒计时，网络失败时切回账户时间', async () => {
  let calls = 0
  const h = fixture({}, async () => {
    if (++calls > 1) throw Error('offline')
    return json
  })
  await flush()
  await h.poll(60000, 43)
  const item = h.updates.get('codex')
  assert.equal(item.text, 'Codex 43% · 21h29m (12/30 16:00)')
  assert.deepEqual(Object.keys(item).sort(), ['id', 'text', 'visible'])
  await h.poll(PERIOD)
  assert.equal(calls, 2)
  await h.poll(10000)
  assert.match(h.updates.get('codex').text, /12\/31/)
  h.stop()
  assert.equal(h.jobs.size, 0)
})

test('停用取消网络请求，后续不再更新', async () => {
  let signal
  const h = fixture({}, s => new Promise((resolve, reject) => {
    signal = s
    s.addEventListener('abort', () => reject(Error('cancelled')))
  }))
  await flush()
  h.stop()
  await flush()
  assert.equal(signal.aborted, true)
  assert.equal(h.jobs.size, 0)
})

function tomorrow(posted, boundary, changes = {}) {
  return feed({ codex: watch(Date.parse(boundary), {
    account: 'thsottiaux', text: 'We will reset again tomorrow.',
    at: posted, scheduledAtEstimated: true, ...changes,
  }) }, { generatedAt: posted })
}

test('仅有日期时按该日结束时刻倒计时，保持单一显示格式', () => {
  const posted = '2026-12-29T00:58:00Z'
  const boundary = '2026-12-30T08:00:00Z'
  const data = parseSchedule(tomorrow(posted, boundary), Date.parse(posted))
  const event = data.events.codex
  assert.equal(event.at, undefined)
  assert.deepEqual(event.window, {start: Date.parse('2026-12-29T08:00Z'), end: at})
  assert.equal(format(acct, data, Date.parse(posted)), 'Codex 42% · 1d7h (12/30 16:00)')
  const active = {...data, validUntil:at + 60000}
  const text = format(acct, active, now)
  assert.equal(text, 'Codex 42% · 21h30m (12/30 16:00)')
  assert.doesNotMatch(text, /窗口|距开始|–|5h/)
  assert.ok(text.length <= 64)
  assert.match(format(acct, active, at), /12\/31 16:00/)
  assert.match(format({...acct,reset:now+60000}, active, now), /12\/29 18:31/)
  assert.match(format(acct, data, now), /12\/31 16:00/)
})

test('即使数据源给出日内估值，仍以当天结束为准', () => {
  const posted = '2026-12-29T00:58:00Z'
  const data = parseSchedule(tomorrow(posted, '2026-12-29T23:15:00Z'), Date.parse(posted))
  assert.match(format(acct, data, Date.parse(posted)), /12\/30 16:00\)$/)
})

test('按太平洋时区处理夏令时变化与跨年', () => {
  for (const [posted, end, hours] of [
    ['2026-03-07T17:00:00Z','2026-03-09T07:00:00Z',23],
    ['2026-10-31T17:00:00Z','2026-11-02T08:00:00Z',25],
    ['2026-12-31T17:00:00Z','2027-01-02T08:00:00Z',24],
  ]) {
    const {window} = parseSchedule(tomorrow(posted,end),Date.parse(posted)).events.codex
    assert.equal(window.end,Date.parse(end))
    assert.equal(window.end - window.start,hours*3600000)
  }
})

test('支持非固定措辞的次日或按日重置预告（如 See you tomorrow.）', () => {
  const posted = '2026-12-31T04:13:28.000Z'
  const checkNow = Date.parse('2026-12-31T06:40:00.000Z')
  const payload = feed({
    codex: watch(Date.parse('2027-01-01T00:00:00.000Z'), {
      account: 'thsottiaux',
      text: 'See you tomorrow.',
      at: posted,
      scheduledAtEstimated: true,
    }),
  }, { generatedAt: '2026-12-31T06:35:17.186Z' })
  const data = parseSchedule(payload, checkNow)
  assert.deepEqual(data.events.codex.window, {
    start: Date.parse('2026-12-31T08:00:00Z'),
    end: Date.parse('2027-01-01T08:00:00Z'),
  })
  const futureAcct = { at: checkNow, used: 12, reset: Date.parse('2027-01-06T01:57:50Z') }
  assert.equal(format(futureAcct, data, checkNow), 'Codex 12% · 1d1h (1/1 16:00)')

  const dated = parseSchedule(feed({
    codex: watch(Date.parse('2027-01-02T00:00:00.000Z'), {
      account: 'thsottiaux',
      text: 'Another reset coming on Jan 1.',
      at: posted,
      scheduledAtEstimated: true,
    }),
  }, { generatedAt: '2026-12-31T06:35:17.186Z' }), checkNow)
  assert.equal(dated.events.codex.window.end, Date.parse('2027-01-02T08:00:00Z'))
})

test('缺少原文证据、日期矛盾或服务不符时不推算窗口', () => {
  const posted = '2026-12-29T00:58:00Z'
  for (const changes of [{account:'other'}, {text:'Maybe tomorrow'}, {text:''}, {type:'card'},
    {scheduledAt:'2027-01-02T08:00:00Z'}, {at:null}, {provider:'gemini'}]) {
    const result = parseSchedule(tomorrow(posted,'2026-12-30T08:00:00Z',changes), Date.parse(posted))
    assert.equal(result.events.codex,null)
  }
})
