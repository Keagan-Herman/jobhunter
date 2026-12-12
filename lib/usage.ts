import { client, db } from '@/lib/db'
import { profiles } from '@/lib/db/schema'
import { eq } from 'drizzle-orm'
import {
  limitsFor, limitsActive, isUnlimited, usageDay, limitMessage, SITE_SUBJECT, type UsageKind,
} from '@/lib/usage-limits'

export type { UsageKind } from '@/lib/usage-limits'

export type UsageCheck = { allowed: true; refund: () => Promise<void> } | { allowed: false; message: string }

// Adds one to the count if it is still under the limit, in a single statement so two requests at once
// can't both slip past. Returns false when the limit is already reached.
async function take(subject: string, kind: UsageKind, day: string, limit: number): Promise<boolean> {
  if (limit <= 0) return false
  const result = await client.execute({
    sql: `INSERT INTO usage_counts (subject, day, kind, count) VALUES (?, ?, ?, 1)
          ON CONFLICT (subject, day, kind) DO UPDATE SET count = count + 1 WHERE usage_counts.count < ?
          RETURNING count`,
    args: [subject, day, kind, limit],
  })
  return result.rows.length > 0
}

async function giveBack(subject: string, kind: UsageKind, day: string): Promise<void> {
  await client.execute({
    sql: 'UPDATE usage_counts SET count = count - 1 WHERE subject = ? AND day = ? AND kind = ? AND count > 0',
    args: [subject, day, kind],
  })
}

// Call after ensureLocalUser() (which creates the tables). When allowed, call refund() if the work
// didn't happen after all (for example the scan cooldown stopped it), so it doesn't count.
export async function takeDailyLimit(userId: string, kind: UsageKind): Promise<UsageCheck> {
  const env = process.env
  const noop = async () => {}
  if (!limitsActive(env)) return { allowed: true, refund: noop }

  const { perUser, site } = limitsFor(kind, env)
  const day = usageDay()
  const profile = await db.query.profiles.findFirst({ where: eq(profiles.id, userId), columns: { email: true } })
  const countUser = !isUnlimited(profile?.email, env)

  if (countUser && !(await take(userId, kind, day, perUser))) {
    return { allowed: false, message: limitMessage(kind, 'user', perUser) }
  }
  if (!(await take(SITE_SUBJECT, kind, day, site))) {
    if (countUser) await giveBack(userId, kind, day)
    return { allowed: false, message: limitMessage(kind, 'site', site) }
  }

  return {
    allowed: true,
    refund: async () => {
      if (countUser) await giveBack(userId, kind, day)
      await giveBack(SITE_SUBJECT, kind, day)
    },
  }
}
