import { NextResponse } from 'next/server'
import { ensureLocalUser } from '@/lib/db/user'
import { runScan } from '@/lib/scan'

// Vercel kills the function at this limit; the scoring deadline in lib/scan.ts stays well under it.
export const maxDuration = 60

export async function GET() {
  try {
    const userId = await ensureLocalUser()
    const result = await runScan(userId)
    if (!result.success) {
      return NextResponse.json({ success: false, error: result.error }, { status: result.status })
    }
    return NextResponse.json(result)
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : String(err)
    return NextResponse.json({ error: message, success: false }, { status: 500 })
  }
}
