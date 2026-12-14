import { withTimeout } from '@/lib/timeout'
import { getCountryName } from '@/lib/matching'
import type { RawJob } from './types'
import { currencyForCountry, normaliseCurrency, normalisePeriod } from '@/lib/salary'
import { mapGreenhouse, mapLever, type Board } from './career-pages-parse'

interface AdzunaJob {
  id: string
  title: string
  company: { display_name: string }
  location: { display_name: string }
  description: string
  salary_min: number | null
  salary_max: number | null
  redirect_url: string
}

export async function fetchAdzunaJobs(term: string, country: string, remoteOnly: boolean, salaryMin: number | null): Promise<RawJob[]> {
  try {
    const url = new URL(`https://api.adzuna.com/v1/api/jobs/${country}/search/1`)
    url.searchParams.set('app_id', process.env.ADZUNA_APP_ID!)
    url.searchParams.set('app_key', process.env.ADZUNA_API_KEY!)
    url.searchParams.set('results_per_page', '10')
    url.searchParams.set('what', remoteOnly ? `${term} remote` : term)
    url.searchParams.set('content-type', 'application/json')
    if (salaryMin) url.searchParams.set('salary_min', String(salaryMin))

    const res = await withTimeout(fetch(url.toString()), 10000, `Adzuna: ${term}`)
    const data = (await res.json()) as { results?: AdzunaJob[] }
    return (data.results || []).map(job => ({
      id: String(job.id),
      title: job.title,
      company: job.company?.display_name || 'Unknown',
      location: job.location?.display_name || '',
      description: job.description || '',
      salary_min: job.salary_min || null,
      salary_max: job.salary_max || null,
      url: job.redirect_url,
      source: 'adzuna',
      // Adzuna reports annual salaries in the searched country's currency, and its API only
      // returns a short snippet of each description.
      salary_currency: job.salary_min || job.salary_max ? currencyForCountry(country) : null,
      salary_period: job.salary_min || job.salary_max ? 'year' as const : null,
      description_is_snippet: true,
    }))
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : String(err)
    console.log(`[ADZUNA] Failed for "${term}": ${message}`)
    return []
  }
}

interface JSearchJob {
  job_id: string
  job_title: string
  employer_name: string
  job_city?: string
  job_country?: string
  job_description: string
  job_min_salary: number | null
  job_max_salary: number | null
  job_salary_currency?: string | null
  job_salary_period?: string | null
  job_apply_link: string
}

export async function fetchJSearchTerm(term: string, country: string, remoteOnly: boolean): Promise<RawJob[]> {
  try {
    const query = remoteOnly ? `${term} remote` : term
    const url = new URL('https://jsearch.p.rapidapi.com/search')
    url.searchParams.set('query', `${query} in ${getCountryName(country)}`)
    url.searchParams.set('num_pages', '1')
    url.searchParams.set('page', '1')
    url.searchParams.set('results_per_page', '10')

    const res = await withTimeout(
      fetch(url.toString(), {
        headers: {
          'X-RapidAPI-Key': process.env.JSEARCH_API_KEY!,
          'X-RapidAPI-Host': 'jsearch.p.rapidapi.com'
        }
      }),
      10000,
      `JSearch: ${term}`
    )
    const data = (await res.json()) as { data?: JSearchJob[] }
    return (data.data || []).map(job => ({
      id: `jsearch_${job.job_id}`,
      title: job.job_title,
      company: job.employer_name || 'Unknown',
      location: `${job.job_city || ''} ${job.job_country || ''}`.trim(),
      description: job.job_description || '',
      salary_min: job.job_min_salary || null,
      salary_max: job.job_max_salary || null,
      url: job.job_apply_link,
      source: 'jsearch',
      salary_currency: normaliseCurrency(job.job_salary_currency),
      salary_period: normalisePeriod(job.job_salary_period),
      description_is_snippet: false,
    }))
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : String(err)
    console.log(`[JSEARCH] Failed for "${term}": ${message}`)
    return []
  }
}

// Public company job boards: no API key, full descriptions straight from the employer.
export async function fetchCareerBoard(board: Board): Promise<RawJob[]> {
  const token = encodeURIComponent(board.token)
  const url = board.provider === 'greenhouse'
    ? `https://boards-api.greenhouse.io/v1/boards/${token}/jobs?content=true`
    : `https://api.lever.co/v0/postings/${token}?mode=json&limit=100`
  try {
    const res = await withTimeout(fetch(url), 10000, `${board.provider}: ${board.token}`)
    if (!res.ok) throw new Error(`HTTP ${res.status}`)
    const data: unknown = await res.json()
    return board.provider === 'greenhouse' ? mapGreenhouse(board.token, data) : mapLever(board.token, data)
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : String(err)
    console.log(`[CAREERS] Failed for ${board.provider}:${board.token}: ${message}`)
    return []
  }
}
