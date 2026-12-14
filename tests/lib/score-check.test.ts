import { checkScores } from '@/lib/score-check'

const job = (score: number | null, status: string, title = 'Dev') => ({ score, status, title, company: 'Acme' })

describe('checkScores', () => {
  test('is empty when nothing has been decided', () => {
    const result = checkScores([job(80, 'pending'), job(null, 'applied')])
    expect(result.decided).toBe(0)
    expect(result.agreement).toBeNull()
    expect(result.disagreements).toEqual([])
  })

  test('measures agreement and averages', () => {
    const result = checkScores([
      job(90, 'applied'), job(70, 'interviewing'), job(30, 'skipped'), job(85, 'skipped', 'Missed'),
    ])
    expect(result.decided).toBe(4)
    expect(result.agreement).toBe(0.75)
    expect(result.averageWanted).toBe(80)
    expect(result.averageSkipped).toBe(58)
    expect(result.disagreements).toEqual([{ title: 'Missed', company: 'Acme', score: 85, status: 'skipped' }])
  })

  test('lists the furthest-off disagreements first', () => {
    const result = checkScores([job(20, 'applied', 'Far'), job(55, 'applied', 'Near')])
    expect(result.disagreements.map(d => d.title)).toEqual(['Far', 'Near'])
  })
})
