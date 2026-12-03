import React from 'react'

export function StatusBadge({ status }: { status: string }) {
  const styles: Record<string, string> = {
    pending: 'bg-surface-3 text-ink-secondary border-line-strong',
    applied: 'bg-[#2b6777]/5 text-info border-[#2b6777]/20',
    interviewing: 'bg-[#bc243c]/5 text-danger border-[#bc243c]/20',
    skipped: 'bg-transparent text-ink-muted border-line',
    rejected: 'bg-ink text-ink-inverse border-transparent'
  }

  return (
    <span className={`text-[9px] px-3 py-1 border font-mono font-bold uppercase tracking-widest ${styles[status] || styles.pending}`}>
      {status}
    </span>
  )
}
