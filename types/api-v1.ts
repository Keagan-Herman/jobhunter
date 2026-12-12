// Response shapes of the phone app's API (/api/v1). The app repo keeps a copy of this file, so change
// both together. Errors always come back as { error, code } with a 4xx or 5xx status.

export type Decision = 'pending' | 'saved' | 'skipped' | 'applied' | 'interviewing'
export type PipelineStatus = 'saved' | 'applied' | 'interviewing' | 'closed' | 'skipped'

export interface ApiError {
  error: string // a sentence that can be shown to the person
  code: string // stable, for the app to branch on
}

export interface JobSummary {
  id: string
  title: string
  company: string
  location: string | null
  url: string | null
  source: string | null
  score: number | null // null when the AI could not score it
  seniority: string | null
  work_style: string | null
  salary_min: number | null
  salary_max: number | null
  salary_currency: string | null
  salary_period: string | null
  matched_skills: string[]
  missing_skills: string[]
  dealbreakers: string[]
  status: string
  decision: Decision
  outcome: string | null
  saved_at: string | null
  applied_at: string | null
  follow_up_date: string | null
  interview_date: string | null
  created_at: string | null
}

export interface JobDetail extends JobSummary {
  score_reason: string | null
  description: string | null
  description_is_snippet: boolean
  notes: string | null
  contact_name: string | null
  contact_email: string | null
  offer_amount: number | null
  cover_letter: { id: string; content: string } | null
}

export interface Settings {
  push_enabled: boolean
  shortlist_min_score: number
  email_notifications: boolean
}

// GET /api/v1/me
export interface MeResponse {
  account: { id: string; email: string }
  profile: {
    full_name: string | null
    job_title: string | null
    skills_count: number
    search_terms_count: number
    complete: boolean
    missing: ('skills' | 'search_terms')[]
    last_scan_at: string | null
  }
  settings: Settings
  web_profile_url: string | null
}

// GET /api/v1/shortlist[?date=YYYY-MM-DD]
export interface ShortlistResponse {
  date: string
  is_today: boolean
  items: { rank: number; job: JobSummary }[]
}

// GET /api/v1/jobs?status=&cursor=
export interface PipelineResponse {
  jobs: JobSummary[]
  next_cursor: string | null
}

// GET /api/v1/jobs/{id}
export interface JobResponse {
  job: JobDetail
}

// POST /api/v1/jobs/{id}/decision
export type DecisionRequest =
  | { action: 'save' | 'applied' | 'interviewing'; client_id: string }
  | { action: 'skip'; client_id: string; reason?: string | null }
  | { action: 'undo'; client_id: string; undo_client_id: string }

export interface DecisionResponse {
  result: 'recorded' | 'duplicate' | 'undone' | 'already_undone' | 'not_found'
  job: JobSummary | null
}

// PATCH /api/v1/jobs/{id}/tracking returns JobResponse
export type TrackingRequest = Partial<{
  notes: string | null
  interview_date: string | null
  follow_up_date: string | null
  contact_name: string | null
  contact_email: string | null
  offer_amount: number | null
}>

// GET /api/v1/skills-gap?days=
export interface SkillsGapResponse {
  days: number
  jobs_considered: number
  skills: { skill: string; count: number; job_ids: string[] }[]
}

// POST /api/v1/devices
export interface DeviceRequest {
  token: string
  platform: 'android' | 'ios'
  app_version?: string | null
}

// PATCH /api/v1/settings
export type SettingsRequest = Partial<Settings>
export interface SettingsResponse {
  settings: Settings
}

// DELETE /api/v1/account
export interface DeleteAccountRequest {
  confirm: 'delete my account'
}
