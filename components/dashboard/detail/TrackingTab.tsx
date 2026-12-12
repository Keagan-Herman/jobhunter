import { Job } from '@/types'
import { OUTCOME_LABELS, type Outcome } from '@/lib/follow-up'

const OUTCOME_OPTIONS: { value: Outcome; label: string; color: string; bg: string; border: string }[] = [
  { value: 'offer', label: 'Offer', color: 'text-info', bg: 'bg-[#2b6777]/5', border: 'border-[#2b6777]/20' },
  { value: 'rejected', label: 'Rejected', color: 'text-danger', bg: 'bg-[#bc243c]/5', border: 'border-[#bc243c]/20' },
  { value: 'ghosted', label: 'No reply', color: 'text-ink-muted', bg: 'bg-surface-3', border: 'border-line-strong' },
  { value: 'withdrew', label: 'Withdrew', color: 'text-ink-muted', bg: 'bg-surface-3', border: 'border-line-strong' },
]

export function TrackingTab({
  job,
  contact_name,
  setContactName,
  contact_email,
  setContactEmail,
  interview_date,
  setInterviewDate,
  follow_up_date,
  setFollowUpDate,
  offer_amount,
  setOfferAmount,
  currency,
  notes,
  setNotes,
  handleSave,
  saving,
  saved,
  onInterviewOutcome
}: {
  job: Job
  contact_name: string
  setContactName: (val: string) => void
  contact_email: string
  setContactEmail: (val: string) => void
  interview_date: string
  setInterviewDate: (val: string) => void
  follow_up_date: string
  setFollowUpDate: (val: string) => void
  offer_amount: string
  setOfferAmount: (val: string) => void
  currency: string
  notes: string
  setNotes: (val: string) => void
  handleSave: () => void
  saving: boolean
  saved: boolean
  onInterviewOutcome: (outcome: Outcome | null) => void
}) {
  return (
    <div className="space-y-12 animate-in fade-in slide-in-from-bottom-2 duration-500 fill-mode-forwards pb-8">
      <div className="space-y-6">
        <h4 className="text-[11px] font-mono font-semibold text-ink-muted tracking-[1px] flex items-center gap-4">
          Point of Contact
          <div className="h-px flex-1 bg-line" />
        </h4>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
          <div className="space-y-3">
            <label htmlFor="tracking-contact-name" className="text-[10px] text-ink-secondary font-mono uppercase font-bold tracking-[2px]">Contact Name</label>
            <input id="tracking-contact-name" value={contact_name} onChange={e => setContactName(e.target.value)} placeholder="Full name"
              className="w-full bg-surface-1 border border-line p-4 text-ink text-[14px] outline-none focus:border-[#c5a059] transition-colors font-medium" />
          </div>
          <div className="space-y-3">
            <label htmlFor="tracking-contact-email" className="text-[10px] text-ink-secondary font-mono uppercase font-bold tracking-[2px]">Contact Email</label>
            <input id="tracking-contact-email" value={contact_email} onChange={e => setContactEmail(e.target.value)} placeholder="email@example.com"
              className="w-full bg-surface-1 border border-line p-4 text-ink text-[14px] outline-none focus:border-[#c5a059] transition-colors font-medium" />
          </div>
        </div>
      </div>

      <div className="space-y-6">
        <h4 className="text-[11px] font-mono font-semibold text-ink-muted tracking-[1px] flex items-center gap-4">
          Timeline
          <div className="h-px flex-1 bg-line" />
        </h4>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
          <div className="space-y-3">
            <label htmlFor="tracking-interview-date" className="text-[10px] text-ink-secondary font-mono uppercase font-bold tracking-[2px]">Interview Schedule</label>
            <input id="tracking-interview-date" type="datetime-local" value={interview_date} onChange={e => setInterviewDate(e.target.value)}
              className="w-full bg-surface-1 border border-line p-4 text-ink text-[14px] outline-none focus:border-[#c5a059] transition-colors font-medium" />
          </div>
          <div className="space-y-3">
            <label htmlFor="tracking-follow-up" className="text-[10px] text-ink-secondary font-mono uppercase font-bold tracking-[2px]">Follow Up</label>
            <input id="tracking-follow-up" type="datetime-local" value={follow_up_date} onChange={e => setFollowUpDate(e.target.value)}
              className="w-full bg-surface-1 border border-line p-4 text-ink text-[14px] outline-none focus:border-[#c5a059] transition-colors font-medium" />
          </div>
        </div>
      </div>

      {(job.status === 'applied' || job.status === 'interviewing') && (
        <div className="space-y-6">
          <h4 className="text-[11px] font-mono font-semibold text-ink-muted tracking-[1px] flex items-center gap-4">
            Outcome
            <div className="h-px flex-1 bg-line" />
          </h4>
          <div className="space-y-8">
            {job.status === 'interviewing' && (
              <div className="space-y-3">
                <label htmlFor="tracking-offer-amount" className="text-[10px] text-ink-secondary font-mono uppercase font-bold tracking-[2px]">Offer Amount ({currency})</label>
                <input id="tracking-offer-amount" type="number" value={offer_amount} onChange={e => setOfferAmount(e.target.value)} placeholder="0.00"
                  className="w-full bg-surface-1 border border-line p-6 text-ink text-[22px] font-syne font-bold outline-none focus:border-[#c5a059] shadow-sm transition-all" />
              </div>
            )}
            {job.outcome ? (
              <div className="flex flex-wrap items-center justify-between gap-4 p-5 bg-surface-3 border border-line-strong">
                <span className="text-[13px] font-sans text-ink">
                  Closed: <strong>{OUTCOME_LABELS[job.outcome]}</strong>
                </span>
                <button onClick={() => onInterviewOutcome(null)}
                  className="px-5 py-2 text-[11px] font-mono font-bold uppercase tracking-[1px] border border-line-strong text-ink-secondary hover:bg-surface-2">
                  Reopen
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
                {OUTCOME_OPTIONS.filter(opt => opt.value !== 'offer' || job.status === 'interviewing').map(opt => (
                  <button key={opt.value} onClick={() => onInterviewOutcome(opt.value)}
                    className={`p-5 rounded-sm cursor-pointer text-[11px] font-bold ${opt.bg} border ${opt.border} ${opt.color} font-mono tracking-tight transition-all duration-300 hover:scale-[1.02] active:scale-[0.99] flex flex-col items-center gap-1 uppercase`}
                  >
                      {opt.label}
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      <div className="space-y-6">
        <h4 className="text-[11px] font-mono font-semibold text-ink-muted tracking-[1px] flex items-center gap-4">
          Strategic Notes
          <div className="h-px flex-1 bg-line" />
        </h4>
        <label htmlFor="tracking-notes" className="sr-only">Strategic notes</label>
        <textarea id="tracking-notes" value={notes} onChange={e => setNotes(e.target.value)}
          placeholder="Professional insights and observations..."
          rows={6}
          className="w-full bg-surface-1 border border-line p-8 text-ink-secondary text-[15px] outline-none focus:border-[#c5a059] resize-none transition-colors leading-relaxed font-medium"
        />
      </div>

      <button onClick={handleSave} disabled={saving}
        className={`w-full py-5 rounded-sm font-mono text-[11px] font-bold tracking-[3px] uppercase transition-all duration-300 shadow-md active:scale-[0.98] border border-transparent relative overflow-hidden
          ${saved ? 'bg-[#2b6777]/5 border-[#2b6777] text-info' : 'bg-ink text-ink-inverse hover:bg-[#c5a059]'}`}
      >
        {saving ? 'Syncing' : saved ? 'Record Updated' : 'Update Tracking'}
      </button>
    </div>
  )
}
