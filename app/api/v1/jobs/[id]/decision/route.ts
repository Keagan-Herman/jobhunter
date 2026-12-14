import { withAccount, json, problem, readJson } from '@/lib/v1/http'
import { findDecision, recordJobAction, undoDecision, type JobAction } from '@/lib/job-actions'
import { getOwnJob, jobSummary } from '@/lib/v1/queries'
import { parseDecision } from '@/lib/v1/rules'

const ACTION_FOR = { save: 'saved', skip: 'skipped', applied: 'applied', interviewing: 'interviewing' } as const satisfies Record<string, JobAction>

// Save, skip (with an optional reason), mark applied or interviewing, or undo an earlier save or skip.
// Every request carries a client_id: a repeat of one already received changes nothing, so the app can
// retry decisions made offline without counting them twice.
export function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  return withAccount(request, async ({ userId }) => {
    const { id } = await context.params
    const read = await readJson(request)
    if ('response' in read) return read.response
    const input = parseDecision(read.body)
    if ('error' in input) return problem(400, 'bad_request', input.error)

    const job = await getOwnJob(userId, id)
    if (!job) return problem(404, 'not_found', 'That job was not found.')

    if (input.action === 'undo') {
      const result = await undoDecision(userId, id, input.undoClientId)
      if (result === 'not_undoable') return problem(409, 'not_undoable', 'Only a save or a skip can be undone.')
      if (result === 'not_latest') return problem(409, 'not_latest', 'Something newer has happened to this job, so it was left as it is.')
      const fresh = await getOwnJob(userId, id)
      return json({ result, job: fresh ? jobSummary(fresh) : null })
    }

    // Saving or skipping would reset a job that is already being pursued, and an undo could not bring it back.
    if ((input.action === 'save' || input.action === 'skip') && (job.status === 'applied' || job.status === 'interviewing')) {
      return problem(409, 'in_progress', 'This job is already being pursued, so it was left as it is.')
    }

    const earlier = await findDecision(userId, input.clientId)
    if (earlier) {
      if (earlier.job_id !== id) return problem(409, 'client_id_reused', 'That client_id was already used for another job.')
      return json({ result: 'duplicate', job: jobSummary(job) })
    }

    try {
      await recordJobAction({ userId, job, action: ACTION_FOR[input.action], reason: input.reason, clientId: input.clientId })
    } catch (err) {
      // Two copies of the same request at once: the unique index lets only one in.
      if (await findDecision(userId, input.clientId)) {
        const fresh = await getOwnJob(userId, id)
        return json({ result: 'duplicate', job: fresh ? jobSummary(fresh) : null })
      }
      throw err
    }
    const fresh = await getOwnJob(userId, id)
    return json({ result: 'recorded', job: fresh ? jobSummary(fresh) : null })
  })
}
