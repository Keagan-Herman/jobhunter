import { scanMessage, rescoreMessage } from '@/lib/scan-message'

describe('scanMessage', () => {
  test('says when nothing new was found', () => {
    expect(scanMessage({ found: 1, saved: 0 })).toBe('Found 1 job, none new since your last scan')
  })
  test('mentions jobs that still need scoring and jobs left for the next scan', () => {
    expect(scanMessage({ found: 40, saved: 12, unscored: 7, deferred: 3 })).toBe(
      "Found 40 jobs and saved 12 new. 7 jobs couldn't be scored in time, press Recalibrate in a minute to score them. 3 more will be saved on your next scan"
    )
  })
  test('keeps it short when everything was scored', () => {
    expect(scanMessage({ found: 10, saved: 10, unscored: 0 })).toBe('Found 10 jobs and saved 10 new')
  })
})

describe('rescoreMessage', () => {
  test('says how many are left', () => {
    expect(rescoreMessage(1, 2)).toBe('Scored 1 job. 2 still not scored, try Recalibrate again in a minute')
    expect(rescoreMessage(4)).toBe('Scored 4 jobs')
  })
})
