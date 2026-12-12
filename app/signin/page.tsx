'use client'

import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import { trackEvent } from '@/lib/analytics'
import { PENDING_SIGNIN_KEY } from '@/components/account/AccountButton'

type Stage = 'loading' | 'off' | 'choose' | 'code'
type Provider = 'google' | 'github'

interface Methods {
  google: boolean
  github: boolean
  emailCode: boolean
}

async function readError(res: Response, fallback: string): Promise<string> {
  try {
    const data = await res.json() as { message?: string; error?: string }
    return data.message || data.error || fallback
  } catch {
    return fallback
  }
}

// Better Auth sends people back here with ?error=... when Google or GitHub sign-in fails.
function errorFromUrl(): string {
  const code = new URLSearchParams(window.location.search).get('error')
  if (!code) return ''
  if (code === 'access_denied') return 'Sign-in was cancelled.'
  if (code === 'email_not_found') return 'That account has no email address JobHunter can use. Try another way to sign in.'
  if (code === 'email_not_verified' || code === 'unable_to_link_account') {
    return 'You already have a JobHunter account with that email. Sign in the way you did before.'
  }
  return 'Sign-in did not work. Please try again.'
}

export default function SignInPage() {
  const router = useRouter()
  const [stage, setStage] = useState<Stage>('loading')
  const [methods, setMethods] = useState<Methods>({ google: false, github: false, emailCode: false })
  const [email, setEmail] = useState('')
  const [code, setCode] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    setError(errorFromUrl())
    fetch('/api/me')
      .then(res => res.json())
      .then((me: { authEnabled: boolean; signedIn: boolean; methods: Methods | null }) => {
        if (me.signedIn) return router.replace('/dashboard')
        const m = me.methods ?? { google: false, github: false, emailCode: false }
        setMethods(m)
        setStage(me.authEnabled && (m.google || m.github || m.emailCode) ? 'choose' : 'off')
      })
      .catch(() => setStage('off'))
  }, [router])

  const signInWith = async (provider: Provider) => {
    setBusy(true)
    setError('')
    try {
      const res = await fetch('/api/auth/sign-in/social', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        // The dashboard request moves any guest data on this browser into the account.
        body: JSON.stringify({ provider, callbackURL: '/dashboard', errorCallbackURL: '/signin' }),
      })
      if (!res.ok) throw new Error(await readError(res, 'Could not start sign-in. Please try again.'))
      const { url } = await res.json() as { url?: string }
      if (!url) throw new Error('Could not start sign-in. Please try again.')
      sessionStorage.setItem(PENDING_SIGNIN_KEY, provider)
      window.location.href = url
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not start sign-in.')
      setBusy(false)
    }
  }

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
      trackEvent('signed_in', { method: 'email' })
      router.push('/dashboard')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'That code did not work.')
    } finally {
      setBusy(false)
    }
  }

  const input = 'w-full px-4 py-3 rounded-sm border border-line bg-surface-1 text-ink font-sans text-sm focus:outline-none focus:border-[#c5a059]'
  const button = 'w-full px-6 py-3 rounded-sm bg-ink text-ink-inverse font-mono text-[11px] font-bold tracking-[2px] uppercase hover:bg-[#c5a059] transition-all disabled:opacity-50'
  const providerButton = 'w-full px-6 py-3 rounded-sm border border-line bg-surface-1 text-ink font-mono text-[11px] font-bold tracking-[2px] uppercase hover:bg-surface-2 transition-all disabled:opacity-50'

  return (
    <main className="min-h-screen bg-surface-2 text-ink flex items-center justify-center px-6">
      <div className="w-full max-w-sm space-y-8">
        <div className="space-y-2">
          <Link href="/" className="font-syne text-3xl font-bold tracking-tight">
            Job<span className="text-accent-ink italic">Hunter</span>
          </Link>
          <p className="text-sm text-ink-secondary">
            Sign in to keep your jobs and use them on any device. Anything you did as a guest on this browser moves into your account.
          </p>
        </div>

        {stage === 'loading' && <p className="text-sm text-ink-muted">Loading...</p>}

        {stage === 'off' && (
          <p className="text-sm text-ink-secondary">
            Sign-in isn&apos;t set up on this site yet. You can still <Link href="/onboarding" className="underline">try JobHunter as a guest</Link>.
          </p>
        )}

        {stage === 'choose' && (
          <div className="space-y-4">
            {methods.google && (
              <button type="button" disabled={busy} onClick={() => signInWith('google')} className={providerButton}>
                Continue with Google
              </button>
            )}
            {methods.github && (
              <button type="button" disabled={busy} onClick={() => signInWith('github')} className={providerButton}>
                Continue with GitHub
              </button>
            )}
            {methods.emailCode && (
              <form onSubmit={sendCode} className="space-y-4 pt-2">
                <label htmlFor="signin-email" className="block font-mono text-[11px] font-bold tracking-[2px] uppercase text-ink-secondary">
                  {methods.google || methods.github ? 'Or get a code by email' : 'Email'}
                </label>
                <input id="signin-email" type="email" required autoComplete="email" value={email}
                       onChange={e => setEmail(e.target.value)} className={input} placeholder="you@example.com" />
                <button type="submit" disabled={busy} className={button}>{busy ? 'Sending...' : 'Email me a code'}</button>
              </form>
            )}
          </div>
        )}

        {stage === 'code' && (
          <form onSubmit={verifyCode} className="space-y-4">
            <label htmlFor="signin-code" className="block font-mono text-[11px] font-bold tracking-[2px] uppercase text-ink-secondary">Code sent to {email}</label>
            <input id="signin-code" inputMode="numeric" autoComplete="one-time-code" required maxLength={6} value={code}
                   onChange={e => setCode(e.target.value.replace(/\D/g, ''))} className={`${input} font-mono tracking-[6px] text-lg`} placeholder="123456" />
            <button type="submit" disabled={busy || code.length < 6} className={button}>{busy ? 'Checking...' : 'Sign in'}</button>
            <button type="button" onClick={() => { setStage('choose'); setCode(''); setError('') }}
                    className="w-full text-xs text-ink-secondary underline">Use a different email or send a new code</button>
          </form>
        )}

        {error && <p role="alert" className="text-sm text-[#bc243c]">{error}</p>}
      </div>
    </main>
  )
}
