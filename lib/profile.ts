import { db } from '@/lib/db';
import { profiles, jobFeedback, learnedSignals } from '@/lib/db/schema';
import { eq, desc } from 'drizzle-orm';
import { Profile } from '@/types';

export async function getUserProfile(userId: string): Promise<{ profileText: string, profileData: Profile | null }> {
  const data = await db.query.profiles.findFirst({
    where: eq(profiles.id, userId)
  });

  if (!data) return {
    profileText: 'Professional with relevant industry experience',
    profileData: null
  }

  const profile = data as Profile

  const profileText = `
Name: ${profile.full_name || ''}
Current Role: ${profile.job_title || ''}
Company: ${profile.company || ''}
Education: ${profile.education || ''}
Skills: ${(profile.skills || []).join(', ')}
Experience: ${profile.experience || ''}
Projects: ${profile.projects || ''}
  `.trim()

  return { profileText, profileData: profile }
}

export async function getUserFeedbackContext(userId: string): Promise<string> {
  const feedback = await db.query.jobFeedback.findMany({
    where: eq(jobFeedback.user_id, userId),
    orderBy: [desc(jobFeedback.created_at)],
    limit: 20,
    with: {
      job: true
    }
  });

  if (!feedback?.length) return ''

  const skipped = feedback
    .filter((f) => f.action === 'skipped' && f.job)
    .map((f) => `- Skipped "${f.job!.title}" at ${f.job!.company}${f.reason ? ` because: ${f.reason}` : ''}`)
    .join('\n')

  const applied = feedback
    .filter((f) => f.action === 'applied' && f.job)
    .map((f) => `- Applied to "${f.job!.title}" at ${f.job!.company}${f.reason ? `, liked: ${f.reason}` : ''}`)
    .join('\n')

  // Saved from the phone app: wanted, but not applied to yet
  const saved = feedback
    .filter((f) => f.action === 'saved' && f.job)
    .map((f) => `- Saved "${f.job!.title}" at ${f.job!.company}`)
    .join('\n')

  return `
PAST BEHAVIOUR (use this to calibrate your score):
Jobs they applied to:
${applied || 'None yet'}
${saved ? `\nJobs they saved for later:\n${saved}\n` : ''}
Jobs they skipped:
${skipped || 'None yet'}
`.trim()
}

export async function getLearnedSignals(userId: string): Promise<string> {
  const signals = await db.query.learnedSignals.findMany({
    where: eq(learnedSignals.user_id, userId),
    orderBy: [desc(learnedSignals.weight)],
    limit: 20,
  });

  if (!signals?.length) return ''

  const positive = signals
    .filter((s) => s.outcome === 'positive')
    .map((s) => `- ${s.signal_type}: "${s.signal_value}" (strength: ${s.weight?.toFixed(1)})`)
    .join('\n')

  const negative = signals
    .filter((s) => s.outcome === 'negative')
    .map((s) => `- ${s.signal_type}: "${s.signal_value}" (strength: ${s.weight?.toFixed(1)})`)
    .join('\n')

  return `
LEARNED SIGNALS FROM PAST INTERVIEWS:
Signals that led to positive outcomes (weight them higher):
${positive || 'None yet'}

Signals that led to negative outcomes (weight them lower):
${negative || 'None yet'}
  `.trim()
}

// Pure matching helpers live in lib/matching.ts so they can be tested without the database.
export { detectSeniority, detectWorkStyle, calculateStackOverlap, extractStack, getCountryName } from '@/lib/matching'
