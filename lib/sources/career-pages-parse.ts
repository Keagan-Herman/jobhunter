// Pure helpers for company career pages (Greenhouse and Lever public job boards). No imports, so they
// can be unit tested in isolation (type-only import). Both boards are public JSON APIs that need no key.
import type { RawJob } from './types'

export type BoardProvider = 'greenhouse' | 'lever'

export interface Board {
  provider: BoardProvider
  token: string
}

// Accepts "greenhouse:yoco", "lever:acme", or a board URL such as https://boards.greenhouse.io/yoco
// or https://jobs.lever.co/acme. Anything else is ignored.
export function parseBoard(input: string): Board | null {
  const text = input.trim()
  if (!text) return null
  const prefixed = text.match(/^(greenhouse|lever)\s*:\s*([a-z0-9][a-z0-9-_.]*)$/i)
  if (prefixed) return { provider: prefixed[1].toLowerCase() as BoardProvider, token: prefixed[2].toLowerCase() }
  const greenhouse = text.match(/^(?:https?:\/\/)?(?:job-)?boards(?:-api)?\.greenhouse\.io\/(?:v1\/boards\/)?([a-z0-9][a-z0-9-_.]*)/i)
  if (greenhouse) return { provider: 'greenhouse', token: greenhouse[1].toLowerCase() }
  const lever = text.match(/^(?:https?:\/\/)?jobs\.(?:eu\.)?lever\.co\/([a-z0-9][a-z0-9-_.]*)/i)
  if (lever) return { provider: 'lever', token: lever[1].toLowerCase() }
  return null
}

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', '#39': "'" }

function decodeEntities(text: string): string {
  return text
    .replace(/&#(\d+);/g, (_, code) => String.fromCharCode(Number(code)))
    .replace(/&#x([0-9a-f]+);/gi, (_, code) => String.fromCharCode(parseInt(code, 16)))
    .replace(/&([a-z0-9#]+);/gi, (match, name) => ENTITIES[name.toLowerCase()] ?? match)
}

// Greenhouse returns HTML that is itself entity-encoded, so decode once, strip tags, then decode again.
export function htmlToText(html: string): string {
  if (!html) return ''
  return decodeEntities(
    decodeEntities(html)
      .replace(/<\s*(br|\/p|\/li|\/h\d|\/div)\s*\/?>/gi, '\n')
      .replace(/<li[^>]*>/gi, '- ')
      .replace(/<[^>]+>/g, ' ')
  )
    .replace(/[ \t]+/g, ' ')
    .replace(/ *\n */g, '\n')
    .replace(/\n{2,}/g, '\n')
    .trim()
}

function companyName(token: string): string {
  return token.split(/[-_.]/).filter(Boolean).map(w => w[0].toUpperCase() + w.slice(1)).join(' ')
}

interface GreenhouseJob {
  id: number | string
  title?: string
  location?: { name?: string }
  absolute_url?: string
  content?: string
  company_name?: string
}

export function mapGreenhouse(token: string, data: unknown): RawJob[] {
  const list = (data as { jobs?: GreenhouseJob[] })?.jobs
  if (!Array.isArray(list)) return []
  return list
    .filter(job => job && job.id !== undefined && job.title && job.absolute_url)
    .map(job => ({
      id: `gh_${token}_${job.id}`,
      title: job.title!.trim(),
      company: job.company_name?.trim() || companyName(token),
      location: job.location?.name?.trim() || '',
      description: htmlToText(job.content || ''),
      salary_min: null,
      salary_max: null,
      url: job.absolute_url!,
      source: 'greenhouse'
    }))
}

interface LeverJob {
  id?: string
  text?: string
  categories?: { location?: string }
  workplaceType?: string
  descriptionPlain?: string
  additionalPlain?: string
  lists?: { text?: string; content?: string }[]
  hostedUrl?: string
  salaryRange?: { min?: number; max?: number; interval?: string }
}

export function mapLever(token: string, data: unknown): RawJob[] {
  if (!Array.isArray(data)) return []
  return (data as LeverJob[])
    .filter(job => job && job.id && job.text && job.hostedUrl)
    .map(job => {
      const lists = (job.lists || []).map(l => `${l.text || ''}\n${htmlToText(l.content || '')}`).join('\n')
      const workplace = job.workplaceType && job.workplaceType !== 'unspecified' ? `Workplace: ${job.workplaceType}\n` : ''
      const yearly = job.salaryRange?.interval?.includes('year')
      return {
        id: `lever_${token}_${job.id}`,
        title: job.text!.trim(),
        company: companyName(token),
        location: job.categories?.location?.trim() || '',
        description: `${workplace}${job.descriptionPlain || ''}\n${lists}\n${job.additionalPlain || ''}`.trim(),
        salary_min: yearly && job.salaryRange?.min ? job.salaryRange.min : null,
        salary_max: yearly && job.salaryRange?.max ? job.salaryRange.max : null,
        url: job.hostedUrl!,
        source: 'lever'
      }
    })
}

const STOP_WORDS = new Set(['and', 'the', 'for', 'with', 'remote', 'senior', 'junior', 'lead', 'mid', 'level'])

const COUNTRY_PLACES: Record<string, string[]> = {
  za: ['south africa', 'cape town', 'johannesburg', 'pretoria', 'durban', 'gqeberha', 'port elizabeth', 'stellenbosch', 'centurion', 'sandton', 'midrand', 'bloemfontein', 'east london'],
  gb: ['united kingdom', 'uk', 'london', 'manchester', 'edinburgh', 'england', 'scotland'],
  us: ['united states', 'usa', 'new york', 'san francisco', 'remote - us'],
  au: ['australia', 'sydney', 'melbourne'],
  ca: ['canada', 'toronto', 'vancouver'],
  de: ['germany', 'berlin', 'munich'],
  nl: ['netherlands', 'amsterdam'],
  sg: ['singapore']
}

// Career boards list every opening a company has, worldwide. Keep the ones whose title shares a word with
// the user's search terms, and that are in their country or remote (or give no location).
export function filterRelevant(list: RawJob[], searchTerms: string[], country: string, limit = 15): RawJob[] {
  const words = new Set(
    searchTerms.flatMap(term => term.toLowerCase().split(/[^a-z0-9+#.]+/)).filter(w => w.length >= 3 && !STOP_WORDS.has(w))
  )
  const places = COUNTRY_PLACES[country] || []
  return list
    .filter(job => {
      const title = job.title.toLowerCase()
      return !words.size || [...words].some(w => new RegExp(`(^|[^a-z0-9])${w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`).test(title))
    })
    .filter(job => {
      const location = job.location.toLowerCase()
      return !location || location.includes('remote') || location.includes('anywhere') || places.some(p => location.includes(p))
    })
    .slice(0, limit)
}
