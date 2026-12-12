'use client'
import { useState, useEffect, useRef } from 'react'
import { Job } from '@/types'

// Score a job the user found themselves: paste its link, or its description for sites that block
// reading (LinkedIn, Indeed and others).
export function ScoreLinkModal({
  onClose,
  onScored,
}: {
  onClose: () => void
  onScored: (job: Job, existing: boolean) => void
}) {
  const [mode, setMode] = useState<'link' | 'paste'>('link')
  const [url, setUrl] = useState('')
  const [title, setTitle] = useState('')
  const [company, setCompany] = useState('')
  const [description, setDescription] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const firstFieldRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    firstFieldRef.current?.focus()
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [onClose, mode])

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    setBusy(true)
    setError(null)
    try {
      const body = mode === 'link' ? { url } : { description, title, company, url: url || undefined }
      const res = await fetch('/api/score-link', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(35_000),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok || !data.success || !data.job) {
        setError(data.error || 'Couldn\'t score that job')
        if (res.status === 422) setMode('paste')
        return
      }
      onScored(data.job as Job, Boolean(data.existing))
    } catch (err) {
      setError(err instanceof DOMException ? 'That took too long. Try pasting the description instead.' : 'Couldn\'t score that job')
    } finally {
      setBusy(false)
    }
  }

  const fieldClass = 'w-full bg-surface-1 border border-line rounded-sm px-3 py-2 text-sm text-ink placeholder:text-ink-muted outline-none focus:border-[#c5a059]'
  const canSubmit = mode === 'link' ? url.trim().length > 0 : description.trim().length >= 100

  return (
    <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4" onClick={onClose}>
      <div role="dialog" aria-modal="true" aria-labelledby="score-link-title"
           className="w-full max-w-lg bg-surface-2 border border-line rounded-sm p-6 space-y-5 shadow-xl"
           onClick={e => e.stopPropagation()}>
        <div className="flex items-center justify-between">
          <h2 id="score-link-title" className="font-syne font-bold text-xl text-ink">Score a job</h2>
          <button onClick={onClose} aria-label="Close" className="text-ink-muted hover:text-ink text-xl leading-none">×</button>
        </div>

        <div role="tablist" className="flex gap-4 border-b border-line">
          {(['link', 'paste'] as const).map(m => (
            <button key={m} role="tab" aria-selected={mode === m} onClick={() => { setMode(m); setError(null) }}
                    className={'pb-2 text-[12px] font-medium uppercase tracking-[0.5px] ' + (mode === m ? 'text-ink border-b-2 border-[#c5a059]' : 'text-ink-muted')}>
              {m === 'link' ? 'Link' : 'Paste description'}
            </button>
          ))}
        </div>

        <form onSubmit={submit} className="space-y-4">
          {mode === 'link' ? (
            <>
              <input ref={firstFieldRef} type="url" required placeholder="https://..." value={url}
                     onChange={e => setUrl(e.target.value)} aria-label="Job link" className={fieldClass} />
              <p className="text-xs text-ink-muted">Works best with company career pages, Greenhouse and Lever. For LinkedIn or Indeed, paste the description.</p>
            </>
          ) : (
            <>
              <div className="grid grid-cols-2 gap-3">
                <input ref={firstFieldRef} placeholder="Job title" value={title} onChange={e => setTitle(e.target.value)} aria-label="Job title" className={fieldClass} />
                <input placeholder="Company" value={company} onChange={e => setCompany(e.target.value)} aria-label="Company" className={fieldClass} />
              </div>
              <textarea placeholder="Paste the full job description" value={description} rows={8}
                        onChange={e => setDescription(e.target.value)} aria-label="Job description" className={fieldClass} />
              <input type="url" placeholder="Link to the listing (optional)" value={url}
                     onChange={e => setUrl(e.target.value)} aria-label="Job link (optional)" className={fieldClass} />
            </>
          )}

          {error && <p role="alert" className="text-sm text-danger">{error}</p>}

          <div className="flex justify-end gap-3">
            <button type="button" onClick={onClose}
                    className="px-5 py-2.5 rounded-sm border border-line text-ink-secondary font-mono text-[11px] font-bold uppercase tracking-[1px]">
              Cancel
            </button>
            <button type="submit" disabled={busy || !canSubmit}
                    className="px-5 py-2.5 rounded-sm bg-ink text-ink-inverse font-mono text-[11px] font-bold uppercase tracking-[1px] hover:bg-[#c5a059] disabled:opacity-50">
              {busy ? 'Scoring...' : 'Score it'}
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}
