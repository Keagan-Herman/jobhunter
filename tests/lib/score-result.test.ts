import { normaliseScoreResult, notScored, isUnscored } from '@/lib/score-result'

describe('normaliseScoreResult', () => {
  test('keeps a valid score', () => {
    const result = normaliseScoreResult({ score: 82, reason: 'Good fit' }, [])
    expect(result.score).toBe(82)
  })

  test('marks a valid score as trusted', () => {
    const result = normaliseScoreResult({ score: 82, reason: 'Good fit' }, [])
    expect(result.score_is_fallback).toBe(false)
  })

  test('caps a score above 100', () => {
    const result = normaliseScoreResult({ score: 140 }, [])
    expect(result.score).toBe(100)
  })

  test('raises a negative score to 0', () => {
    const result = normaliseScoreResult({ score: -5 }, [])
    expect(result.score).toBe(0)
  })

  test('rounds a decimal score', () => {
    const result = normaliseScoreResult({ score: 71.6 }, [])
    expect(result.score).toBe(72)
  })

  test('saves a missing score as not scored', () => {
    const result = normaliseScoreResult({ reason: 'No number here' }, [])
    expect(result.score).toBeNull()
  })

  test('saves a non-numeric score as not scored', () => {
    const result = normaliseScoreResult({ score: 'high' }, [])
    expect(result.score).toBeNull()
  })

  test('saves an empty reply as not scored', () => {
    const result = normaliseScoreResult(null, [])
    expect(result.score_is_fallback).toBe(true)
  })

  test('falls back to the detected stack when the model returns none', () => {
    const result = normaliseScoreResult({ score: 60, stack: [] }, ['React'])
    expect(result.stack).toEqual(['React'])
  })

  test('drops duplicate and non-text skills', () => {
    const result = normaliseScoreResult({ score: 60, missing_skills: ['Docker', 'docker', 42, ' '] }, [])
    expect(result.missing_skills).toEqual(['Docker'])
  })

  test('keeps at most five dealbreakers', () => {
    const result = normaliseScoreResult({ score: 10, dealbreakers: ['a', 'b', 'c', 'd', 'e', 'f'] }, [])
    expect(result.dealbreakers).toHaveLength(5)
  })
})

describe('notScored', () => {
  test('has no number', () => {
    expect(notScored('Groq was down', []).score).toBeNull()
  })
})

describe('isUnscored', () => {
  test('treats a null score as unscored', () => {
    expect(isUnscored({ score: null, score_is_fallback: false })).toBe(true)
  })

  test('treats an old fallback 50 as unscored', () => {
    expect(isUnscored({ score: 50, score_is_fallback: true })).toBe(true)
  })

  test('treats a real score as scored', () => {
    expect(isUnscored({ score: 50, score_is_fallback: false })).toBe(false)
  })
})
