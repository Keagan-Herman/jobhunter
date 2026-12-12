import { NextResponse } from 'next/server'
import { authEnabled } from '@/lib/auth'
import { signInMethods } from '@/lib/auth-methods'
import { getSignedInAccount } from '@/lib/db/user'
import { initDb } from '@/lib/db'

// Who is using the app right now, and which sign-in buttons to show.
export async function GET() {
  if (!authEnabled()) {
    return NextResponse.json({ authEnabled: false, signedIn: false, email: null, methods: null })
  }
  await initDb()
  const account = await getSignedInAccount()
  return NextResponse.json({
    authEnabled: true,
    signedIn: Boolean(account),
    email: account?.email ?? null,
    methods: signInMethods(),
  })
}
