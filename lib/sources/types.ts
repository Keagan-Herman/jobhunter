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
}
