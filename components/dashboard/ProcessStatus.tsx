'use client'

import { useEffect, useState } from 'react'

export type ProcessKind = 'scanning' | 'rescoring' | 'generating'

// Each stage starts at `from` seconds. The server gives no progress events, so these are
// honest time-based hints about what is happening, not a fake percentage.
const STAGES: Record<ProcessKind, { title: string; steps: { from: number; text: string }[] }> = {
    scanning: {
        title: 'Scanning job sources',
        steps: [
            { from: 0, text: 'Searching job boards for your search terms' },
            { from: 8, text: 'Scoring the best matches against your profile' },
            { from: 25, text: 'Still working. Scans can take up to a minute' },
            { from: 45, text: 'Almost there. Saving your results' },
        ],
    },
    rescoring: {
        title: 'Recalibrating scores',
        steps: [
            { from: 0, text: 'Re-scoring jobs that were left unscored' },
            { from: 20, text: 'Still working. This can take up to a minute' },
        ],
    },
    generating: {
        title: 'Writing your cover letter',
        steps: [
            { from: 0, text: 'Reading the job and your profile' },
            { from: 6, text: 'Drafting the letter' },
            { from: 20, text: 'Still writing. Longer letters take a little more time' },
        ],
    },
}

export function ProcessStatus({ process }: { process: ProcessKind }) {
    const [elapsed, setElapsed] = useState(0)

    useEffect(() => {
        const startedAt = Date.now()
        const timer = setInterval(() => setElapsed(Math.floor((Date.now() - startedAt) / 1000)), 1000)
        return () => clearInterval(timer)
    }, [process])

    const { title, steps } = STAGES[process]
    const step = [...steps].reverse().find(s => elapsed >= s.from) ?? steps[0]

    return (
        <div role="status" aria-live="polite" className="matte-surface border-line-strong rounded-sm shadow-sm overflow-hidden animate-in fade-in duration-300">
            <div className="flex items-center gap-4 px-5 py-4">
                <div className="w-4 h-4 border-2 border-line border-t-[#c5a059] motion-safe:animate-spin shrink-0" aria-hidden="true" />
                <div className="flex-1 min-w-0">
                    <div className="text-[11px] text-ink font-mono font-bold tracking-[2px] uppercase">{title}</div>
                    <div className="text-[13px] text-ink-secondary font-sans mt-1">{step.text}</div>
                </div>
                <div className="text-[11px] text-ink-muted font-mono tabular-nums shrink-0">{elapsed}s</div>
            </div>
            <div className="h-0.5 bg-line relative overflow-hidden" aria-hidden="true">
                <div className="absolute inset-y-0 w-1/3 bg-[#c5a059] animate-process-slide" />
            </div>
        </div>
    )
}
