import { parseBoard, htmlToText, mapGreenhouse, mapLever, filterRelevant } from '@/lib/sources/career-pages-parse'
import type { RawJob } from '@/lib/sources/types'

const job = (overrides: Partial<RawJob>): RawJob => ({
  id: 'x', title: 'Software Engineer', company: 'Acme', location: '', description: '',
  salary_min: null, salary_max: null, url: 'https://example.com', source: 'greenhouse', ...overrides
})

describe('parseBoard', () => {
  test('reads the short greenhouse form', () => {
    expect(parseBoard('greenhouse:Acme')).toEqual({ provider: 'greenhouse', token: 'acme' })
  })

  test('reads a greenhouse board link', () => {
    expect(parseBoard('https://job-boards.greenhouse.io/acme')).toEqual({ provider: 'greenhouse', token: 'acme' })
  })

  test('reads a lever board link', () => {
    expect(parseBoard('https://jobs.lever.co/acme/1234')).toEqual({ provider: 'lever', token: 'acme' })
  })

  test('ignores an unknown site', () => {
    expect(parseBoard('https://example.com/careers')).toBeNull()
  })
})

describe('htmlToText', () => {
  test('decodes entity-encoded html into lines', () => {
    expect(htmlToText('&lt;p&gt;Hello &amp;amp; welcome&lt;/p&gt;&lt;ul&gt;&lt;li&gt;React&lt;/li&gt;&lt;/ul&gt;')).toBe('Hello & welcome\n- React')
  })
})

describe('mapGreenhouse', () => {
  test('prefixes ids with the board token', () => {
    const jobs = mapGreenhouse('acme', { jobs: [{ id: 7, title: 'Dev', location: { name: 'Remote' }, absolute_url: 'https://x', content: '' }] })
    expect(jobs[0].id).toBe('gh_acme_7')
  })

  test('returns nothing for an unexpected payload', () => {
    expect(mapGreenhouse('acme', { nope: true })).toEqual([])
  })
})

describe('mapLever', () => {
  test('keeps a yearly salary range', () => {
    const jobs = mapLever('acme', [{ id: 'a1', text: 'Dev', categories: {}, hostedUrl: 'https://x', salaryRange: { interval: 'per-year-salary', min: 500000, max: 700000 } }])
    expect(jobs[0].salary_min).toBe(500000)
  })

  test('drops an hourly salary range', () => {
    const jobs = mapLever('acme', [{ id: 'a1', text: 'Dev', categories: {}, hostedUrl: 'https://x', salaryRange: { interval: 'per-hour-wage', min: 20, max: 30 } }])
    expect(jobs[0].salary_min).toBeNull()
  })
})

describe('filterRelevant', () => {
  test('keeps a title that shares a search word', () => {
    const kept = filterRelevant([job({ title: 'Senior Frontend Engineer' })], ['frontend developer'], 'za')
    expect(kept).toHaveLength(1)
  })

  test('drops an unrelated title', () => {
    const kept = filterRelevant([job({ title: 'Account Executive' })], ['frontend developer'], 'za')
    expect(kept).toHaveLength(0)
  })

  test('drops a role in another country', () => {
    const kept = filterRelevant([job({ title: 'Frontend Engineer', location: 'Berlin, Germany' })], ['frontend'], 'za')
    expect(kept).toHaveLength(0)
  })

  test('keeps a remote role', () => {
    const kept = filterRelevant([job({ title: 'Frontend Engineer', location: 'Remote - EMEA' })], ['frontend'], 'za')
    expect(kept).toHaveLength(1)
  })
})
