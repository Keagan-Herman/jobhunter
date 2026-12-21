// The note the dashboard shows after a scan. Pure so it can be tested.
export interface ScanSummary {
  found: number
  saved: number
  scored?: number
  unscored?: number
  deferred?: number
}

function plural(count: number, one: string, many: string): string {
  return `${count} ${count === 1 ? one : many}`
}

export function scanMessage({ found, saved, unscored = 0, deferred = 0 }: ScanSummary): string {
  if (saved === 0) {
    return `Found ${plural(found, 'job', 'jobs')}, none new since your last scan`
  }
  const parts = [`Found ${plural(found, 'job', 'jobs')} and saved ${saved} new`]
  if (unscored > 0) {
    parts.push(`${plural(unscored, 'job', 'jobs')} couldn't be scored in time, press Recalibrate in a minute to score ${unscored === 1 ? 'it' : 'them'}`)
  }
  if (deferred > 0) {
    parts.push(`${deferred} more will be saved on your next scan`)
  }
  return parts.join('. ')
}

export function rescoreMessage(rescored: number, remaining = 0): string {
  const done = `Scored ${plural(rescored, 'job', 'jobs')}`
  if (remaining > 0) return `${done}. ${remaining} still not scored, try Recalibrate again in a minute`
  return done
}
