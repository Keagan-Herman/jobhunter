'use client'

import { useState, useEffect } from 'react'
import { useRouter } from 'next/navigation'
import { ScoreCheck } from '@/components/profile/ScoreCheck'

const TONE_OPTIONS = [
  { value: 'professional', label: 'Professional' },
  { value: 'conversational', label: 'Conversational' },
  { value: 'creative', label: 'Creative' },
]

const LENGTH_OPTIONS = [
  { value: 'short', label: 'Short' },
  { value: 'detailed', label: 'Detailed' },
]

const CAREER_OPTIONS = [
  { value: 'first_job', label: 'First Job' },
  { value: 'career_change', label: 'Career Change' },
  { value: 'experienced', label: 'Experienced Professional' },
]

const inputClasses = "w-full bg-surface-2 border border-line rounded-sm px-4 py-3 text-ink text-[14px] outline-none focus:border-[#c5a059] transition-colors font-sans placeholder:text-ink-muted"
const labelClasses = "block text-[11px] text-ink-muted tracking-[2px] uppercase font-mono mb-2"
const hintClasses = "text-[11px] text-ink-muted mb-2 font-sans"
const cardClasses = "bg-surface-1 border border-line rounded-sm p-6 md:p-8 space-y-6 tactile-pop"
const optionClasses = (isActive: boolean) =>
  "px-4 py-3 rounded-sm text-[11px] font-mono font-bold tracking-[1px] uppercase text-left transition-colors border min-h-[44px] " +
  (isActive ? 'bg-[#c5a059]/10 border-[#c5a059] text-ink' : 'bg-surface-2 border-line text-ink-muted hover:border-line-strong hover:text-ink-secondary')

