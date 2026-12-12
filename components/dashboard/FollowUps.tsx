'use client'
import { followUpsDue, followUpMessage } from '@/lib/follow-up'
import { Job } from '@/types'

const MAX_SHOWN = 5

// Applications that need a nudge today. Hidden when nothing is due.
export function FollowUps({
  jobs,
  onOpen,
  onFollowedUp,
  onNoReply,
}: {
  jobs: Job[]
  onOpen: (job: Job) => void
  onFollowedUp: (job: Job) => void
  onNoReply: (job: Job) => void
}) {
  const due = followUpsDue(jobs)
  if (!due.length) return null

  return (
    <section aria-label="Follow-ups due" className="matte-surface border-[#c5a059]/30 rounded-sm p-6 space-y-4">
      <div className="flex items-baseline justify-between gap-4">
        <h2 className="font-syne font-bold text-lg text-ink tracking-tight">
          {due.length === 1 ? '1 follow-up due' : `${due.length} follow-ups due`}
        </h2>
        {due.length > MAX_SHOWN && (
          <span className="text-[11px] text-ink-muted font-mono">Showing the oldest {MAX_SHOWN}</span>
        )}
      </div>
      <ul className="divide-y divide-line">
        {due.slice(0, MAX_SHOWN).map(item => (
          <li key={item.job.id} className="py-3 flex flex-col md:flex-row md:items-center justify-between gap-3">
            <div className="min-w-0">
              <div className="text-sm text-ink font-medium truncate">{item.job.title} · {item.job.company}</div>
              <div className="text-xs text-ink-muted">{followUpMessage(item)}</div>
            </div>
            <div className="flex gap-2 shrink-0">
              <button onClick={() => onOpen(item.job)}
                      className="px-3 py-2 min-h-[36px] rounded-sm border border-line bg-surface-1 text-ink-secondary font-mono text-[10px] font-bold tracking-[1px] uppercase hover:bg-surface-2">
                Open
              </button>
              <button onClick={() => onFollowedUp(item.job)}
                      className="px-3 py-2 min-h-[36px] rounded-sm bg-ink text-ink-inverse font-mono text-[10px] font-bold tracking-[1px] uppercase hover:bg-[#c5a059]">
                Followed up
              </button>
              <button onClick={() => onNoReply(item.job)}
                      className="px-3 py-2 min-h-[36px] rounded-sm border border-line bg-surface-1 text-ink-muted font-mono text-[10px] font-bold tracking-[1px] uppercase hover:bg-surface-2">
                No reply
              </button>
            </div>
          </li>
        ))}
      </ul>
    </section>
  )
}
