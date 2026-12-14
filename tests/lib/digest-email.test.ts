import { buildDigest, escapeHtml, digestSince, isAllowedRecipient, digestSubject } from '@/lib/digest-email'

const listing = {
  title: 'Frontend Developer', company: 'Acme', location: 'Cape Town', score: 82,
  score_reason: 'Strong React match', missing_skills: ['GraphQL'], url: 'https://example.com/job'
}

describe('escapeHtml', () => {
  test('escapes tags and quotes', () => {
    expect(escapeHtml('<b>"x"</b>')).toBe('&lt;b&gt;&quot;x&quot;&lt;/b&gt;')
  })
})

describe('buildDigest', () => {
  test('counts the matches in the subject', () => {
    const { subject } = buildDigest({ firstName: 'Sam', siteUrl: '', jobs: [listing, listing] })
    expect(subject).toBe('Your top 2 new job matches today')
  })

  test('escapes a job title', () => {
    const { html } = buildDigest({ firstName: 'Sam', siteUrl: '', jobs: [{ ...listing, title: '<script>x</script>' }] })
    expect(html).not.toContain('<script>')
  })

  test('drops a link that is not http', () => {
    const { html } = buildDigest({ firstName: 'Sam', siteUrl: '', jobs: [{ ...listing, url: 'javascript:alert(1)' }] })
    expect(html).not.toContain('javascript:')
  })

  test('lists the missing skills', () => {
    const { html } = buildDigest({ firstName: 'Sam', siteUrl: '', jobs: [listing] })
    expect(html).toContain('Missing: GraphQL')
  })
})

describe('digestSince', () => {
  test('converts an ISO time to the SQLite format', () => {
    expect(digestSince('2026-12-11T04:00:00.000Z', new Date())).toBe('2026-12-11 04:00:00')
  })

  test('falls back to the last 24 hours', () => {
    expect(digestSince(null, new Date('2026-12-12T04:00:00Z'))).toBe('2026-12-11 04:00:00')
  })
})

describe('isAllowedRecipient', () => {
  test('matches regardless of case and spaces', () => {
    expect(isAllowedRecipient(' Me@Example.com ', 'other@x.com, me@example.com')).toBe(true)
  })

  test('refuses everyone when no list is set', () => {
    expect(isAllowedRecipient('me@example.com', undefined)).toBe(false)
  })
})

describe('follow-ups in the digest', () => {
  const followUp = { title: 'Backend Developer', company: 'Yoco', message: 'Follow-up due. You applied 7 days ago.' }

  test('names both in the subject', () => {
    expect(digestSubject(2, 1)).toBe('Your top 2 new job matches today, and 1 follow-up due')
    expect(digestSubject(0, 3)).toBe('3 follow-ups due today')
    expect(digestSubject(1, 0)).toBe('Your top 1 new job match today')
  })

  test('lists follow-ups even with no new matches', () => {
    const { html, text } = buildDigest({ firstName: 'Sam', siteUrl: '', jobs: [], followUps: [followUp] })
    expect(html).toContain('Follow-ups due')
    expect(html).toContain('Backend Developer · Yoco')
    expect(text).toContain('Backend Developer at Yoco')
  })

  test('escapes a follow-up title', () => {
    const { html } = buildDigest({ firstName: 'Sam', siteUrl: '', jobs: [], followUps: [{ ...followUp, title: '<img src=x>' }] })
    expect(html).not.toContain('<img')
  })
})
