import { lstat, readFile } from 'node:fs/promises'
import { join } from 'node:path'

const beijing = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Asia/Shanghai', hourCycle: 'h23', month: 'numeric', day: 'numeric',
  hour: '2-digit', minute: '2-digit',
})

function parts(ms) {
  return Object.fromEntries(beijing.formatToParts(ms).map(({ type, value }) => [type, value]))
}

export function dateTime(ms, compact = false) {
  const p = parts(ms)
  const month = Number(p.month)
  const day = Number(p.day)
  return compact
    ? `${month}/${day} ${p.hour}:${p.minute}`
    : `${month}月${day}日 ${p.hour}:${p.minute}`
}

export const providers = {
  codex: { name: 'Codex', window: 'weekly' },
  claude: { name: 'Claude', window: 'weekly' },
  antigravity: { name: 'Antigravity', window: 'gemini-weekly' },
}

export const styles = ['compact', 'minimal', 'time', 'compact-spaced', 'zh-compact', 'full']

export function weekly(snapshot, now, id = 'codex') {
  const series = snapshot?.series?.[['local', id, 'default', providers[id].window].join('|')]
  if (snapshot?.version !== 1 || series?.windowMinutes !== 10080 ||
      !Array.isArray(series.points)) return null
  const point = series.points.at(-1)
  if (!Array.isArray(point) || point.length !== 3) return null
  const [time, used, reset] = point
  if (!Number.isSafeInteger(time) || time * 1000 <= now - 14 * 86400000 || time * 1000 > now + 300000 ||
      !Number.isInteger(used) || used < 0 || used > 100 ||
      !(reset === null || (Number.isSafeInteger(reset) && reset > 0 && reset < 1e11))) return null
  return { at: time * 1000, used, reset: reset === null ? null : reset * 1000 }
}

export async function readLocal() {
  const file = join(process.env.APPDATA, 'Orca', 'orca-usage-readings.json')
  const stat = await lstat(file)
  if (!stat.isFile() || stat.size > 2097152) throw Error('Usage unavailable')
  return JSON.parse(await readFile(file, 'utf8'))
}

export function duration(ms, style = 'full') {
  const minutes = Math.max(1, Math.floor(ms / 60000))
  const hours = Math.floor(minutes / 60)
  const days = Math.floor(hours / 24)
  const remHours = hours % 24
  const remMinutes = minutes % 60
  if (style === 'compact' || style === 'minimal') {
    if (days) return remHours ? `${days}d${remHours}h` : `${days}d`
    if (hours) return remMinutes ? `${hours}h${remMinutes}m` : `${hours}h`
    return `${minutes}m`
  }
  if (style === 'compact-spaced') {
    if (days) return remHours ? `${days}d ${remHours}h` : `${days}d`
    if (hours) return remMinutes ? `${hours}h ${remMinutes}min` : `${hours}h`
    return `${minutes}min`
  }
  if (style === 'zh-compact') {
    if (days) return remHours ? `${days}天${remHours}时` : `${days}天`
    if (hours) return remMinutes ? `${hours}时${remMinutes}分` : `${hours}时`
    return `${minutes}分`
  }
  if (days) return days + '天' + (remHours ? ' ' + remHours + '小时' : '')
  if (hours) return hours + '小时' + (remMinutes ? ' ' + remMinutes + '分钟' : '')
  return minutes + '分钟'
}

export function format(account, schedule, now, id = 'codex', style = 'compact') {
  const mode = styles.includes(style) ? style : 'compact'
  const expired = account && ((account.reset && account.reset <= now) ||
    (!account.reset && now - account.at > 86400000))
  const percent = !account ? '获取失败' : expired ? '已过期' : account.used + '%'
  const event = schedule && now < schedule.validUntil ? schedule.events[id] : null
  // Use the end of a date-only announcement as the countdown estimate.
  const advertised = event?.at ?? event?.window?.end
  const end = Math.min(...[account?.reset, advertised].filter(time => time > now))
  const label = providers[id].name + ' ' + percent
  if (!Number.isFinite(end)) return account && !expired ? label + ' 重置时间获取失败' : label
  if (mode === 'minimal') return `${label} · ${duration(end - now, 'minimal')}`
  if (mode === 'time') return `${label} → ${dateTime(end, true)}`
  if (mode === 'compact-spaced') {
    return `${label} ${duration(end - now, 'compact-spaced')} · ${dateTime(end, true)}`
  }
  if (mode === 'zh-compact') {
    return `${label} · 剩${duration(end - now, 'zh-compact')} (${dateTime(end, true)})`
  }
  if (mode === 'full') {
    return `${label} 重置倒计时 ${duration(end - now, 'full')} 重置于 ${dateTime(end)}`
  }
  return `${label} · ${duration(end - now, 'compact')} (${dateTime(end, true)})`
}
