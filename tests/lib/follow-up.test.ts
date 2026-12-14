import { followUpsDue, followUpDate, parseOutcome, followUpMessage } from '@/lib/follow-up'

const now = new Date('2026-12-20T08:00:00Z')
const base = { title: 'Dev', company: 'Acme' }
const daysAgo = (n: number) => new Date(now.getTime() - n * 86400000).toISOString()

describe('parseOutcome', () => {
  test('accepts known outcomes and the old interview name', () => {
    expect(parseOutcome('ghosted')).toBe('ghosted')
    expect(parseOutcome('rejected_after_interview')).toBe('rejected')
    expect(parseOutcome('hired')).toBeNull()
    expect(parseOutcome(undefined)).toBeNull()
  })
})

describe('followUpDate', () => {
  test('is a week later at 9am in the form field shape', () => {
    expect(followUpDate(new Date('2026-12-12T15:00:00Z'))).toBe('2026-12-19T09:00')
  })
})

describe('followUpsDue', () => {
  test('lists due, undated and quiet jobs, skipping finished and pending ones', () => {
    const jobs = [
      { ...base, id: 'due', status: 'applied', applied_at: daysAgo(3), follow_up_date: '2026-12-20T09:00' },
      { ...base, id: 'later', status: 'applied', applied_at: daysAgo(3), follow_up_date: '2026-12-22T09:00' },
      { ...base, id: 'undated', status: 'interviewing', applied_at: daysAgo(8) },
      { ...base, id: 'quiet', status: 'applied', applied_at: daysAgo(25) },
      { ...base, id: 'fresh', status: 'applied', applied_at: daysAgo(2) },
      { ...base, id: 'done', status: 'applied', applied_at: daysAgo(30), outcome: 'rejected' },
      { ...base, id: 'pending', status: 'pending', follow_up_date: '2026-12-01T09:00' },
    ]
    const result = followUpsDue(jobs, now)
    expect(result.map(r => [r.job.id, r.reason])).toEqual([['quiet', 'quiet'], ['undated', 'no_date'], ['due', 'due']])
  })

  test('explains each reminder', () => {
    const [item] = followUpsDue([{ ...base, id: 'q', status: 'applied', applied_at: daysAgo(25) }], now)
    expect(followUpMessage(item)).toContain('25 days ago')
  })
})
