import { db } from '@/lib/db';
import { jobs } from '@/lib/db/schema';
import { eq, and } from 'drizzle-orm';
import type { ScoreResult } from '@/lib/score-result';

export const scoreCache = {
  async get(userId: string, externalId: string): Promise<ScoreResult | null> {
    const data = await db.query.jobs.findFirst({
      where: and(
        eq(jobs.external_id, externalId),
        eq(jobs.user_id, userId),
        eq(jobs.score_is_fallback, false)
      ),
      columns: {
        score: true,
        score_reason: true,
        stack: true,
        score_is_fallback: true,
        culture_fit: true,
        interview_prep: true,
        matched_skills: true,
        missing_skills: true,
        dealbreakers: true
      }
    });

    if (data && data.score !== null && data.score_reason !== null && data.stack !== null) {
        return {
            score: data.score,
            reason: data.score_reason,
            stack: data.stack,
            score_is_fallback: !!data.score_is_fallback,
            culture_fit: data.culture_fit ?? undefined,
            interview_prep: data.interview_prep ?? undefined,
            matched_skills: data.matched_skills ?? [],
            missing_skills: data.missing_skills ?? [],
            dealbreakers: data.dealbreakers ?? []
        }
    }
    return null
  },

  async set() {
    // In our case, the score is already being saved to the jobs table during the scan loop.
  }
}
