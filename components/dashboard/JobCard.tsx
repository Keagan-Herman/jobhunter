import React from 'react'
import { StatusBadge } from './Badges'
import { RadialScore } from './RadialScore'
import { Job } from '@/types'
import { isUnscored } from '@/lib/score-result'
import { OUTCOME_LABELS } from '@/lib/follow-up'

function JobCardComponent({
  job,
  isSelected,
  isFocused = false,
  compact = false,
  onClick,
  index
}: {
  job: Job,
  isSelected: boolean,
  isFocused?: boolean,
  compact?: boolean,
  onClick: () => void,
  index: number
}) {
  const animationDelay = index < 10 ? `${index * 50}ms` : '0ms'
  const isNew = job.created_at ? (new Date().getTime() - new Date(job.created_at).getTime()) < 24 * 60 * 60 * 1000 : false
  // A failed or skipped AI call has no score. Show it as not scored rather than as a number.
  const score = isUnscored(job) ? null : job.score
  const matchStrength = score === null ? 'NOT SCORED' : score >= 85 ? 'EXCEPTIONAL' : score >= 70 ? 'STRONG' : score >= 50 ? 'COMPATIBLE' : 'POTENTIAL'
  const matchColor = score === null ? 'text-ink-muted' : score >= 85 ? 'text-info' : score >= 70 ? 'text-accent-ink' : score >= 50 ? 'text-ink-secondary' : 'text-danger'

  return (
    <button
      type="button"
      className={`w-full text-left ${compact ? 'p-5 pt-8' : 'p-10'} border-b border-subtle transition-colors duration-300 ease-[cubic-bezier(0.23,1,0.32,1)] hover:bg-surface-1 group relative overflow-hidden
        ${isSelected ? 'bg-highlight ring-1 ring-inset ring-[#c5a059]/40' : isFocused ? 'bg-highlight-focus ring-2 ring-inset ring-[#c5a059]/50' : 'bg-surface-2'}
        animate-in fade-in slide-in-from-bottom-4 fill-mode-forwards hover:z-10
        focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#c5a059]/60`}
      style={{ animationDelay, opacity: 0 }}
      onClick={onClick}
    >
      <div className="absolute top-0 right-0 p-4 opacity-[0.03] font-syne font-black text-6xl select-none group-hover:opacity-[0.07] transition-opacity duration-700" aria-hidden="true">
        {job.company.substring(0, 2).toUpperCase()}
      </div>

      {isNew && (
        <div className="absolute top-0 left-0 px-4 py-1.5 bg-ink text-accent-on-ink font-mono text-[9px] font-bold tracking-[2px] z-20" aria-label="New listing">
          NEW LISTING
        </div>
      )}

      <div className={`flex justify-between items-start relative z-10 ${compact ? 'mb-3' : 'mb-8'}`}>
        <div className={`flex-1 ${compact ? 'mr-4' : 'mr-8'}`}>
          <div className={`font-syne font-bold ${compact ? 'text-[17px] mb-2' : 'text-[22px] mb-3'} text-ink group-hover:text-accent-ink transition-colors duration-700 leading-[1.1] tracking-tight line-clamp-2`}>
            {job.title}
          </div>
          <div className="text-[13px] font-sans flex flex-wrap items-center gap-3 font-medium">
            <span className="text-ink-secondary group-hover:text-ink transition-colors line-clamp-1">{job.company}</span>
            <div className="w-1 h-1 bg-[#c5a059] rotate-45 shrink-0" aria-hidden="true" />
            <span className="text-ink-muted line-clamp-1">{job.location || 'Remote'}</span>
          </div>
        </div>
        <div className="shrink-0 flex flex-col items-center gap-2 transition-all duration-700 group-hover:scale-110 group-hover:rotate-3" aria-hidden="true">
          <RadialScore score={score} size={compact ? 48 : 64} />
          <span className={`text-[9px] font-mono font-bold tracking-[2px] ${matchColor}`}>
            {matchStrength}
          </span>
        </div>
      </div>

      <div className={`flex flex-wrap relative z-10 ${compact ? 'gap-1.5 mb-3' : 'gap-2.5 mb-8'}`} aria-label={`Tech stack: ${(job.stack || []).slice(0, 5).join(', ')}`}>
        {(job.stack || []).slice(0, compact ? 4 : 5).map(s => (
          <span key={s} className={`text-[10px] ${compact ? 'px-2.5 py-1' : 'px-4 py-2'} bg-surface-1 text-ink-secondary font-mono font-medium border border-subtle transition-colors duration-500 group-hover:border-[#c5a059] group-hover:bg-surface-2 cursor-default`}>
            {s}
          </span>
        ))}
      </div>

      <div className={`flex justify-between items-center mt-auto ${compact ? 'pt-3' : 'pt-6'} border-t border-line/50 relative z-10`}>
        <div className="flex gap-4 items-center">
          {job.seniority && (
            <span className="text-xs text-ink-muted font-sans font-medium">
              {job.seniority}
            </span>
          )}
          {job.work_style && job.work_style !== 'unspecified' && (
            <span className="text-xs text-ink-muted font-sans font-medium">
              {job.work_style}
            </span>
          )}
        </div>
        <div className="shrink-0">
          <StatusBadge status={job.outcome ? OUTCOME_LABELS[job.outcome].toLowerCase() : job.status || 'pending'} />
        </div>
      </div>
    </button>
  )
}

export const JobCard = React.memo(JobCardComponent)
