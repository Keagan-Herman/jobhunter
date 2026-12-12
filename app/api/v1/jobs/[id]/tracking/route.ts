import { and, eq } from 'drizzle-orm'
import { db } from '@/lib/db'
import { jobs } from '@/lib/db/schema'
import { withAccount, json, problem, readJson } from '@/lib/v1/http'
import { getJobWithLetter, getOwnJob } from '@/lib/v1/queries'
import { parseTracking } from '@/lib/v1/rules'

// Notes, follow-up date, interview date and contact details. Only these fields can change here.
export function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  return withAccount(request, async ({ userId }) => {
    const { id } = await context.params
    const read = await readJson(request)
    if ('response' in read) return read.response
    const update = parseTracking(read.body)
    if ('error' in update) return problem(400, 'bad_request', update.error)

    if (!(await getOwnJob(userId, id))) return problem(404, 'not_found', 'That job was not found.')
    await db.update(jobs)
      .set({ ...update, updated_at: new Date().toISOString() })
      .where(and(eq(jobs.id, id), eq(jobs.user_id, userId)))
    return json({ job: await getJobWithLetter(userId, id) })
  })
}