export default function ProfilePage() {
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [saved, setSaved] = useState(false)
  const [saveError, setSaveError] = useState('')
  const [fullName, setFullName] = useState('')
  const [jobTitle, setJobTitle] = useState('')
  const [company, setCompany] = useState('')
  const [education, setEducation] = useState('')
  const [skills, setSkills] = useState('')
  const [experience, setExperience] = useState('')
  const [projects, setProjects] = useState('')
  const [searchTerms, setSearchTerms] = useState('')
  const [importing, setImporting] = useState(false)
  const [importError, setImportError] = useState('')
  const [emailNotifications, setEmailNotifications] = useState(true)
  const [email, setEmail] = useState('')
  const [careerBoards, setCareerBoards] = useState('')
  const [coverLetterTone, setCoverLetterTone] = useState('professional')
  const [coverLetterLength, setCoverLetterLength] = useState('short')
  const [careerContext, setCareerContext] = useState('experienced')

  const router = useRouter()

  useEffect(() => {
    const load = async () => {
      try {
        const res = await fetch('/api/profile')
        const data = await res.json()

        if (data.profile) {
          const profile = data.profile
          setFullName(profile.full_name || '')
          setJobTitle(profile.job_title || '')
          setCompany(profile.company || '')
          setEducation(profile.education || '')
          setSkills((profile.skills || []).join(', '))
          setExperience(profile.experience || '')
          setProjects(profile.projects || '')
          setSearchTerms((profile.search_terms || []).join(', '))
          setEmailNotifications(profile.email_notifications ?? true)
          setEmail(profile.email || '')
          setCareerBoards((profile.career_boards || []).join('\n'))
          setCoverLetterTone(profile.cover_letter_tone || 'professional')
          setCoverLetterLength(profile.cover_letter_length || 'short')
          setCareerContext(profile.career_context || 'experienced')
        }
      } catch {
        console.error('Failed to load profile')
      } finally {
        setLoading(false)
      }
    }
    load()
  }, [])

  const handleImportCV = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return

    setImporting(true)
    setImportError('')

    const formData = new FormData()
    formData.append('cv', file)

    try {
      const res = await fetch('/api/parse-cv', {
        method: 'POST',
        body: formData,
        signal: AbortSignal.timeout(70_000)
      })
      let data: {
        success?: boolean
        error?: string
        profile?: { full_name?: string; job_title?: string; company?: string; education?: string; skills?: string[]; experience?: string; projects?: string; search_terms?: string[] }
      }
      try {
        data = await res.json()
      } catch {
        throw new Error('Upload failed, please try again.')
      }

      if (data.success && data.profile) {
        const p = data.profile
        if (p.full_name) setFullName(p.full_name)
        if (p.job_title) setJobTitle(p.job_title)
        if (p.company) setCompany(p.company)
        if (p.education) setEducation(p.education)
        if (p.skills?.length) setSkills(p.skills.join(', '))
        if (p.experience) setExperience(p.experience)
        if (p.projects) setProjects(p.projects)
        if (p.search_terms?.length) setSearchTerms(p.search_terms.join(', '))
      } else {
        setImportError(data.error || 'Failed to parse CV')
      }
    } catch {
      setImportError('Failed to import CV. Please try again.')
    }

    setImporting(false)
    if (e.target) e.target.value = ''
  }

  const handleSave = async () => {
    setSaving(true)
    setSaved(false)
    setSaveError('')

    try {
        const res = await fetch('/api/profile', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                full_name: fullName,
                job_title: jobTitle,
                company,
                education,
                skills: skills.split(',').map(s => s.trim()).filter(Boolean),
                experience,
                projects,
                search_terms: searchTerms.split(',').map(s => s.trim()).filter(Boolean),
                email_notifications: emailNotifications,
                email: email.trim(),
                career_boards: careerBoards.split(/[\n,]/).map(s => s.trim()).filter(Boolean),
                cover_letter_tone: coverLetterTone,
                cover_letter_length: coverLetterLength,
                career_context: careerContext,
            })
        })

        if (!res.ok) {
            const body = await res.json().catch(() => ({}))
            throw new Error((body as { error?: string }).error || 'Failed to save profile')
        }

        setSaved(true)
        setTimeout(() => setSaved(false), 3000)
    } catch (err) {
        console.error('Save failed', err)
        const message = err instanceof Error && err.message !== 'Failed to save profile' ? err.message : ''
        setSaveError(message || 'Could not save your profile. Please try again.')
    } finally {
        setSaving(false)
    }
  }

  if (loading) return (
    <div className="min-h-screen bg-surface-2 flex items-center justify-center">
      <div role="status" className="flex flex-col items-center gap-4">
        <div className="w-8 h-8 border-2 border-line border-t-[#c5a059] animate-spin" aria-hidden="true" />
        <span className="font-mono text-[11px] text-ink-muted tracking-[3px] uppercase">Loading profile</span>
      </div>
    </div>
  )

  return (
    <div className="min-h-screen bg-surface-2 text-ink font-sans selection:bg-[#c5a05920] selection:text-ink">
      <div className="fixed inset-0 z-0 pointer-events-none grid-overlay opacity-30" />
      <div className="fixed inset-0 z-0 pointer-events-none" style={{ background: 'radial-gradient(ellipse 60% 50% at 100% 0%, rgba(197,160,89,0.06) 0%, transparent 70%), radial-gradient(ellipse 60% 50% at 0% 100%, rgba(43,103,119,0.06) 0%, transparent 70%)' }} />

      <main className="relative z-10 max-w-5xl mx-auto px-6 md:px-8 pt-12 space-y-10">
        <header className="flex flex-col md:flex-row md:items-center justify-between gap-6 animate-in fade-in slide-in-from-bottom-4 duration-700">
          <div className="space-y-2">
            <h1 className="font-syne text-4xl font-bold tracking-tight text-ink">
              Your <span className="text-accent-ink italic">Profile</span>
            </h1>
            <p className="font-mono text-[11px] text-ink-muted tracking-[2px] uppercase">
              Used to score jobs and write cover letters
            </p>
          </div>
          <button
            onClick={() => router.push('/dashboard')}
            className="w-fit px-6 py-3 rounded-sm bg-surface-3 border border-line-strong text-ink-secondary font-mono text-[11px] font-bold tracking-[1px] hover:bg-line transition-colors active:scale-95"
          >
            Back to dashboard
          </button>
        </header>

        <section className="bg-surface-1 border border-dashed border-line-strong rounded-sm p-8 text-center">
          <h2 className="font-syne text-lg font-bold text-ink mb-2 tracking-tight uppercase">Import your CV</h2>
          <p className="text-[13px] text-ink-muted mb-6 max-w-sm mx-auto">
            Fill in your whole profile from a PDF or Word CV. You can edit everything afterwards.
          </p>
          <label className={"inline-flex items-center gap-3 bg-ink text-ink-inverse px-8 py-4 rounded-sm font-mono text-[11px] font-bold tracking-[2px] uppercase transition-colors " + (importing ? 'opacity-60 cursor-not-allowed' : 'cursor-pointer hover:bg-[#c5a059]')}>
            {importing ? (
              <><span className="w-3 h-3 border-2 border-ink-inverse/40 border-t-ink-inverse animate-spin" aria-hidden="true" /> Reading your CV</>
            ) : 'Upload CV'}
            <input type="file" accept=".pdf,.docx,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document" onChange={handleImportCV} disabled={importing} className="sr-only" />
          </label>
          <div role="status" aria-live="polite">
            {importing && <p className="mt-4 text-[12px] text-ink-muted">This usually takes a few seconds.</p>}
            {importError && (
              <div role="alert" className="mt-5 text-danger text-[13px] font-mono bg-danger/10 py-3 px-4 border border-danger/30 inline-block text-left leading-[1.5]">
                {importError}
              </div>
            )}
          </div>
        </section>

        <div className="grid grid-cols-1 md:grid-cols-12 gap-8">
          <div className="md:col-span-7">
            <div className={cardClasses}>
              <h2 className="font-syne text-xl font-bold text-ink tracking-tight">Core Profile</h2>
              <div className="space-y-5">
                <div>
                  <label htmlFor="full-name" className={labelClasses}>Full Name</label>
                  <input id="full-name" className={inputClasses} value={fullName} onChange={e => setFullName(e.target.value)} placeholder="Jane Doe" />
                </div>
                <div>
                  <label htmlFor="job-title" className={labelClasses}>Current Job Title</label>
                  <input id="job-title" className={inputClasses} value={jobTitle} onChange={e => setJobTitle(e.target.value)} placeholder="Software Engineer" />
                </div>
                <div>
                  <label htmlFor="company" className={labelClasses}>Company</label>
                  <input id="company" className={inputClasses} value={company} onChange={e => setCompany(e.target.value)} placeholder="Acme Inc" />
                </div>
                <div>
                  <label htmlFor="education" className={labelClasses}>Education</label>
                  <input id="education" className={inputClasses} value={education} onChange={e => setEducation(e.target.value)} placeholder="BSc Computer Science" />
                </div>
                <div>
                  <label htmlFor="skills" className={labelClasses}>Skills</label>
                  <div className={hintClasses}>Comma separated. Used to score jobs.</div>
                  <input id="skills" className={inputClasses} value={skills} onChange={e => setSkills(e.target.value)} placeholder="TypeScript, React, Node.js" />
                </div>
                <div>
                  <label htmlFor="experience" className={labelClasses}>Experience Summary</label>
                  <textarea
                    id="experience"
                    className={inputClasses + " resize-none leading-relaxed h-32"}
                    value={experience}
                    onChange={e => setExperience(e.target.value)}
                    placeholder="Briefly describe your career so far"
                  />
                </div>
                <div>
                  <label htmlFor="projects" className={labelClasses}>Notable Projects</label>
                  <textarea
                    id="projects"
                    className={inputClasses + " resize-none leading-relaxed h-24"}
                    value={projects}
                    onChange={e => setProjects(e.target.value)}
                    placeholder="Projects that show your best work"
                  />
                </div>
              </div>
            </div>
          </div>

          <div className="md:col-span-5 space-y-8">
            <div className={cardClasses}>
              <h2 className="font-syne text-xl font-bold text-ink tracking-tight">Job Search</h2>
              <div className="space-y-6">
                <div>
                  <label htmlFor="search-terms" className={labelClasses}>Search Keywords</label>
                  <div className={hintClasses}>Comma separated. Each one is searched on every scan.</div>
                  <input
                    id="search-terms"
                    className={inputClasses}
                    value={searchTerms}
                    onChange={e => setSearchTerms(e.target.value)}
                    placeholder="frontend engineer, react developer"
                  />
                </div>

                <div>
                  <label htmlFor="career-boards" className={labelClasses}>Company Career Pages</label>
                  <div className={hintClasses}>One per line. Paste a boards.greenhouse.io or jobs.lever.co link, or write greenhouse:company.</div>
                  <textarea
                    id="career-boards"
                    className={inputClasses + ' min-h-[96px]'}
                    value={careerBoards}
                    onChange={e => setCareerBoards(e.target.value)}
                    placeholder={'https://boards.greenhouse.io/company\nhttps://jobs.lever.co/company'}
                  />
                </div>

                <div>
                  <label htmlFor="digest-email" className={labelClasses}>Email For Daily Shortlist</label>
                  <div className={hintClasses}>Your top new matches each morning.</div>
                  <input
                    id="digest-email"
                    type="email"
                    className={inputClasses}
                    value={email}
                    onChange={e => setEmail(e.target.value)}
                    placeholder="you@example.com"
                  />
                </div>

                <div className="flex items-center justify-between gap-4">
                  <div>
                    <div id="email-updates-label" className="text-[14px] font-semibold text-ink">Email Updates</div>
                    <div className="text-[12px] text-ink-muted">Daily matching jobs</div>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={emailNotifications}
                    aria-labelledby="email-updates-label"
                    onClick={() => setEmailNotifications(!emailNotifications)}
                    className={"w-12 h-7 rounded-sm relative shrink-0 border transition-colors duration-200 " + (emailNotifications ? 'bg-[#c5a059] border-[#c5a059]' : 'bg-surface-3 border-line-strong')}
                  >
                    <span className={"absolute top-0.5 w-5 h-5 rounded-sm bg-surface-1 shadow-sm transition-all duration-200 " + (emailNotifications ? 'left-[23px]' : 'left-0.5')} />
                  </button>
                </div>
              </div>
            </div>

            <div className={cardClasses}>
              <h2 className="font-syne text-xl font-bold text-ink tracking-tight">Cover Letter Style</h2>

              <div role="group" aria-labelledby="tone-label">
                <div id="tone-label" className={labelClasses}>Tone</div>
                <div className="grid grid-cols-1 gap-2">
                  {TONE_OPTIONS.map(opt => (
                    <button key={opt.value} type="button" aria-pressed={coverLetterTone === opt.value} onClick={() => setCoverLetterTone(opt.value)} className={optionClasses(coverLetterTone === opt.value)}>
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              <div role="group" aria-labelledby="length-label">
                <div id="length-label" className={labelClasses}>Length</div>
                <div className="grid grid-cols-2 gap-2">
                  {LENGTH_OPTIONS.map(opt => (
                    <button key={opt.value} type="button" aria-pressed={coverLetterLength === opt.value} onClick={() => setCoverLetterLength(opt.value)} className={optionClasses(coverLetterLength === opt.value)}>
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              <div role="group" aria-labelledby="career-label">
                <div id="career-label" className={labelClasses}>Career Stage</div>
                <div className="grid grid-cols-1 gap-2">
                  {CAREER_OPTIONS.map(opt => (
                    <button key={opt.value} type="button" aria-pressed={careerContext === opt.value} onClick={() => setCareerContext(opt.value)} className={optionClasses(careerContext === opt.value)}>
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </div>

        <ScoreCheck />
      </main>

      <footer className="sticky bottom-0 z-40 mt-10 bg-surface-1 border-t border-line">
        <div className="max-w-5xl mx-auto px-6 md:px-8 py-4 flex flex-col md:flex-row items-center justify-between gap-4">
          <div role="status" aria-live="polite" className={"text-[12px] font-sans text-center md:text-left " + (saveError ? 'text-danger' : 'text-ink-muted')}>
            {saveError || 'Your changes apply to the next scan and cover letter.'}
          </div>
          <button
            onClick={handleSave}
            disabled={saving}
            className={"w-full md:w-fit min-w-[220px] px-8 py-3.5 rounded-sm font-mono text-[11px] font-bold tracking-[2px] uppercase transition-colors disabled:opacity-60 " + (saved ? 'bg-surface-3 border border-line-strong text-ink' : 'bg-ink text-ink-inverse hover:bg-[#c5a059] active:scale-95')}>
            {saving ? 'Saving...' : saved ? 'Profile saved' : 'Save changes'}
          </button>
        </div>
      </footer>
    </div>
  )
}
