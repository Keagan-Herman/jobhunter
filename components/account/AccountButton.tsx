'use client'

import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { trackEvent } from '@/lib/analytics'

// Set by the sign-in page before it hands off to Google or GitHub, so the sign-in is counted
// once the person lands back here signed in.
export const PENDING_SIGNIN_KEY = 'jh_pending_signin'

interface Me {
  authEnabled: boolean
  signedIn: boolean
  email: string | null
}

// Dashboard header: the account email with Sign out, or a nudge for guests to sign in.
export function AccountButton() {
  const router = useRouter()
  const [me, setMe] = useState<Me | null>(null)

  useEffect(() => {
    fetch('/api/me')
      .then(res => res.json())
      .then((data: Me) => {
        setMe(data)
        const pending = sessionStorage.getItem(PENDING_SIGNIN_KEY)
        if (pending) {
          sessionStorage.removeItem(PENDING_SIGNIN_KEY)
          if (data.signedIn) trackEvent('signed_in', { method: pending })
        }
      })
      .catch(() => setMe(null))
  }, [])

  if (!me?.authEnabled) return null

  const style = 'px-6 py-3 rounded-sm border border-line bg-surface-1 text-ink-secondary font-mono text-[11px] font-bold tracking-[1px] hover:bg-surface-2 transition-all active:scale-95'

  if (!me.signedIn) {
    return <button onClick={() => router.push('/signin')} className={style}>Sign in to keep your data</button>
  }

  const signOut = async () => {
    await fetch('/api/auth/sign-out', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' })
    router.push('/')
  }

  return (
    <div className="flex items-center gap-3">
      <span className="hidden md:inline text-xs text-ink-secondary truncate max-w-[180px]" title={me.email ?? ''}>{me.email}</span>
      <button onClick={signOut} className={style}>Sign out</button>
    </div>
  )
}
