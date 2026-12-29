import { readLocal, providers, weekly, format } from './usage.mjs'
import { download, scheduleCache } from './schedule.mjs'

const POLL_MS = 10_000

// Poll local readings independently of the slower public schedule.
export function start(orca, { load = download, read = readLocal, now = Date.now,
  clock = globalThis } = {}) {
  const previous = new Map()
  let stopped = false
  let timer
  const cache = scheduleCache({ load, now, clock })

  async function tick() {
    if (stopped) return
    try {
      const { settings } = await orca.host.call('settings.get')
      if (stopped) return
      const enabled = Object.keys(providers).filter(id => settings[id] ?? (id === 'codex'))
      const style = settings.style
      const schedule = cache.poll(enabled.length > 0 && settings.announcements !== false)
      const snapshot = enabled.length ? await read().catch(() => null) : null
      const time = now()
      for (const id of Object.keys(providers)) {
        if (stopped) return
        const text = enabled.includes(id)
          ? format(weekly(snapshot, time, id), schedule, time, id, style) : ''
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
    cache.clear()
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
