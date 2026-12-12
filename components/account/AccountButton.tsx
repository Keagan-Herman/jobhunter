'use client'

import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'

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
    fetch('/api/me').then(res => res.json()).then(setMe).catch(() => setMe(null))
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
