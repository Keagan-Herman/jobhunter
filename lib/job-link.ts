// Pure helpers for scoring a job from a link the user pastes. No network here: lib/link-job.ts fetches.
import type { RawJob } from './sources/types'
import { htmlToText, mapGreenhouse, mapLever } from './sources/career-pages-parse'

export type JobLink =
  | { kind: 'greenhouse'; board: string; id: string; url: string }
  | { kind: 'lever'; company: string; id: string; url: string }
  | { kind: 'web'; url: string }

// Returns null for anything that isn't a plain http(s) link.
export function parseJobLink(input: string): JobLink | null {
  let url: URL
  try {
    url = new URL(input.trim())
  } catch {
    return null
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') return null
  if (url.username || url.password) return null
  if (url.port && url.port !== '80' && url.port !== '443') return null
  url.hash = ''
  const href = url.toString()

  const host = url.hostname.toLowerCase()
  const parts = url.pathname.split('/').filter(Boolean)
  if (/^(job-)?boards\.greenhouse\.io$/.test(host) && parts.length >= 3 && parts[1] === 'jobs' && /^\d+$/.test(parts[2])) {
    return { kind: 'greenhouse', board: parts[0].toLowerCase(), id: parts[2], url: href }
  }
  const ghJid = url.searchParams.get('gh_jid')
  if (/^(job-)?boards\.greenhouse\.io$/.test(host) && parts.length >= 1 && ghJid && /^\d+$/.test(ghJid)) {
    return { kind: 'greenhouse', board: parts[0].toLowerCase(), id: ghJid, url: href }
  }
  if (/^jobs\.(eu\.)?lever\.co$/.test(host) && parts.length >= 2 && /^[0-9a-f-]{36}$/i.test(parts[1])) {
    return { kind: 'lever', company: parts[0].toLowerCase(), id: parts[1].toLowerCase(), url: href }
  }
  return { kind: 'web', url: href }
}

export function greenhouseApiUrl(link: Extract<JobLink, { kind: 'greenhouse' }>): string {
  return `https://boards-api.greenhouse.io/v1/boards/${encodeURIComponent(link.board)}/jobs/${link.id}`
}

export function leverApiUrl(link: Extract<JobLink, { kind: 'lever' }>): string {
  return `https://api.lever.co/v0/postings/${encodeURIComponent(link.company)}/${link.id}`
}

export function fromGreenhouse(link: Extract<JobLink, { kind: 'greenhouse' }>, data: unknown): RawJob | null {
  return mapGreenhouse(link.board, { jobs: [data] })[0] ?? null
}

export function fromLever(link: Extract<JobLink, { kind: 'lever' }>, data: unknown): RawJob | null {
  return mapLever(link.company, [data])[0] ?? null
}

type Json = Record<string, unknown>

function asObject(value: unknown): Json | null {
  return value && typeof value === 'object' && !Array.isArray(value) ? (value as Json) : null
}

function text(value: unknown): string {
  return typeof value === 'string' ? value.trim() : ''
}

function findJobPosting(value: unknown, depth = 0): Json | null {
  if (depth > 4 || !value) return null
  if (Array.isArray(value)) {
    for (const item of value) {
      const found = findJobPosting(item, depth + 1)
      if (found) return found
    }
    return null
  }
  const obj = asObject(value)
  if (!obj) return null
  const type = obj['@type']
  if (type === 'JobPosting' || (Array.isArray(type) && type.includes('JobPosting'))) return obj
  return findJobPosting(obj['@graph'], depth + 1)
}

function locationOf(posting: Json): string {
  const places = Array.isArray(posting.jobLocation) ? posting.jobLocation : [posting.jobLocation]
  const names = places.map(place => {
    const address = asObject(asObject(place)?.address)
    if (!address) return ''
    return [text(address.addressLocality), text(address.addressRegion), text(asObject(address.addressCountry)?.name) || text(address.addressCountry)]
      .filter(Boolean).join(', ')
  }).filter(Boolean)
  if (names.length) return names.join(' / ')
  return text(posting.jobLocationType) === 'TELECOMMUTE' ? 'Remote' : ''
}

const UNIT_PERIODS: Record<string, 'year' | 'month' | 'hour'> = { YEAR: 'year', MONTH: 'month', HOUR: 'hour' }

function salaryOf(posting: Json): Pick<RawJob, 'salary_min' | 'salary_max' | 'salary_currency' | 'salary_period'> {
  const base = asObject(posting.baseSalary)
  const value = asObject(base?.value)
  const min = Number(value?.minValue ?? value?.value) || null
  const max = Number(value?.maxValue) || null
  const currency = text(base?.currency).toUpperCase()
  return {
    salary_min: min,
    salary_max: max,
    salary_currency: /^[A-Z]{3}$/.test(currency) ? currency : null,
    salary_period: UNIT_PERIODS[text(value?.unitText).toUpperCase()] ?? null,
  }
}

function stripPage(html: string): string {
  return html
    .replace(/<(script|style|noscript|svg|nav|footer|header)\b[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<!--[\s\S]*?-->/g, ' ')
}

function metaContent(html: string, property: string): string {
  const pattern = new RegExp(`<meta[^>]+(?:property|name)=["']${property}["'][^>]*content=["']([^"']*)["']`, 'i')
  return htmlToText(html.match(pattern)?.[1] || '')
}

// Most job sites put a schema.org JobPosting in the page for Google Jobs. Use it when it's there,
// otherwise fall back to the page title and its visible text.
export function jobFromHtml(html: string, url: string): RawJob | null {
  const id = `link_${hash(url)}`
  for (const match of html.matchAll(/<script[^>]+type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)) {
    let parsed: unknown
    try {
      parsed = JSON.parse(match[1].trim())
    } catch {
      continue
    }
    const posting = findJobPosting(parsed)
    if (!posting) continue
    const title = htmlToText(text(posting.title))
    const description = htmlToText(text(posting.description))
    if (!title || !description) continue
    return {
      id,
      title,
      company: htmlToText(text(asObject(posting.hiringOrganization)?.name)) || hostName(url),
      location: locationOf(posting),
      description,
      url,
      source: 'link',
      description_is_snippet: false,
      ...salaryOf(posting),
    }
  }

  const title = metaContent(html, 'og:title') || htmlToText(html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1] || '')
  const body = html.match(/<body[^>]*>([\s\S]*)<\/body>/i)?.[1] ?? html
  const description = htmlToText(stripPage(body))
  if (!title || description.length < 200) return null
  return {
    id,
    title: title.slice(0, 200),
    company: metaContent(html, 'og:site_name') || hostName(url),
    location: '',
    description,
    salary_min: null,
    salary_max: null,
    url,
    source: 'link',
    description_is_snippet: false,
  }
}

// A job the user pasted as text, for sites that block fetching (LinkedIn, Indeed and others).
export function jobFromText(input: { title?: string; company?: string; description: string; url?: string }): RawJob | null {
  const description = input.description.trim()
  if (description.length < 100) return null
  const firstLine = description.split('\n').find(line => line.trim())?.trim() || 'Pasted job'
  return {
    id: `paste_${hash(description)}`,
    title: (input.title?.trim() || firstLine).slice(0, 200),
    company: input.company?.trim().slice(0, 120) || 'Unknown company',
    location: '',
    description,
    salary_min: null,
    salary_max: null,
    url: input.url && /^https?:\/\//i.test(input.url) ? input.url : '',
    source: 'paste',
    description_is_snippet: false,
  }
}

function hostName(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, '')
  } catch {
    return 'Unknown company'
  }
}

// Small stable hash so pasting the same text twice finds the job already saved.
export function hash(value: string): string {
  let h = 5381
  for (let i = 0; i < value.length; i++) h = ((h << 5) + h + value.charCodeAt(i)) >>> 0
  return h.toString(36)
}
