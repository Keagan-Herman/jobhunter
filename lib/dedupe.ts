// Pure: the same opening often comes back from Adzuna, JSearch and the company's own career page with
// different ids. Match on company + title + city and keep the copy with the most detail.
import type { RawJob } from './sources/types'

const SOURCE_RANK: Record<string, number> = { greenhouse: 3, lever: 3, jsearch: 2, adzuna: 1 }

function normalise(text: string): string {
  return text
    .toLowerCase()
    .replace(/\b(pty|ltd|limited|inc|llc|gmbh|\(pty\)|plc)\b/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
}

function city(location: string): string {
  return normalise(location.split(',')[0] || '')
}

export function dedupeKey(job: Pick<RawJob, 'company' | 'title' | 'location'>): string {
  return `${normalise(job.company)}|${normalise(job.title)}|${city(job.location)}`
}

function better(a: RawJob, b: RawJob): RawJob {
  const rank = (SOURCE_RANK[b.source] ?? 0) - (SOURCE_RANK[a.source] ?? 0)
  if (rank !== 0) return rank > 0 ? b : a
  return b.description.length > a.description.length ? b : a
}

export function dedupeJobs(list: RawJob[]): RawJob[] {
  const byKey = new Map<string, RawJob>()
  const seenIds = new Set<string>()
  for (const job of list) {
    if (seenIds.has(job.id)) continue
    seenIds.add(job.id)
    const key = dedupeKey(job)
    const existing = byKey.get(key)
    byKey.set(key, existing ? better(existing, job) : job)
  }
  return [...byKey.values()]
}
