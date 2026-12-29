const PAGE = 'https://www.tsalon.tech/en/whenreset/'
export const PERIOD = 15 * 60000
export const MAX_AGE = 2 * 3600000

function parseTime(value) {
  const time = Date.parse(value.replace(' ', 'T') + ':00+08:00')
  if (!Number.isFinite(time) ||
      new Date(time + 8 * 3600000).toISOString().slice(0, 16).replace('T', ' ') !== value)
    throw Error('Invalid date')
  return time
}

export function nextReset(html, now = Date.now()) {
  const stamp = /WhenReset\.dev Event Records · Read at (\d{4}-\d\d-\d\d \d\d:\d\d) \(UTC\+8\)/.exec(html)
  if (!stamp) throw Error('Unknown page')
  const built = parseTime(stamp[1])
  if (now - built >= MAX_AGE || built > now + 300000) throw Error('Expired')
  // Never use the historical reference point or another provider's daily schedule.
  const section = html.split('<div id="section-codex"')
  if (section.length !== 2) throw Error('Missing Codex section')
  const block = section[1].split('<div id="section-')[0]
  if (!block.includes('class="event-readout"')) throw Error('Incomplete page')
  const header = block.split('class="event-readout"')[0]
  const banners = header.split('class="alert-banner"').slice(1)
  const events = []
  for (const banner of banners) {
    const title = /class="alert-title">([^<]+)</.exec(banner)?.[1]
    if (!title || !/\bCodex\b/i.test(title) || !/\breset\b/i.test(title) ||
        /\b(card|cards|prediction|estimate|cancelled|canceled)\b/i.test(title)) continue
    const meta = /class="alert-meta">Scheduled in the source: (\d{4}-\d\d-\d\d \d\d:\d\d) \(UTC\+8\)</.exec(banner)
    if (!meta) continue
    const at = parseTime(meta[1])
    if (at <= now) continue
    const source = /href="(https:\/\/x\.com\/\w+\/status\/\d+)"/.exec(banner)?.[1] ?? PAGE
    const scope = /Scope: ([^<|]{1,70})/.exec(banner)?.[1]?.trim() || '范围不明'
    events.push({ at, source, scope })
  }
  return { built, event: events.sort((a, b) => a.at - b.at)[0] ?? null }
}

export async function download(signal) {
  const res = await fetch(PAGE, {
    method: 'GET', signal, redirect: 'error', credentials: 'omit',
    referrerPolicy: 'no-referrer', cache: 'no-store',
  })
  if (res.status !== 200 || !res.body) throw Error('Unavailable')
  let bytes = 0, html = ''
  const decoder = new TextDecoder('utf-8', { fatal: true })
  for await (const chunk of res.body) {
    bytes += chunk.byteLength
    if (bytes > 512 * 1024) throw Error('Response too large')
    html += decoder.decode(chunk, { stream: true })
  }
  return html + decoder.decode()
}
