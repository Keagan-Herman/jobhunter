import { NextResponse } from 'next/server'
import { ensureLocalUser } from '@/lib/db/user'
import { runScan } from '@/lib/scan'
import { takeDailyLimit } from '@/lib/usage'

// Vercel kills the function at this limit; the scoring deadline in lib/scan.ts stays well under it.
export const maxDuration = 60

export async function GET() {
  try {
    const userId = await ensureLocalUser()
    const quota = await takeDailyLimit(userId, 'scan')
    if (!quota.allowed) {
      return NextResponse.json({ success: false, error: quota.message }, { status: 429 })
    }
    const result = await runScan(userId)
    if (!result.success) {
      // Cooldown or no results: nothing was scored, so it doesn't count toward today's scans
      await quota.refund()
      return NextResponse.json({ success: false, error: result.error }, { status: result.status })
    }
    return NextResponse.json(result)
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : String(err)
    return NextResponse.json({ error: message, success: false }, { status: 500 })
  }
}
