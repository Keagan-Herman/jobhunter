import type { RawJob } from '@/lib/sources/types'
import { parseJobLink, greenhouseApiUrl, leverApiUrl, fromGreenhouse, fromLever, jobFromHtml } from '@/lib/job-link'
import { safeFetchText } from '@/lib/safe-fetch'

// Turns a pasted job link into a listing. Greenhouse and Lever links use their public APIs for the
// full description; any other site is read from the page (its JobPosting data, or its visible text).
export async function fetchLinkedJob(input: string): Promise<RawJob> {
  const link = parseJobLink(input)
  if (!link) throw new Error('That doesn\'t look like a web link')

  if (link.kind === 'greenhouse') {
    const { body } = await safeFetchText(greenhouseApiUrl(link), 'application/json')
    const job = fromGreenhouse(link, JSON.parse(body))
    if (job) return { ...job, url: link.url }
  } else if (link.kind === 'lever') {
    const { body } = await safeFetchText(leverApiUrl(link), 'application/json')
    const job = fromLever(link, JSON.parse(body))
    if (job) return { ...job, url: link.url }
  }

  const page = await safeFetchText(link.url)
  const job = jobFromHtml(page.body, link.url)
  if (!job) {
    throw new Error('Couldn\'t read a job description from that page. Paste the description instead.')
  }
  return job
}
