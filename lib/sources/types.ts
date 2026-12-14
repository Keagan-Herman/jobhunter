// One listing from any source, before it is scored and saved.
export interface RawJob {
  // Unique within its source, prefixed with the source where needed (for example "gh_yoco_123")
  id: string
  title: string
  company: string
  location: string
  description: string
  salary_min: number | null
  salary_max: number | null
  url: string
  source: string
  // ISO currency code and pay period of salary_min/max, when the source says. Null or missing means unknown.
  salary_currency?: string | null
  salary_period?: 'year' | 'month' | 'hour' | null
  // True when the source only gives a short snippet of the description instead of the full listing.
  description_is_snippet?: boolean
}
