import { limitsFor, limitsActive, isUnlimited, usageDay, limitMessage } from '@/lib/usage-limits'

describe('usage limits', () => {
  test('uses defaults and env overrides', () => {
    expect(limitsFor('scan', {})).toEqual({ perUser: 3, site: 150 })
    expect(limitsFor('scan', { LIMIT_SCAN_PER_DAY: '5', SITE_LIMIT_SCAN_PER_DAY: '20' })).toEqual({ perUser: 5, site: 20 })
    expect(limitsFor('cover_letter', { LIMIT_COVER_LETTER_PER_DAY: 'abc' }).perUser).toBe(10)
  })

  test('only applies on the hosted app unless switched off', () => {
    expect(limitsActive({})).toBe(false)
    expect(limitsActive({ VERCEL: '1' })).toBe(true)
    expect(limitsActive({ VERCEL: '1', USAGE_LIMITS: 'off' })).toBe(false)
  })

  test('matches unlimited emails case-insensitively', () => {
    const env = { UNLIMITED_EMAILS: ' Owner@Example.com , other@example.com' }
    expect(isUnlimited('owner@example.com', env)).toBe(true)
    expect(isUnlimited('someone@example.com', env)).toBe(false)
    expect(isUnlimited(null, env)).toBe(false)
  })

  test('counts per UTC day', () => {
    expect(usageDay(new Date('2026-12-12T23:30:00Z'))).toBe('2026-12-12')
  })

  test('explains which limit was hit', () => {
    expect(limitMessage('scan', 'user', 3)).toContain("today's 3 scans")
    expect(limitMessage('parse_cv', 'site', 100)).toContain('shared daily limit')
  })
})
