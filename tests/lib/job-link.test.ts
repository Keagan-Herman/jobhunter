import { parseJobLink, jobFromHtml, jobFromText, greenhouseApiUrl } from '@/lib/job-link'

describe('parseJobLink', () => {
  test('recognises Greenhouse and Lever links', () => {
    const gh = parseJobLink('https://boards.greenhouse.io/yoco/jobs/4567890')
    expect(gh?.kind).toBe('greenhouse')
    if (gh?.kind === 'greenhouse') expect(greenhouseApiUrl(gh)).toBe('https://boards-api.greenhouse.io/v1/boards/yoco/jobs/4567890')
    expect(parseJobLink('https://jobs.lever.co/acme/0f8fad5b-d9cb-469f-a165-70867728950e')?.kind).toBe('lever')
    expect(parseJobLink('https://example.com/careers/dev')?.kind).toBe('web')
  })

  test('refuses links that are not plain web links', () => {
    expect(parseJobLink('javascript:alert(1)')).toBeNull()
    expect(parseJobLink('file:///etc/passwd')).toBeNull()
    expect(parseJobLink('https://user:pw@example.com/job')).toBeNull()
    expect(parseJobLink('http://example.com:8080/job')).toBeNull()
    expect(parseJobLink('not a link')).toBeNull()
  })
})

describe('jobFromHtml', () => {
  const description = 'We are hiring a React developer to build our payments dashboard. '.repeat(5)

  test('reads JobPosting data', () => {
    const html = `<html><head><script type="application/ld+json">${JSON.stringify({
      '@type': 'JobPosting',
      title: 'Frontend Developer',
      description: `<p>${description}</p>`,
      hiringOrganization: { name: 'Acme' },
      jobLocation: { address: { addressLocality: 'Cape Town' } },
      baseSalary: { currency: 'ZAR', value: { minValue: 40000, maxValue: 55000, unitText: 'MONTH' } },
    })}</script></head><body></body></html>`
    const job = jobFromHtml(html, 'https://acme.example/jobs/1')
    expect(job?.title).toBe('Frontend Developer')
    expect(job?.company).toBe('Acme')
    expect(job?.salary_currency).toBe('ZAR')
    expect(job?.salary_period).toBe('month')
    expect(job?.description).toContain('payments dashboard')
  })

  test('falls back to the page text', () => {
    const html = `<html><head><title>Backend Engineer | Acme</title></head><body><main>${description}</main></body></html>`
    const job = jobFromHtml(html, 'https://acme.example/jobs/2')
    expect(job?.title).toContain('Backend Engineer')
    expect(job?.description).toContain('payments dashboard')
  })

  test('gives up on a page with almost no text', () => {
    expect(jobFromHtml('<html><title>Login</title><body>Sign in</body></html>', 'https://x.example')).toBeNull()
  })
})

describe('jobFromText', () => {
  test('needs a real description', () => {
    expect(jobFromText({ description: 'too short' })).toBeNull()
  })

  test('gives the same id for the same text', () => {
    const description = 'Senior Flutter developer for a fintech app in Johannesburg. '.repeat(3)
    const a = jobFromText({ description })
    const b = jobFromText({ description, title: 'Other title' })
    expect(a?.id).toBe(b?.id as string)
    expect(b?.title).toBe('Other title')
  })

  test('drops a link that is not http', () => {
    const job = jobFromText({ description: 'x'.repeat(120), url: 'javascript:alert(1)' })
    expect(job?.url).toBe('')
  })
})
