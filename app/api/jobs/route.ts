import { NextResponse } from 'next/server'
import { ensureLocalUser } from '@/lib/db/user'
import { runScan, SCAN_SCORING_BUDGET_MS } from '@/lib/scan'
import { takeDailyLimit } from '@/lib/usage'

// Vercel kills the function at this limit; scoring stops SCAN_SCORING_BUDGET_MS after the request
// starts, which leaves time to save the results.
export const maxDuration = 60

export async function GET() {
  const started = Date.now()
  let refund: (() => Promise<void>) | null = null
  try {
    const userId = await ensureLocalUser()
    const quota = await takeDailyLimit(userId, 'scan')
    if (!quota.allowed) {
      return NextResponse.json({ success: false, error: quota.message }, { status: 429 })
    }
    refund = quota.refund
    const result = await runScan(userId, { deadline: started + SCAN_SCORING_BUDGET_MS })
    if (!result.success) {
      // Cooldown or no results: nothing was scored, so it doesn't count toward today's scans
      await quota.refund()
      return NextResponse.json({ success: false, error: result.error }, { status: result.status })
    }
    return NextResponse.json(result)
  } catch (err: unknown) {
    // A scan that failed part way saved nothing useful, so it doesn't use up one of today's scans
    if (refund) await refund().catch(() => {})
    const message = err instanceof Error ? err.message : String(err)
    console.error('[scan] failed:', message)
    return NextResponse.json({ error: 'The scan failed. Please try again in a minute.', success: false }, { status: 500 })
  }
}
