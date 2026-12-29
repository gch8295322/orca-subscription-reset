import { readLocal, providers, weekly, format } from './usage.mjs'
import { download, nextReset, PERIOD, MAX_AGE } from './schedule.mjs'

const POLL_MS = 10_000
const TIMEOUT_MS = 12_000

// Poll local readings independently of the slower public schedule.
export function start(orca, { load = download, read = readLocal, now = Date.now,
  clock = globalThis } = {}) {
  const previous = new Map()
  let stopped = false
  let timer, pending, deadline, schedule
  let nextRequest = 0

  function cancelRequest() {
    clock.clearTimeout(deadline)
    pending?.abort()
    pending = undefined
    schedule = undefined
    nextRequest = 0
  }

  async function refresh() {
    const controller = new AbortController()
    pending = controller
    deadline = clock.setTimeout(() => controller.abort(), TIMEOUT_MS)
    try {
      const html = await load(controller.signal)
      if (stopped || controller !== pending || controller.signal.aborted) return
      const time = now()
      const result = nextReset(html, time)
      const validUntil = Math.min(result.built + MAX_AGE, time + PERIOD + TIMEOUT_MS + POLL_MS)
      schedule = { ...result, validUntil }
      nextRequest = Math.min(time + PERIOD, validUntil, result.event?.at ?? Infinity)
    } catch {
      if (controller === pending) schedule = undefined
    } finally {
      if (controller === pending) {
        clock.clearTimeout(deadline)
        pending = undefined
        if (controller.signal.aborted) schedule = undefined
      }
    }
  }

  async function tick() {
    if (stopped) return
    try {
      const { settings } = await orca.host.call('settings.get')
      if (stopped) return
      const enabled = Object.keys(providers).filter(id => settings[id] ?? (id === 'codex'))
      if (!enabled.includes('codex') || settings.announcements === false) {
        cancelRequest()
      } else if (!pending && now() >= nextRequest) {
        nextRequest = now() + PERIOD
        void refresh()
      }

      const snapshot = enabled.length ? await read().catch(() => null) : null
      const time = now()
      for (const id of Object.keys(providers)) {
        if (stopped) return
        const text = enabled.includes(id)
          ? format(weekly(snapshot, time, id), schedule, time, id) : ''
        if (previous.get(id) === text) continue
        const item = text ? { id, text, visible: true } : { id, visible: false }
        await orca.host.call('statusBar.update', item)
        previous.set(id, text)
      }
    } catch {
      if (!stopped) console.warn('Subscription Reset: host unavailable')
    } finally {
      if (!stopped) timer = clock.setTimeout(tick, POLL_MS)
    }
  }

  void tick()
  return () => {
    stopped = true
    clock.clearTimeout(timer)
    cancelRequest()
  }
}

let stop
export default function activate(orca) {
  deactivate()
  stop = start(orca)
}

export function deactivate() {
  stop?.()
  stop = undefined
}
