const ENDPOINT = 'https://data.whenreset.dev/resets.json'
const PROVIDERS = { codex: 'codex', claude: 'claude', antigravity: 'gemini' }
export const PERIOD = 15 * 60_000
const MAX_AGE = 2 * 3600_000
const TIMEOUT = 12_000

function utc(raw) {
  if (typeof raw !== 'string' || !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{1,3})?Z$/.test(raw)) return NaN
  const ms = Date.parse(raw)
  return Number.isFinite(ms) && new Date(ms).toISOString().slice(0, 19) === raw.slice(0, 19) ? ms : NaN
}

const pacific = new Intl.DateTimeFormat('en-US', {
  timeZone: 'America/Los_Angeles', year: 'numeric', month: 'numeric', day: 'numeric',
  hourCycle: 'h23', hour: 'numeric',
})

function pacificParts(time) {
  const p = Object.fromEntries(pacific.formatToParts(time).map(x => [x.type, x.value]))
  return { date: Date.UTC(+p.year, +p.month - 1, +p.day), hour: +p.hour }
}

// Resolve the two midnights separately. Pacific days can span 23 or 25 hours.
function midnight(date) {
  for (const offset of [7, 8]) {
    const time = date + offset * 3600000
    const local = pacificParts(time)
    if (local.date === date && local.hour === 0) return time
  }
  return NaN
}

const HEDGED = /\b(?:maybe|might|possibly|probably|not sure)\b/i

function codexDay(row, now) {
  const posted = utc(row.at)
  const hint = utc(row.scheduledAt)
  const text = typeof row.text === 'string' ? row.text.trim() : ''
  if (row.account !== 'thsottiaux' || !(posted <= now) || !Number.isFinite(hint) ||
      !text || HEDGED.test(text)) return null
  const postedDay = pacificParts(posted).date
  let date
  if (/\btomorrow\b/i.test(text)) {
    date = postedDay + 86400000
  } else {
    const p = pacificParts(hint)
    date = p.hour === 0 && hint === midnight(p.date) ? p.date - 86400000 : p.date
    if (date < postedDay || date > postedDay + 7 * 86400000) return null
  }
  const start = midnight(date)
  const end = midnight(date + 86400000)
  // Use the source's estimated timestamp only to check the date, never as an exact reset.
  if (!(end > now && start < end && hint >= start && hint <= end)) return null
  return { start, end }
}

// A watch is a public announcement, not a historical event, a card or a forecast.
function announcement(row, provider, now) {
  if (!row || row.open !== true || row.type !== 'reset' ||
      row.silent || row.provisional || row.cancelled || row.canceled ||
      (row.provider && row.provider !== provider)) return null
  const at = utc(row.scheduledAt)
  if (row.expiresAt != null && !(utc(row.expiresAt) > now)) return null
  const source = /^https:\/\/(?:www\.)?(?:x|twitter)\.com\/\w+\/status\/\d+$/.test(row.url)
    ? row.url : 'https://whenreset.dev/' + provider
  const scope = typeof row.scope === 'string' && row.scope && row.scope !== 'unknown'
    ? row.scope : '范围不明'
  if (row.scheduledAtEstimated === true && provider === 'codex') {
    const window = codexDay(row, now)
    return window ? { window, scope, source } : null
  }
  if (!(at > now) || row.scheduledAtEstimated !== false) return null
  return { at, scope, source }
}

export function parseSchedule(text, now = Date.now()) {
  const data = JSON.parse(text)
  const built = utc(data.generatedAt)
  if (data.dataSchemaVersion !== 'public-api-1' || data.source !== 'live' ||
      !data.watch || typeof data.watch !== 'object' || Array.isArray(data.watch) ||
      !Number.isFinite(built) || built > now + 300_000 || now - built >= MAX_AGE)
    throw Error('Invalid or stale WhenReset response')
  const validUntil = Math.min(built + MAX_AGE, now + PERIOD + TIMEOUT + 10_000,
    data.expiresAt == null ? Infinity : utc(data.expiresAt))
  if (!(validUntil > now)) throw Error('Expired WhenReset response')
  const events = {}
  for (const [id, provider] of Object.entries(PROVIDERS)) {
    events[id] = announcement(data.watch[provider], provider, now)
  }
  return { built, validUntil, events }
}

export async function download(signal) {
  const res = await fetch(ENDPOINT, {
    method: 'GET', signal, redirect: 'error', credentials: 'omit',
    referrerPolicy: 'no-referrer', cache: 'no-store',
  })
  if (res.status !== 200 || !res.body) {
    const err = Error('WhenReset unavailable')
    const retry = res.headers.get('retry-after')
    if (retry) err.retryAt = /^\d+$/.test(retry) ? Date.now() + Number(retry) * 1000 : Date.parse(retry)
    await res.body?.cancel()
    throw err
  }
  let bytes = 0, text = ''
  const decoder = new TextDecoder('utf-8', { fatal: true })
  for await (const chunk of res.body) {
    bytes += chunk.byteLength
    if (bytes > 1024 * 1024) throw Error('Response too large')
    text += decoder.decode(chunk, { stream: true })
  }
  return text + decoder.decode()
}

// One cache for all services. An unavailable feed never blocks local readings.
export function scheduleCache({ load = download, now = Date.now, clock = globalThis } = {}) {
  let pending, deadline, schedule
  let nextRequest = 0, failures = 0

  function clear() {
    clock.clearTimeout(deadline)
    pending?.abort()
    pending = undefined
    schedule = undefined
  }

  async function refresh() {
    const controller = new AbortController()
    pending = controller
    deadline = clock.setTimeout(() => controller.abort(), TIMEOUT)
    try {
      const text = await load(controller.signal)
      if (pending !== controller) return
      controller.signal.throwIfAborted()
      const time = now()
      const next = parseSchedule(text, time)
      if (schedule && next.built < schedule.built) throw Error('Older snapshot')
      schedule = next
      failures = 0
      nextRequest = Math.max(time + 300_000, Math.min(time + PERIOD, next.validUntil))
    } catch (error) {
      if (pending !== controller) return
      schedule = undefined
      failures = Math.min(failures + 1, 3)
      nextRequest = Math.max(now() + PERIOD * 2 ** failures, Number(error?.retryAt) || 0)
    } finally {
      if (pending === controller) {
        clock.clearTimeout(deadline)
        pending = undefined
      }
    }
  }

  function poll(enabled) {
    if (!enabled) {
      clear()
      return null
    }
    const time = now()
    if (!pending && time >= nextRequest) {
      nextRequest = time + 300_000
      void refresh()
    }
    return schedule?.validUntil > time ? schedule : null
  }

  return { poll, clear }
}
