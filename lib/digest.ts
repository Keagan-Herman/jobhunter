import { db } from '@/lib/db'
import { jobs, profiles } from '@/lib/db/schema'
import { and, eq, inArray, isNull } from 'drizzle-orm'
import { Resend } from 'resend'
import { buildDigest, isAllowedRecipient } from '@/lib/digest-email'
import { followUpsDue, followUpMessage } from '@/lib/follow-up'
import { ensureShortlist, getShortlist } from '@/lib/shortlist'
import { decisionOf } from '@/lib/v1/rules'

const FOLLOW_UPS_IN_DIGEST = 5

export type DigestOutcome = 'sent' | 'no_new_matches' | 'not_allowed' | 'off'

// Sends one user their top new matches since the last email. Returns what happened, for logging.
export interface DigestProfile {
  id: string
  email?: string | null
  full_name?: string | null
  email_notifications?: boolean | null
  last_notified_at?: string | null
}

export async function sendDigest(profile: DigestProfile): Promise<DigestOutcome> {
  if (!profile.email || profile.email_notifications === false) return 'off'
  if (!isAllowedRecipient(profile.email, process.env.DIGEST_EMAILS)) return 'not_allowed'

  const now = new Date()
  // Today's stored shortlist, so the email lists the same jobs as the phone app and its push.
  // Jobs already saved or skipped in the app before the email goes out are left out.
  const date = await ensureShortlist(profile.id, now)
  const matches = (await getShortlist(profile.id, date)).filter(job => decisionOf(job) === 'pending')

  // Open applications, to remind about the ones that need a follow-up today
  const openApplications = await db.query.jobs.findMany({
    where: and(eq(jobs.user_id, profile.id), inArray(jobs.status, ['applied', 'interviewing']), isNull(jobs.outcome)),
    columns: { id: true, title: true, company: true, status: true, outcome: true, applied_at: true, follow_up_date: true }
  })
  const followUps = followUpsDue(openApplications, now).slice(0, FOLLOW_UPS_IN_DIGEST)

  if (!matches.length && !followUps.length) return 'no_new_matches'

  const { subject, html, text } = buildDigest({
    firstName: profile.full_name?.split(' ')[0] || 'there',
    jobs: matches,
    followUps: followUps.map(item => ({ title: item.job.title, company: item.job.company, message: followUpMessage(item) })),
    siteUrl: process.env.NEXT_PUBLIC_SITE_URL || ''
  })

  const resend = new Resend(process.env.RESEND_API_KEY)
  const { error } = await resend.emails.send({
    from: process.env.RESEND_FROM || 'JobHunter <onboarding@resend.dev>',
    to: profile.email,
    subject,
    html,
    text
  })
  if (error) throw new Error(`Resend: ${error.message}`)

  await db.update(profiles)
    .set({ last_notified_at: now.toISOString() })
    .where(eq(profiles.id, profile.id))
  return 'sent'
}
