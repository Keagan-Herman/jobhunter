import { Job } from '@/types'
import { isUnscored } from '@/lib/score-result'

export function OverviewTab({
  job,
  userSkills
}: {
  job: Job
  userSkills: string[]
}) {
  // Prefer the AI's reading of the job. Older jobs without it fall back to comparing the detected stack.
  const hasAiGaps = !!(job.matched_skills?.length || job.missing_skills?.length)
  const matched = hasAiGaps
    ? job.matched_skills || []
    : job.stack?.filter(s => userSkills.some(us => us.toLowerCase() === s.toLowerCase())) || []
  const missing = hasAiGaps
    ? job.missing_skills || []
    : job.stack?.filter(s => !userSkills.some(us => us.toLowerCase() === s.toLowerCase())) || []
  const dealbreakers = job.dealbreakers || []
  const unscored = isUnscored(job)
  // Adzuna only gives a short snippet; older jobs saved before the flag existed are inferred from the source
  const fromSnippet = job.description_is_snippet ?? job.source === 'adzuna'

  return (
    <div className="space-y-12 animate-in fade-in slide-in-from-bottom-2 duration-500 fill-mode-forwards">
      <div className="space-y-6">
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-6">
          {[
            { label: 'Level', value: job.seniority || 'Professional', color: 'text-ink', icon: 'S', description: 'Experience Calibration' },
            { label: 'Environment', value: job.work_style || 'Remote', color: 'text-info', icon: 'W', description: 'Spatial Alignment' },
            { label: 'Compatibility', value: `${job.stack_overlap || 0}%`, color: 'text-accent-ink', icon: 'C', description: 'Technical Overlap' }
          ].map(item => (
            <div key={item.label} className="p-8 bg-surface-1 transition-transform duration-500 tactile-pop relative group overflow-hidden hover:-translate-y-1">
              <div className="absolute top-0 left-0 w-full h-0.5 bg-line group-hover:bg-[#c5a059] transition-colors" />
              <div className="absolute top-4 right-4 text-[10px] font-mono text-line group-hover:text-accent-ink transition-colors">{item.icon}</div>
              <div className="text-xs font-sans text-ink-muted font-medium mb-4">{item.label}</div>
              <div className={"text-[26px] font-mono font-bold tracking-tight mb-2 " + item.color}>{item.value}</div>
              <div className="text-[11px] font-sans text-ink-muted">{item.description}</div>
            </div>
          ))}
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
          <div className="space-y-6">
            <h4 className="text-[13px] font-sans font-semibold text-ink-secondary">Matched Competencies</h4>
            <div className="flex flex-wrap gap-2.5 p-8 bg-surface-1 border border-line shadow-sm tactile-inset min-h-[120px]">
              {matched.map((skill, idx) => (
                <div key={`${skill}-${idx}`} className="text-[10px] px-4 py-2 font-mono font-medium border bg-[#2b6777]/5 border-[#2b6777] text-info flex items-center gap-3 transition-all hover:bg-surface-1">
                  <div className="w-1.5 h-1.5 bg-[#2b6777] rotate-45" />
                  {skill}
                </div>
              ))}
            </div>
          </div>

          <div className="space-y-6">
            <h4 className="text-[13px] font-sans font-semibold text-ink-secondary">Skill Gaps</h4>
            <div className="flex flex-wrap gap-2.5 p-8 bg-surface-1 border border-line shadow-sm min-h-[120px]">
              {missing.map((skill, idx) => (
                <div key={`${skill}-${idx}`} className="text-[10px] px-4 py-2 font-mono font-medium border bg-surface-3 border-line-strong text-ink-muted transition-all hover:bg-surface-2">
                  {skill}
                </div>
              ))}
            </div>
          </div>
        </div>

        {dealbreakers.length > 0 && (
          <div className="space-y-4">
            <h4 className="text-[13px] font-sans font-semibold text-danger">Dealbreakers</h4>
            <ul className="p-8 bg-surface-1 border border-line border-l-2 border-l-[#bc243c] space-y-3">
              {dealbreakers.map((item, idx) => (
                <li key={`${item}-${idx}`} className="text-[14px] font-sans text-ink-secondary">{item}</li>
              ))}
            </ul>
          </div>
        )}
      </div>

      {job.culture_fit && (
        <div className="space-y-6">
          <div className="p-10 bg-surface-1 border border-line shadow-sm relative group overflow-hidden">
            <div className="absolute top-0 right-0 p-4 opacity-10 font-syne font-black text-6xl select-none text-accent-ink">FIT</div>
            <p className="text-[16px] leading-[1.7] text-ink-secondary font-sans font-medium relative z-10 italic">
              &quot;{job.culture_fit}&quot;
            </p>
          </div>
        </div>
      )}

      {job.score_reason && (
        <div className="p-12 bg-highlight border border-line border-t-2 border-t-[#c5a059] space-y-8 relative overflow-hidden tactile-pop">
          <div className="flex flex-wrap items-center justify-between gap-6 relative z-10">
            <h4 className="text-sm font-sans font-semibold text-ink">
              Evaluation Summary
            </h4>
            {unscored ? (
              <div className="text-[11px] font-mono font-bold border border-line-strong text-ink-muted px-5 py-2 uppercase tracking-widest">
                Not scored
              </div>
            ) : (
              <div className="text-[11px] font-mono font-bold bg-ink text-ink-inverse px-5 py-2 uppercase tracking-widest">
                {job.score}% Rank
              </div>
            )}
          </div>

          <p className="text-[24px] text-ink leading-relaxed font-syne font-bold italic relative z-10 tracking-tight">
            &quot;{job.score_reason}&quot;
          </p>

          {fromSnippet && !unscored && (
            <p className="text-[13px] font-sans text-ink-muted relative z-10">
              Scored from a short snippet of the listing, so treat it as a rough guide and check the full post.
            </p>
          )}

          <div className="pt-6 flex items-center gap-4 relative z-10">
              <div className="h-px w-10 bg-[#c5a059]" />
              <span className="text-[9px] font-mono font-bold text-ink-muted uppercase tracking-[4px]">System Verified</span>
          </div>
        </div>
      )}

      <div className="space-y-4">
        <h4 className="font-syne font-bold text-[15px] text-ink tracking-tight">Specification</h4>
        <div className="bg-surface-1 border border-line p-10 shadow-sm">
          <p className="text-[15px] leading-[1.8] text-ink-secondary whitespace-pre-wrap font-sans font-medium">{job.description}</p>
        </div>
      </div>

      {job.interview_prep && (
        <div className="space-y-4 pb-12">
          <h4 className="font-syne font-bold text-[15px] text-ink tracking-tight">Interview Strategy</h4>
          <div className="p-10 bg-surface-2 border border-line shadow-sm">
            <div className="text-[15px] text-ink-secondary leading-[1.8] whitespace-pre-wrap font-sans font-medium">
              {job.interview_prep.split('\n').map((line, i) => (
                <div key={i} className="mb-4 last:mb-0 flex gap-4">
                    <div className="mt-2 w-1.5 h-1.5 bg-[#bc243c]" />
                    <span className="flex-1">{line}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
