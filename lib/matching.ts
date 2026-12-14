// Pure keyword helpers for job matching. No imports, so they can be unit tested in isolation.
//
// Each skill has its own pattern. Plain substring matching gave false hits on ordinary prose
// ("good" -> Go, "JavaScript" -> Java, "through" -> HR, "interest" -> REST, "clean" -> Lean,
// "excellent" -> Excel), which then skewed stack overlap and the AI score.

interface SkillPattern {
  name: string
  pattern: RegExp
}

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

// Whole word, case-insensitive. Fine for distinctive words like "Kotlin" or "Phlebotomy".
function word(name: string): SkillPattern {
  return { name, pattern: new RegExp(`\\b${escapeRegExp(name)}\\b`, 'i') }
}

// Whole word, case-sensitive. For acronyms and names that are also everyday words ("HR", "Rust", "Swift").
function exact(name: string): SkillPattern {
  return { name, pattern: new RegExp(`\\b${escapeRegExp(name)}\\b`) }
}

function custom(name: string, pattern: RegExp): SkillPattern {
  return { name, pattern }
}

const SKILLS: SkillPattern[] = [
  // Software & tech
  custom('TypeScript', /\btypescript\b/i),
  custom('JavaScript', /\bjavascript\b|(?:^|[^.\w])JS\b/i),
  custom('React', /\breact(?:\.?js)?\b(?!\s+(?:to|quickly|fast|swiftly|accordingly)\b)/i),
  custom('Next.js', /\bnext\.?js\b/i),
  custom('Vue', /\bvue(?:\.?js)?\b/i),
  word('Angular'),
  custom('C#', /(?:^|[^\w#])C#(?![\w#])|\bcsharp\b/i),
  exact('MVC'),
  custom('.NET', /(?:^|[^\w.])\.NET\b|\bdotnet\b|\bASP\.NET\b/i),
  word('Flutter'),
  word('Kotlin'),
  custom('Swift', /\bSwift(?:UI)?\b/),
  exact('Dart'),
  word('Python'),
  custom('Java', /\bJava\b/i),
  custom('Go', /\b[Gg]olang\b|\bGo\b(?=\s*(?:[,/)]|and\b|or\b|developer|engineer|programming|language|microservices))/),
  exact('Rust'),
  custom('Node.js', /\bnode\.?js\b/i),
  custom('Express', /\bexpress\.?js\b|\bExpress\b(?=\s*[,/)])/),
  custom('PostgreSQL', /\bpostgres(?:ql)?\b/i),
  word('MySQL'),
  custom('MongoDB', /\bmongo(?:db)?\b/i),
  word('Supabase'),
  word('Firebase'),
  word('Blazor'),
  custom('HTML', /\bHTML5?\b/i),
  custom('CSS', /\bCSS3?\b/i),
  word('Tailwind'),
  word('Docker'),
  exact('AWS'),
  exact('Azure'),
  exact('IoT'),
  word('Power BI'),
  word('GraphQL'),
  custom('REST', /\bREST(?:ful)?\b/),
  // Finance & accounting
  exact('IFRS'),
  exact('GAAP'),
  exact('SAP'),
  word('Xero'),
  word('QuickBooks'),
  custom('Sage', /\bSage\b/),
  word('Pastel'),
  exact('CIMA'),
  exact('ACCA'),
  exact('CPA'),
  custom('Excel', /\b(?:MS |Microsoft )?Excel\b(?!\s+(?:at|in)\b)/),
  word('Budgeting'),
  word('Forecasting'),
  word('Auditing'),
  // Healthcare
  word('Nursing'),
  exact('CCNA'),
  exact('EMR'),
  exact('EHR'),
  exact('HIPAA'),
  word('Phlebotomy'),
  word('Radiology'),
  word('Physiotherapy'),
  word('Occupational Therapy'),
  word('Pharmacy'),
  // Marketing & sales
  word('Google Ads'),
  word('Meta Ads'),
  exact('SEO'),
  exact('SEM'),
  word('HubSpot'),
  word('Salesforce'),
  exact('CRM'),
  word('Copywriting'),
  word('Content Marketing'),
  word('Email Marketing'),
  // Engineering & construction
  word('AutoCAD'),
  word('SolidWorks'),
  word('Civil 3D'),
  word('Revit'),
  exact('MATLAB'),
  exact('PLC'),
  exact('SCADA'),
  word('Six Sigma'),
  custom('Lean', /\blean (?:manufacturing|six sigma|principles|methodology|practices)\b/i),
  word('Agile'),
  word('Scrum'),
  // Management & operations
  word('Project Management'),
  exact('PMP'),
  custom('Prince2', /\bprince\s?2\b/i),
  word('Supply Chain'),
  word('Logistics'),
  exact('HR'),
  word('Recruitment'),
  word('Payroll'),
  exact('HRIS'),
  word('Labour Law'),
  // Legal & compliance
  exact('POPIA'),
  exact('GDPR'),
  word('Compliance'),
  word('Conveyancing'),
  word('Litigation'),
]

export function extractStack(description: string): string[] {
  if (!description) return []
  return SKILLS.filter(skill => skill.pattern.test(description)).map(skill => skill.name)
}

// Skills typed by the user ("C#/.NET", "ReactJS", "Postgres") are mapped to the same canonical names
// as the job's stack, so the comparison is like for like.
function canonicalSkills(userSkills: string[]): Set<string> {
  const canonical = new Set(extractStack(userSkills.join(', ')).map(s => s.toLowerCase()))
  for (const skill of userSkills) canonical.add(skill.trim().toLowerCase())
  return canonical
}

export function calculateStackOverlap(jobStack: string[], userSkills: string[]): number {
  if (!jobStack.length || !userSkills.length) return 0
  const known = canonicalSkills(userSkills)
  const matches = jobStack.filter(s => known.has(s.toLowerCase()))
  return Math.round((matches.length / jobStack.length) * 100)
}

export function detectSeniority(title: string): string {
  const t = title.toLowerCase()
  if (/\b(?:junior|graduate|entry|intern|internship)\b/.test(t)) return 'junior'
  if (/\b(?:senior|sr|lead|principal|staff)\b/.test(t)) return 'senior'
  if (/\b(?:head|director|vp|cto|chief)\b/.test(t)) return 'executive'
  return 'mid'
}

export function detectWorkStyle(description: string): string {
  const d = description.toLowerCase()
  if (d.includes('fully remote') || d.includes('100% remote') || d.includes('work from anywhere')) return 'fully remote'
  if (d.includes('hybrid')) return 'hybrid'
  if (d.includes('on-site') || d.includes('onsite') || d.includes('in office') || d.includes('in-office') || d.includes('office-based')) return 'on-site'
  return 'unspecified'
}

export function getCountryName(code: string): string {
  const map: Record<string, string> = {
    za: 'South Africa', gb: 'United Kingdom', us: 'United States',
    au: 'Australia', ca: 'Canada', de: 'Germany',
    nl: 'Netherlands', sg: 'Singapore'
  }
  return map[code] || 'South Africa'
}
