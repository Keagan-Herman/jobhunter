import {
  shortlistDate, isShortlistDate, shortlistSince, clampMinScore, decisionOf, parsePipelineStatus,
  parseCursor, parseDays, parseDecision, signalTypeFor, parseTracking, parseSettings, isPushToken,
  parseDevice, countMissingSkills,
} from '@/lib/v1/rules'

describe('shortlist dates', () => {
  test('a late UTC evening is already the next day in South Africa', () => {
    expect(shortlistDate(new Date('2026-12-11T22:30:00Z'))).toBe('2026-12-12')
  })

  test('accepts a real calendar date', () => {
    expect(isShortlistDate('2026-12-12')).toBe(true)
  })

  test('rejects an impossible date', () => {
    expect(isShortlistDate('2026-02-30')).toBe(false)
  })

  test('looks back seven days in the database timestamp format', () => {
    expect(shortlistSince(new Date('2026-12-12T06:00:00Z'))).toBe('2026-12-05 06:00:00')
  })

  test('keeps the minimum score between 0 and 100', () => {
    expect([clampMinScore(140), clampMinScore(-5), clampMinScore('abc')]).toEqual([100, 0, 60])
  })
})

describe('decisions', () => {
  test('a pending job with a saved time reads as saved', () => {
    expect(decisionOf({ status: 'pending', saved_at: '2026-12-12T06:00:00Z' })).toBe('saved')
  })

  test('a skipped job reads as skipped even if it was saved earlier', () => {
    expect(decisionOf({ status: 'skipped', saved_at: '2026-12-12T06:00:00Z' })).toBe('skipped')
  })

  test('accepts a save with a client id', () => {
    expect(parseDecision({ action: 'save', client_id: 'abcd1234' })).toEqual({ action: 'save', clientId: 'abcd1234', reason: null })
  })

  test('keeps the reason on a skip', () => {
    expect(parseDecision({ action: 'skip', client_id: 'abcd1234', reason: 'salary' })).toEqual({ action: 'skip', clientId: 'abcd1234', reason: 'salary' })
  })

  test('rejects a decision without a usable client id', () => {
    expect(parseDecision({ action: 'save', client_id: 'short' })).toHaveProperty('error')
  })

  test('rejects an unknown action', () => {
    expect(parseDecision({ action: 'delete', client_id: 'abcd1234' })).toHaveProperty('error')
  })

  test('an undo needs the client id it takes back', () => {
    expect(parseDecision({ action: 'undo', client_id: 'abcd1234' })).toHaveProperty('error')
  })

  test('maps skip reasons to learned signal types', () => {
    expect(['stack', 'too senior', 'salary', 'location', 'boring'].map(signalTypeFor)).toEqual(['stack', 'seniority', 'salary', 'location', 'preference'])
  })
})

describe('lists and paging', () => {
  test('accepts a known pipeline list', () => {
    expect(parsePipelineStatus('saved')).toBe('saved')
  })

  test('rejects an unknown pipeline list', () => {
    expect(parsePipelineStatus('pending')).toBeNull()
  })

  test('falls back to the first page for a bad cursor', () => {
    expect([parseCursor('30'), parseCursor('-1'), parseCursor('x')]).toEqual([30, 0, 0])
  })

  test('keeps the skills gap window between 1 and 30 days', () => {
    expect([parseDays('14'), parseDays('90'), parseDays(undefined)]).toEqual([14, 7, 7])
  })
})

describe('tracking and settings', () => {
  test('rejects an empty tracking update', () => {
    expect(parseTracking({})).toHaveProperty('error')
  })

  test('rejects a badly formed interview date', () => {
    expect(parseTracking({ interview_date: 'next week' })).toHaveProperty('error')
  })

  test('rejects a minimum score that is not a whole number from 0 to 100', () => {
    expect(parseSettings({ shortlist_min_score: 120 })).toHaveProperty('error')
  })

  test('accepts turning push off', () => {
    expect(parseSettings({ push_enabled: false })).toEqual({ push_enabled: false })
  })
})

describe('devices', () => {
  test('accepts an Expo push token', () => {
    expect(isPushToken('ExponentPushToken[abcdefghij123]')).toBe(true)
  })

  test('rejects anything else as a push token', () => {
    expect(isPushToken('https://example.com/abcdefghij')).toBe(false)
  })

  test('rejects an unknown platform', () => {
    expect(parseDevice({ token: 'ExponentPushToken[abcdefghij123]', platform: 'web' })).toHaveProperty('error')
  })
})

describe('skills gap counting', () => {
  test('groups spellings and puts the most common skill first', () => {
    const gap = countMissingSkills([
      { id: 'a', missing_skills: ['Docker', 'AWS'] },
      { id: 'b', missing_skills: ['docker'] },
      { id: 'c', missing_skills: ['Docker'] },
    ])
    expect(gap.map(s => [s.skill, s.count])).toEqual([['Docker', 3], ['AWS', 1]])
  })

  test('on a tie, keeps the spelling from the first job', () => {
    expect(countMissingSkills([{ id: 'a', missing_skills: ['React'] }, { id: 'b', missing_skills: ['react'] }])[0].skill).toBe('React')
  })

  test('counts a skill once per job', () => {
    expect(countMissingSkills([{ id: 'a', missing_skills: ['Go', 'go'] }])[0].count).toBe(1)
  })
})
