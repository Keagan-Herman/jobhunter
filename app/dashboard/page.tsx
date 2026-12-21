'use client'

import { useState, useEffect, useCallback, useRef } from 'react'
import { useRouter } from 'next/navigation'
import { StatsGrid } from '@/components/dashboard/StatsGrid'
import { JobCard } from '@/components/dashboard/JobCard'
import { SkeletonRow } from '@/components/dashboard/Skeleton'
import { ProcessStatus } from '@/components/dashboard/ProcessStatus'
import { List } from 'react-window'
import { DetailPanel } from '@/components/dashboard/DetailPanel'
import { SkipModal } from '@/components/dashboard/SkipModal'
import { FollowUps } from '@/components/dashboard/FollowUps'
import { ScoreLinkModal } from '@/components/dashboard/ScoreLinkModal'
import { followUpDate, type Outcome } from '@/lib/follow-up'
import { Notification, NotificationType } from '@/components/dashboard/Notification'
import { AccountButton } from '@/components/account/AccountButton'
import { trackEvent } from '@/lib/analytics'

import { Job, Profile } from '@/types'
import { AllJobsResponse, ScanResponse, RescoreResponse, ProfileResponse } from '@/types/api'
import { scanMessage, rescoreMessage } from '@/lib/scan-message'

function toRequestErrorMessage(err: unknown, action: string): string {
    if (err instanceof DOMException && (err.name === 'TimeoutError' || err.name === 'AbortError')) {
        return `${action} took too long. Please try again in a moment.`
    }
    return err instanceof Error ? err.message : `${action} failed`
}

type Tab = 'pending' | 'applied' | 'interviewing' | 'closed' | 'skipped'
const TABS: Tab[] = ['pending', 'applied', 'interviewing', 'closed', 'skipped']

// "Closed" holds applications with a final outcome (offer, rejected, no reply, withdrew);
// applied and interviewing only show the ones still open.
function inTab(job: Job, tab: Tab): boolean {
    if (tab === 'closed') return Boolean(job.outcome)
    if (tab === 'applied' || tab === 'interviewing') return job.status === tab && !job.outcome
    return job.status === tab
}

const SHORTCUTS: [string, string][] = [
    ['J / K', 'Move down / up'],
    ['Enter', 'Open the job'],
    ['Esc', 'Close'],
    ['A', 'Mark applied'],
    ['I', 'Mark interviewing'],
    ['S', 'Skip'],
    ['O', 'Open the listing'],
    ['/', 'Search'],
    ['?', 'Show these shortcuts'],
]

