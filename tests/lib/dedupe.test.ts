import { dedupeKey, dedupeJobs } from '@/lib/dedupe'
import type { RawJob } from '@/lib/sources/types'

const job = (overrides: Partial<RawJob>): RawJob => ({
  id: 'x', title: 'Software Engineer', company: 'Acme', location: 'Cape Town, Western Cape', description: 'short',
  salary_min: null, salary_max: null, url: 'https://example.com', source: 'adzuna', ...overrides
})

describe('dedupeKey', () => {
  test('treats company suffixes as the same company', () => {
    expect(dedupeKey(job({ company: 'Acme (Pty) Ltd' }))).toBe(dedupeKey(job({ company: 'Acme' })))
  })

  test('uses only the city from the location', () => {
    expect(dedupeKey(job({ location: 'Cape Town' }))).toBe(dedupeKey(job({ location: 'Cape Town, South Africa' })))
  })
})

describe('dedupeJobs', () => {
  test('keeps one copy of the same role from two sources', () => {
    const result = dedupeJobs([job({ id: 'a' }), job({ id: 'b', source: 'jsearch' })])
    expect(result).toHaveLength(1)
  })

  test('prefers the company career page over a job board', () => {
    const result = dedupeJobs([job({ id: 'a' }), job({ id: 'gh', source: 'greenhouse' })])
    expect(result[0].id).toBe('gh')
  })

  test('prefers the longer description from the same kind of source', () => {
    const result = dedupeJobs([job({ id: 'a' }), job({ id: 'b', description: 'a much longer description' })])
    expect(result[0].id).toBe('b')
  })

  test('keeps different roles', () => {
    const result = dedupeJobs([job({ id: 'a' }), job({ id: 'b', title: 'Data Analyst' })])
    expect(result).toHaveLength(2)
  })
})
