import { NextResponse } from 'next/server'
import { authEnabled } from '@/lib/auth'
import { getSignedInAccount } from '@/lib/db/user'
import { initDb } from '@/lib/db'

// Who is using the app right now: lets the UI show "Sign in" or the account email.
export async function GET() {
  if (!authEnabled()) return NextResponse.json({ authEnabled: false, signedIn: false, email: null })
  await initDb()
  const account = await getSignedInAccount()
  return NextResponse.json({ authEnabled: true, signedIn: Boolean(account), email: account?.email ?? null })
}