export default function DashboardPage() {
    const [jobs, setJobs] = useState<Job[]>([])
    const [selected, setSelected] = useState<Job | null>(null)
    const [searchQuery, setSearchQuery] = useState('')
    const [loading, setLoading] = useState(true)
    const [scanning, setScanning] = useState(false)
    const [generating, setGenerating] = useState(false)
    const [rescoring, setRescoring] = useState(false)
    const [activeProcess, setActiveProcess] = useState<'scanning' | 'rescoring' | 'generating' | null>(null)
    const [activeTab, setActiveTab] = useState<Tab>('pending')
    const [profile, setProfile] = useState<Profile | null>(null)
    const [firstTime, setFirstTime] = useState(false)

    const [notification, setNotification] = useState<{ message: string; type: NotificationType } | null>(null)

    const handleCloseNotification = useCallback(() => {
        setNotification(null)
    }, [])

    const [showSkipModal, setShowSkipModal] = useState(false)
    const [skipJobId, setSkipJobId] = useState<string | null>(null)
    const [showScoreLink, setShowScoreLink] = useState(false)
    const [showShortcuts, setShowShortcuts] = useState(false)
    const modalOpenRef = useRef(false)
    const shortcutActionRef = useRef<(key: string, job: Job) => void>(() => {})

    const [viewport, setViewport] = useState({ width: 1280, height: 720 })
    const detailRef = useRef<HTMLDivElement>(null)

    const [focusedJobIndex, setFocusedJobIndex] = useState(-1)
    const focusedJobIndexRef = useRef(-1)
    const filteredJobsRef = useRef<Job[]>([])
    const selectedRef = useRef<Job | null>(null)
    const searchInputRef = useRef<HTMLInputElement>(null)

    const router = useRouter()

    const fetchJobs = useCallback(async () => {
        try {
            const res = await fetch('/api/jobs/all')
            const data = await res.json() as AllJobsResponse
            if (data.jobs) setJobs(data.jobs)
        } catch {
            setNotification({ message: 'Failed to load jobs. Please refresh.', type: 'error' })
        } finally {
            setLoading(false)
        }
    }, [])

    const fetchProfile = useCallback(async () => {
        try {
            const res = await fetch('/api/profile')
            const data = await res.json() as ProfileResponse
            if (data.profile) setProfile(data.profile)
        } catch {
            console.error('Failed to load profile')
        }
    }, [])

    useEffect(() => {
        if (typeof window !== 'undefined') {
            if (window.location.search.includes('firstTime=true')) {
                setFirstTime(true)
            }
            const handleResize = () => setViewport({ width: window.innerWidth, height: window.innerHeight })
            handleResize()
            window.addEventListener('resize', handleResize)
            return () => window.removeEventListener('resize', handleResize)
        }
    }, [])

    useEffect(() => {
        fetchProfile()
        fetchJobs()
    }, [fetchProfile, fetchJobs])

    const selectedId = selected?.id
    useEffect(() => {
        // Bring the sticky detail panel fully into view so its action buttons are not below the fold
        if (selectedId && window.innerWidth >= 1024) {
            detailRef.current?.scrollIntoView({ block: 'start', behavior: 'smooth' })
        }
    }, [selectedId])

    useEffect(() => {
        setFocusedJobIndex(-1)
        focusedJobIndexRef.current = -1
    }, [activeTab, searchQuery])

    useEffect(() => {
        const onKeyDown = (e: KeyboardEvent) => {
            const tag = (e.target as HTMLElement).tagName
            if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return
            if (e.metaKey || e.ctrlKey || e.altKey) return
            if (modalOpenRef.current) return

            const list = filteredJobsRef.current
            const idx = focusedJobIndexRef.current

            if (e.key === 'j' || e.key === 'ArrowDown') {
                e.preventDefault()
                const next = Math.min(idx + 1, list.length - 1)
                focusedJobIndexRef.current = next
                setFocusedJobIndex(next)
            } else if (e.key === 'k' || e.key === 'ArrowUp') {
                e.preventDefault()
                const prev = Math.max(idx - 1, 0)
                focusedJobIndexRef.current = prev
                setFocusedJobIndex(prev)
            } else if (e.key === 'Enter' && idx >= 0 && idx < list.length) {
                e.preventDefault()
                setSelected(list[idx])
            } else if (e.key === 'Escape') {
                if (selectedRef.current) {
                    e.preventDefault()
                    setSelected(null)
                }
            } else if (e.key === '/') {
                e.preventDefault()
                searchInputRef.current?.focus()
            } else if (e.key === '?') {
                e.preventDefault()
                setShowShortcuts(open => !open)
            } else if (['a', 'i', 's', 'o'].includes(e.key)) {
                // Act on the open job, or else the highlighted one in the list
                const job = selectedRef.current ?? (idx >= 0 && idx < list.length ? list[idx] : null)
                if (!job) return
                e.preventDefault()
                shortcutActionRef.current(e.key, job)
            }
        }
        window.addEventListener('keydown', onKeyDown)
        return () => window.removeEventListener('keydown', onKeyDown)
    // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [])

    const handleScan = async () => {
        setScanning(true)
        setActiveProcess('scanning')
        setNotification(null)
        try {
            // Just over the server's 60s limit so the spinner can never hang indefinitely
            const res = await fetch('/api/jobs', { signal: AbortSignal.timeout(70_000) })
            const data = await res.json() as ScanResponse
            if (res.ok && data.success) {
                trackEvent('scan_completed', { saved: data.saved })
                setNotification({ message: scanMessage(data), type: 'success' })
                await fetchJobs()
            } else {
                setNotification({ message: data.error || 'Scan failed', type: 'error' })
            }
        } catch (err) {
            setNotification({ message: toRequestErrorMessage(err, 'Scan'), type: 'error' })
        } finally {
            setScanning(false)
            setActiveProcess(null)
        }
    }

    const handleRescore = async () => {
        setRescoring(true)
        setActiveProcess('rescoring')
        setNotification(null)
        try {
            const res = await fetch('/api/rescore', { method: 'POST', signal: AbortSignal.timeout(70_000) })
            const data = await res.json() as RescoreResponse
            if (data.success) {
                setNotification({
                    message: rescoreMessage(data.rescored, data.remaining),
                    type: data.rescored === 0 && (data.remaining ?? 0) > 0 ? 'error' : 'success'
                })
                await fetchJobs()
            } else {
                setNotification({ message: data.message || data.error || 'Rescore failed', type: 'error' })
            }
        } catch (err) {
            setNotification({ message: toRequestErrorMessage(err, 'Rescore'), type: 'error' })
        } finally {
            setRescoring(false)
            setActiveProcess(null)
        }
    }

    const handleGenerateCoverLetter = async (content: string) => {
        if (!selected) return

        try {
            if (!content) {
                setGenerating(true)
                setActiveProcess('generating')
                return
            }

            const updatedJob: Job = {
                ...selected,
                cover_letter: content
            }
            setJobs(prev => prev.map(j => j.id === selected.id ? updatedJob : j))
            setSelected(updatedJob)
        } catch (err) {
            setNotification({
                message: err instanceof Error ? err.message : 'Failed to update cover letter.',
                type: 'error'
            })
        } finally {
            if (content) {
                setGenerating(false)
                setActiveProcess(null)
            }
        }
    }

    const handleGenerateError = (message: string) => {
        setGenerating(false)
        setActiveProcess(null)
        setNotification({ message, type: 'error' })
    }

    const handleStatusUpdate = async (jobId: string, status: Job['status'], reason?: string) => {
        // Moving a job back to the list or skipping it reopens it
        const reopens = status === 'pending' || status === 'skipped'
        const patch = (j: Job): Job => ({ ...j, status, outcome: reopens ? null : j.outcome })
        setJobs((prev: Job[]) => prev.map(j => j.id === jobId ? patch(j) : j))
        if (selected?.id === jobId) setSelected((prev: Job | null) => prev ? patch(prev) : null)

        try {
            const res = await fetch('/api/feedback', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ jobId, action: status, reason })
            })
            if (!res.ok) throw new Error('Failed to update status')
            const data: { applied_at?: string | null; follow_up_date?: string | null } = await res.json()
            const dates = { applied_at: data.applied_at ?? null, follow_up_date: data.follow_up_date ?? null }
            setJobs(prev => prev.map(j => j.id === jobId ? { ...j, ...dates } : j))
            setSelected(prev => prev?.id === jobId ? { ...prev, ...dates } : prev)
            if (status === 'applied') trackEvent('job_applied')
        } catch (err) {
            setNotification({
                message: err instanceof Error ? err.message : 'Failed to update status',
                type: 'error'
            })
            await fetchJobs()
        }
    }

    const requestStatus = (job: Job, status: Job['status']) => {
        if (status === 'skipped') {
            setSkipJobId(job.id)
            setShowSkipModal(true)
        } else {
            handleStatusUpdate(job.id, status)
        }
    }

    shortcutActionRef.current = (key: string, job: Job) => {
        if (key === 'a' && job.status !== 'applied') requestStatus(job, 'applied')
        else if (key === 'i' && job.status !== 'interviewing') requestStatus(job, 'interviewing')
        else if (key === 's' && job.status !== 'skipped') requestStatus(job, 'skipped')
        else if (key === 'o' && job.url && /^https?:\/\//i.test(job.url)) window.open(job.url, '_blank', 'noopener,noreferrer')
    }

    const handleSaveTracking = async (trackingData: {
        notes: string;
        interview_date: string;
        contact_name: string;
        contact_email: string;
        offer_amount: number;
        follow_up_date: string;
    }) => {
        if (!selected) return

        try {
            const res = await fetch('/api/jobs/update', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    id: selected.id,
                    notes: trackingData.notes ?? null,
                    interview_date: trackingData.interview_date ?? null,
                    contact_name: trackingData.contact_name ?? null,
                    contact_email: trackingData.contact_email ?? null,
                    offer_amount: trackingData.offer_amount ?? null,
                    follow_up_date: trackingData.follow_up_date ?? null,
                })
            })

            if (!res.ok) throw new Error('Failed to update job')

            setJobs(prev => prev.map(j => j.id === selected.id ? { ...j, ...trackingData } : j))
            setSelected(prev => prev ? { ...prev, ...trackingData } : null)
        } catch (err) {
            throw err
        }
    }

    const handleCoverLetterOutcome = async (outcome: string) => {
        if (!selected?.cover_letter_id) return
        await fetch('/api/cover-letter/outcome', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                coverLetterId: selected.cover_letter_id,
                jobId: selected.id,
                outcome
            })
        })
    }

    const setOutcome = async (job: Job, outcome: Outcome | null) => {
        const previous = job.outcome ?? null
        setJobs(prev => prev.map(j => j.id === job.id ? { ...j, outcome } : j))
        setSelected(prev => prev?.id === job.id ? { ...prev, outcome } : prev)
        try {
            const res = await fetch('/api/interview-outcome', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ jobId: job.id, outcome, interviewRound: 1 })
            })
            if (!res.ok) throw new Error('Failed to save the outcome')
        } catch (err) {
            setJobs(prev => prev.map(j => j.id === job.id ? { ...j, outcome: previous } : j))
            setSelected(prev => prev?.id === job.id ? { ...prev, outcome: previous } : prev)
            setNotification({ message: err instanceof Error ? err.message : 'Failed to save the outcome', type: 'error' })
        }
    }

    const handleInterviewOutcome = async (outcome: Outcome | null) => {
        if (selected) await setOutcome(selected, outcome)
    }

    // "Followed up" pushes the reminder a week out
    const handleFollowedUp = async (job: Job) => {
        const next = followUpDate(new Date())
        setJobs(prev => prev.map(j => j.id === job.id ? { ...j, follow_up_date: next } : j))
        setSelected(prev => prev?.id === job.id ? { ...prev, follow_up_date: next } : prev)
        try {
            const res = await fetch('/api/jobs/update', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ id: job.id, follow_up_date: next })
            })
            if (!res.ok) throw new Error('Failed to save the follow-up')
        } catch (err) {
            setNotification({ message: err instanceof Error ? err.message : 'Failed to save the follow-up', type: 'error' })
            await fetchJobs()
        }
    }

    const handleScored = (job: Job, existing: boolean) => {
        setShowScoreLink(false)
        if (!existing) setJobs(prev => [job, ...prev])
        const tab = TABS.find(t => inTab(job, t)) ?? 'pending'
        setActiveTab(tab)
        setSelected(job)
        setNotification({
            message: existing ? 'You already have this job, so here it is.' : `Scored ${job.title}: ${job.score ?? 'not scored'}${job.score != null ? '/100' : ''}`,
            type: existing ? 'info' : 'success'
        })
        if (!existing) trackEvent('job_link_scored')
    }

    const filteredJobs: Job[] = jobs.filter(j => {
        if (!inTab(j, activeTab)) return false

        if (!searchQuery) return true

        const q = searchQuery.toLowerCase()
        return (
            j.title.toLowerCase().includes(q) ||
            j.company.toLowerCase().includes(q) ||
            (j.stack || []).some(s => s.toLowerCase().includes(q))
        )
    })

    const stats: { pending: number; applied: number; interviewing: number; total: number } = {
        pending: jobs.filter(j => inTab(j, 'pending')).length,
        applied: jobs.filter(j => inTab(j, 'applied')).length,
        interviewing: jobs.filter(j => inTab(j, 'interviewing')).length,
        total: jobs.length
    }

    // With a job open on desktop the list column is narrow, so cards go compact and the list takes the freed height
    const isDesktop = viewport.width >= 1024
    const isCompact = selected !== null && isDesktop
    const listHeight = Math.max(300, viewport.height - (isCompact ? 250 : isDesktop ? 420 : 500))
    const rowHeight = isCompact ? 215 : viewport.width < 640 ? 290 : 240

    // Keep refs in sync with latest render values so the keyboard handler (stable [] deps) stays current
    filteredJobsRef.current = filteredJobs
    selectedRef.current = selected
    focusedJobIndexRef.current = focusedJobIndex
    modalOpenRef.current = showSkipModal || showScoreLink || showShortcuts

    return (
        <div className="min-h-screen bg-surface-2 text-ink font-sans selection:bg-[#c5a05920] selection:text-ink">
            {/* Background Grid & Organic Accents */}
            <div className="fixed inset-0 z-0 pointer-events-none grid-overlay opacity-30" />
            <div className="fixed inset-0 z-0 pointer-events-none" style={{ background: 'radial-gradient(ellipse 60% 50% at 100% 0%, rgba(197,160,89,0.06) 0%, transparent 70%), radial-gradient(ellipse 60% 50% at 0% 100%, rgba(43,103,119,0.06) 0%, transparent 70%)' }} />

            <div role="status" aria-live="polite" className="sr-only">{notification?.message}</div>
        <div className={`relative z-10 max-w-7xl mx-auto px-6 md:px-8 ${isCompact ? 'py-4 space-y-4' : 'py-12 space-y-12'}`}>
                <header className="flex flex-col xl:flex-row xl:items-center justify-between gap-8 animate-in fade-in slide-in-from-bottom-4 duration-700">
                    <div className="flex flex-wrap items-center gap-6 min-h-[48px]">
                        <h1 className="font-syne text-4xl font-bold tracking-tight text-ink flex items-center gap-1">
                            Job<span className="text-accent-ink italic">Hunter</span>
                        </h1>

                        <div className="h-8 w-px bg-line hidden md:block" />

                    </div>

                    <div className="flex items-center gap-6 flex-wrap">
                        <div className="flex items-center gap-4">
                            <button onClick={handleScan} disabled={scanning}
                                    className={"group relative px-8 py-3 rounded-sm font-mono text-[11px] font-bold tracking-[2px] uppercase transition-all duration-300 shadow-sm " + (scanning ? 'bg-surface-3 text-ink-muted cursor-not-allowed' : 'bg-ink text-ink-inverse hover:bg-[#c5a059] active:scale-95')}>
                                {scanning ? 'Scanning...' : 'Scan Sources'}
                            </button>

                            <button onClick={() => setShowScoreLink(true)}
                                    className="px-6 py-3 rounded-sm border border-line bg-surface-1 text-ink-secondary font-mono text-[11px] font-bold tracking-[2px] uppercase hover:bg-surface-2 transition-all active:scale-95 tactile-pop">
                                Score a job
                            </button>

                            <button onClick={handleRescore} disabled={rescoring}
                                    className="px-6 py-3 rounded-sm border border-line bg-surface-1 text-ink-secondary font-mono text-[11px] font-bold tracking-[2px] uppercase hover:bg-surface-2 transition-all disabled:opacity-50 active:scale-95 tactile-pop">
                                {rescoring ? 'Calibrating...' : 'Recalibrate'}
                            </button>
                        </div>

                        <div className="h-8 w-px bg-line hidden sm:block" />

                        <button onClick={() => router.push('/profile')} className="px-6 py-3 rounded-sm bg-surface-3 border border-line-strong text-ink-secondary font-mono text-[11px] font-bold tracking-[1px] hover:bg-line transition-all active:scale-95">Settings</button>

                        <AccountButton />
                    </div>
                </header>

                {(activeProcess === 'scanning' || activeProcess === 'rescoring') && (
                    <ProcessStatus process={activeProcess} />
                )}

                {notification && (
                    <Notification
                        message={notification.message}
                        type={notification.type}
                        onClose={handleCloseNotification}
                        // Errors and longer scan notes stay up long enough to read
                        duration={notification.type === 'error' || notification.message.length > 80 ? 12000 : 5000}
                    />
                )}

                {firstTime && !isCompact && (
                    <div className="matte-surface border-[#c5a059]/30 rounded-sm p-8 flex flex-col md:flex-row items-center justify-between gap-8 shadow-md">
                        <div>
                            <div className="font-syne font-bold text-lg text-ink mb-2 tracking-tight">Configuration Complete</div>
                            <div className="text-xs text-ink-muted font-sans">Initialize your first automated job search to begin.</div>
                        </div>
                        <button onClick={() => { setFirstTime(false); handleScan() }}
                                className="bg-ink text-ink-inverse px-8 py-4 rounded-sm font-mono text-xs font-bold tracking-[2px] uppercase hover:bg-[#c5a059] transition-all shadow-lg">Begin Analysis</button>
                    </div>
                )}

                {!isCompact && <StatsGrid stats={stats} />}

                {!isCompact && (
                    <FollowUps
                        jobs={jobs}
                        onOpen={job => { setActiveTab(TABS.find(t => inTab(job, t)) ?? 'applied'); setSelected(job) }}
                        onFollowedUp={handleFollowedUp}
                        onNoReply={job => setOutcome(job, 'ghosted')}
                    />
                )}

                {/* 2-column on desktop when a job is selected; single column otherwise */}
                <div ref={detailRef} className={selected ? 'lg:flex lg:items-start lg:gap-0 scroll-mt-4' : ''}>

                    {/* Left column: tabs + search + job list */}
                    <div className={`space-y-8 ${selected ? 'lg:w-[400px] lg:shrink-0' : ''}`}>
                        {/* With a job open the list column is 400px wide, so the search goes under the tabs */}
                        <div className={`flex flex-col ${selected ? 'lg:gap-2' : 'md:flex-row md:items-end gap-6'} justify-between border-b border-line pb-px`}>
                            <div role="tablist" className={`flex flex-wrap overflow-x-auto scrollbar-hide ${selected ? 'gap-x-5 gap-y-0' : 'gap-6 md:gap-8'}`}>
                            {TABS.map(tab => (
                                <button key={tab}
                                        role="tab"
                                        aria-selected={activeTab === tab}
                                        onClick={() => { setActiveTab(tab) }}
                                        className={"pb-5 min-h-[44px] font-sans text-[12px] font-medium tracking-[0.5px] uppercase transition-all relative shrink-0 " + (activeTab === tab ? 'text-ink' : 'text-ink-muted hover:text-ink-secondary')}>
                                    {tab} <span className={"ml-2 px-1.5 py-0.5 rounded-sm text-[9px] " + (activeTab === tab ? 'bg-ink text-ink-inverse' : 'bg-line text-ink-muted')}>{jobs.filter(j => inTab(j, tab)).length}</span>
                                    {activeTab === tab && <div className="absolute bottom-0 left-0 right-0 h-[2px] bg-[#c5a059]" />}
                                </button>
                            ))}
                            </div>

                            <div className={`pb-4 w-full ${selected ? '' : 'md:w-56'}`}>
                                <div className="relative">
                                    <input
                                        ref={searchInputRef}
                                        type="text"
                                        aria-label="Search jobs"
                                        placeholder="Search jobs..."
                                        value={searchQuery}
                                        onChange={(e) => setSearchQuery(e.target.value)}
                                        className="w-full bg-transparent border-none outline-none font-sans text-[13px] text-ink placeholder:text-ink-secondary"
                                    />
                                    <div className="absolute -bottom-1 left-0 right-0 h-px bg-line" />
                                    {searchQuery && (
                                        <button
                                            onClick={() => setSearchQuery('')}
                                            className="absolute right-0 top-0 text-ink-muted hover:text-ink transition-colors"
                                        >
                                            ×
                                        </button>
                                    )}
                                </div>
                            </div>
                        </div>

                        <div className={`bg-surface-1 rounded-sm overflow-hidden min-h-[300px] flex flex-col relative tactile-pop ${isCompact ? 'h-[calc(100vh-210px)]' : 'h-[calc(100vh-380px)] max-h-[calc(100vh-8rem)]'}`}>
                            {loading || (scanning && filteredJobs.length === 0) ? (
                                <div className="overflow-hidden flex-1">
                                    {Array.from({ length: 5 }).map((_, i) => <SkeletonRow key={i} />)}
                                </div>
                            ) : filteredJobs.length === 0 ? (
                                <div className="py-24 text-center flex-1 flex flex-col items-center justify-center px-12 animate-in fade-in duration-700">
                                    <div className="relative mb-8" aria-hidden="true">
                                        <div className="w-20 h-20 bg-surface-3 border border-line-strong flex items-center justify-center text-3xl grayscale opacity-40">
                                            {activeTab === 'pending' ? '🔍' : activeTab === 'applied' ? '✉️' : activeTab === 'interviewing' ? '🤝' : activeTab === 'closed' ? '📁' : '⏭️'}
                                        </div>
                                    </div>
                                    <h3 className="font-syne font-bold text-xl text-ink mb-4 tracking-tight">No {activeTab} records</h3>
                                    <p className="text-sm text-ink-muted font-sans mb-12 max-w-xs leading-relaxed">
                                        {activeTab === 'pending'
                                            ? 'Initiate a job search scan to identify matching opportunities.'
                                            : "No items found in " + activeTab + "."}
                                    </p>
                                    {activeTab === 'pending' && (
                                        <button onClick={handleScan} className="bg-ink text-ink-inverse px-10 py-4 rounded-sm font-mono text-[11px] font-bold uppercase tracking-[3px] hover:bg-[#c5a059] transition-all shadow-md">
                                            Scan Now
                                        </button>
                                    )}
                                </div>
                            ) : (
                                <>
                                    <div className="flex-1">
                                        <List
                                            key={`${activeTab}-${filteredJobs.length}`}
                                            rowCount={filteredJobs.length}
                                            rowHeight={rowHeight}
                                            className="scrollbar-hide"
                                            style={{ height: listHeight, width: '100%' }}
                                            rowProps={{}}
                                            rowComponent={({ index, style }) => (
                                                <div style={style}>
                                                    <JobCard
                                                        job={filteredJobs[index]}
                                                        isSelected={selected?.id === filteredJobs[index].id}
                                                        isFocused={focusedJobIndex === index}
                                                        compact={isCompact}
                                                        index={index}
                                                        onClick={() => setSelected(filteredJobs[index])}
                                                    />
                                                </div>
                                            )}
                                        />
                                    </div>
                                    <div className="shrink-0 border-t border-line px-6 py-3 flex items-center gap-5 bg-surface-2" aria-hidden="true">
                                        {[['J/K', 'navigate'], ['↵', 'open'], ['A', 'applied'], ['S', 'skip'], ['?', 'all shortcuts']].map(([key, label]) => (
                                            <span key={key} className="flex items-center gap-1.5 text-[10px] text-ink-muted font-mono">
                                                <kbd className="px-1.5 py-0.5 bg-surface-1 border border-line text-[10px] font-mono text-ink-secondary">{key}</kbd>
                                                {label}
                                            </span>
                                        ))}
                                    </div>
                                </>
                            )}
                        </div>
                    </div>

                    {/* Right column: detail panel sidebar (desktop only) */}
                    {selected && (
                        <div className="hidden lg:flex lg:flex-1 lg:flex-col lg:sticky lg:top-4 lg:h-[calc(100vh-2rem)] lg:min-h-[400px] lg:overflow-hidden lg:border-l lg:border-line">
                            <DetailPanel
                                job={selected}
                                mode="sidebar"
                                country={profile?.country ?? undefined}
                                userSkills={profile?.skills ?? []}
                                generating={generating}
                                onClose={() => setSelected(null)}
                                onGenerateCoverLetter={handleGenerateCoverLetter}
                                onGenerateError={handleGenerateError}
                                onStatusUpdate={(id, status) => {
                                    const job = jobs.find(j => j.id === id)
                                    if (job) requestStatus(job, status)
                                }}
                                onInterviewOutcome={handleInterviewOutcome}
                                onSaveTracking={handleSaveTracking}
                                onCoverLetterOutcome={handleCoverLetterOutcome}
                            />
                        </div>
                    )}
                </div>

                {/* Mobile: bottom sheet (hidden on desktop) */}
                {selected && (
                    <div className="lg:hidden">
                        <DetailPanel
                            job={selected}
                            mode="sheet"
                            country={profile?.country ?? undefined}
                            userSkills={profile?.skills ?? []}
                            generating={generating}
                            onClose={() => setSelected(null)}
                            onGenerateCoverLetter={handleGenerateCoverLetter}
                                onGenerateError={handleGenerateError}
                            onStatusUpdate={(id, status) => {
                                const job = jobs.find(j => j.id === id)
                                if (job) requestStatus(job, status)
                            }}
                            onInterviewOutcome={handleInterviewOutcome}
                            onSaveTracking={handleSaveTracking}
                            onCoverLetterOutcome={handleCoverLetterOutcome}
                        />
                    </div>
                )}
            </div>

            {showScoreLink && (
                <ScoreLinkModal onClose={() => setShowScoreLink(false)} onScored={handleScored} />
            )}

            {showShortcuts && (
                <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4" onClick={() => setShowShortcuts(false)}>
                    <div role="dialog" aria-modal="true" aria-labelledby="shortcuts-title"
                         className="w-full max-w-sm bg-surface-2 border border-line rounded-sm p-6 space-y-4 shadow-xl"
                         onClick={e => e.stopPropagation()}
                         onKeyDown={e => { if (e.key === 'Escape' || e.key === '?') setShowShortcuts(false) }}
                         tabIndex={-1}
                         ref={el => el?.focus()}>
                        <h2 id="shortcuts-title" className="font-syne font-bold text-lg text-ink">Keyboard shortcuts</h2>
                        <dl className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-2 text-sm">
                            {SHORTCUTS.map(([key, label]) => (
                                <div key={key} className="contents">
                                    <dt><kbd className="px-1.5 py-0.5 bg-surface-1 border border-line text-[11px] font-mono text-ink-secondary">{key}</kbd></dt>
                                    <dd className="text-ink-secondary">{label}</dd>
                                </div>
                            ))}
                        </dl>
                        <p className="text-xs text-ink-muted">A, I, S and O act on the open job, or the highlighted one.</p>
                    </div>
                </div>
            )}

            {showSkipModal && (
                <SkipModal
                    onClose={() => { setShowSkipModal(false); setSkipJobId(null) }}
                    onSkip={(reason) => {
                        if (skipJobId) handleStatusUpdate(skipJobId, 'skipped', reason)
                        setShowSkipModal(false)
                        setSkipJobId(null)
                    }}
                />
            )}
        </div>
    )
}
