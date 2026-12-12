'use client'

import { useEffect, useState } from 'react'
import type { ScoreCheck as ScoreCheckResult } from '@/lib/score-check'

// Fewer decisions than this and the numbers are mostly noise.
const MIN_DECISIONS = 8

export function ScoreCheck() {
  const [data, setData] = useState<ScoreCheckResult | null>(null)
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    fetch('/api/score-check')
      .then(res => (res.ok ? res.json() : Promise.reject(new Error(String(res.status)))))
      .then(setData)
      .catch(() => setFailed(true))
  }, [])

  if (failed || !data) return null

  return (
    <section className="bg-surface-1 border border-line rounded-sm p-8 space-y-5">
      <div className="space-y-1">
        <h2 className="font-syne text-xl font-bold text-ink tracking-tight">How well the scores fit you</h2>
        <p className="text-[13px] text-ink-muted">
          Compares each job&apos;s score with what you did: applied or interviewing means you wanted it, skipped means you didn&apos;t.
        </p>
      </div>

      {data.decided < MIN_DECISIONS ? (
        <p className="text-[14px] text-ink-secondary">
          Apply to or skip a few more jobs ({data.decided} so far, {MIN_DECISIONS} needed) and this will show how often the scores agree with you.
        </p>
      ) : (
        <>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <Stat label="Agree with you" value={data.agreement === null ? '-' : `${Math.round(data.agreement * 100)}%`} />
            <Stat label="Average for jobs you wanted" value={data.averageWanted === null ? '-' : String(data.averageWanted)} />
            <Stat label="Average for jobs you skipped" value={data.averageSkipped === null ? '-' : String(data.averageSkipped)} />
          </div>
          {data.disagreements.length > 0 && (
            <div className="space-y-2">
              <h3 className="text-[12px] font-sans font-semibold text-ink-muted uppercase tracking-[1px]">Biggest misses</h3>
              <ul className="space-y-1">
                {data.disagreements.map((d, i) => (
                  <li key={i} className="text-[13px] text-ink-secondary">
                    {d.title} at {d.company}: scored {d.score}, you {d.status === 'skipped' ? 'skipped it' : d.status === 'interviewing' ? 'are interviewing' : 'applied'}
                  </li>
                ))}
              </ul>
              <p className="text-[12px] text-ink-muted">
                Misses usually mean your profile is missing something the scorer should know, like a skill or a dealbreaker.
              </p>
            </div>
          )}
        </>
      )}
    </section>
  )
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="bg-surface-2 border border-line p-4">
      <div className="text-[11px] font-sans text-ink-muted">{label}</div>
      <div className="text-[22px] font-bold text-ink">{value}</div>
    </div>
  )
}
