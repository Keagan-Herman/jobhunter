'use client'

import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import { trackEvent } from '@/lib/analytics'

type Stage = 'loading' | 'off' | 'email' | 'code'

async function readError(res: Response, fallback: string): Promise<string> {
  try {
    const data = await res.json() as { message?: string; error?: string }
    return data.message || data.error || fallback
  } catch {
    return fallback
  }
}

export default function SignInPage() {
  const router = useRouter()
  const [stage, setStage] = useState<Stage>('loading')
  const [email, setEmail] = useState('')
  const [code, setCode] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    fetch('/api/me')
      .then(res => res.json())
      .then((me: { authEnabled: boolean; signedIn: boolean }) => {
        if (me.signedIn) router.replace('/dashboard')
        else setStage(me.authEnabled ? 'email' : 'off')
      })
      .catch(() => setStage('email'))
  }, [router])

  const sendCode = async (e: React.FormEvent) => {
    e.preventDefault()
    setBusy(true)
    setError('')
    try {
      const res = await fetch('/api/auth/email-otp/send-verification-otp', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: email.trim(), type: 'sign-in' }),
      })
      if (!res.ok) throw new Error(await readError(res, 'Could not send a code. Check the email address and try again.'))
      setStage('code')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not send a code.')
    } finally {
      setBusy(false)
    }
  }

  const verifyCode = async (e: React.FormEvent) => {
    e.preventDefault()
    setBusy(true)
    setError('')
    try {
      const res = await fetch('/api/auth/sign-in/email-otp', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: email.trim(), otp: code.trim() }),
      })
      if (!res.ok) throw new Error(await readError(res, 'That code did not work. Check it or ask for a new one.'))
      trackEvent('signed_in')
      // The dashboard request moves any guest data on this browser into the account.
      router.push('/dashboard')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'That code did not work.')
    } finally {
      setBusy(false)
    }
  }

  const input = 'w-full px-4 py-3 rounded-sm border border-line bg-surface-1 text-ink font-sans text-sm focus:outline-none focus:border-[#c5a059]'
  const button = 'w-full px-6 py-3 rounded-sm bg-ink text-ink-inverse font-mono text-[11px] font-bold tracking-[2px] uppercase hover:bg-[#c5a059] transition-all disabled:opacity-50'

  return (
    <main className="min-h-screen bg-surface-2 text-ink flex items-center justify-center px-6">
      <div className="w-full max-w-sm space-y-8">
        <div className="space-y-2">
          <Link href="/" className="font-syne text-3xl font-bold tracking-tight">
            Job<span className="text-accent-ink italic">Hunter</span>
          </Link>
          <p className="text-sm text-ink-secondary">
            Sign in with a code sent to your email. No password. Anything you did as a guest on this browser moves into your account.
          </p>
        </div>

        {stage === 'loading' && <p className="text-sm text-ink-muted">Loading...</p>}

        {stage === 'off' && (
          <p className="text-sm text-ink-secondary">
            Sign-in isn&apos;t set up on this site yet. You can still <Link href="/onboarding" className="underline">try JobHunter as a guest</Link>.
          </p>
        )}

        {stage === 'email' && (
          <form onSubmit={sendCode} className="space-y-4">
            <label htmlFor="signin-email" className="block font-mono text-[11px] font-bold tracking-[2px] uppercase text-ink-secondary">Email</label>
            <input id="signin-email" type="email" required autoComplete="email" value={email}
                   onChange={e => setEmail(e.target.value)} className={input} placeholder="you@example.com" />
            <button type="submit" disabled={busy} className={button}>{busy ? 'Sending...' : 'Email me a code'}</button>
          </form>
        )}

        {stage === 'code' && (
          <form onSubmit={verifyCode} className="space-y-4">
            <label htmlFor="signin-code" className="block font-mono text-[11px] font-bold tracking-[2px] uppercase text-ink-secondary">Code sent to {email}</label>
            <input id="signin-code" inputMode="numeric" autoComplete="one-time-code" required maxLength={6} value={code}
                   onChange={e => setCode(e.target.value.replace(/\D/g, ''))} className={`${input} font-mono tracking-[6px] text-lg`} placeholder="123456" />
            <button type="submit" disabled={busy || code.length < 6} className={button}>{busy ? 'Checking...' : 'Sign in'}</button>
            <button type="button" onClick={() => { setStage('email'); setCode(''); setError('') }}
                    className="w-full text-xs text-ink-secondary underline">Use a different email or send a new code</button>
          </form>
        )}

        {error && <p role="alert" className="text-sm text-[#bc243c]">{error}</p>}
      </div>
    </main>
  )
}
