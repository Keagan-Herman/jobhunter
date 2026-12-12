import { buildDigest, escapeHtml, digestSince, isAllowedRecipient } from '@/lib/digest-email'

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
