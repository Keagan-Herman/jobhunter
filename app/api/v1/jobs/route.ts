import { withAccount, json, problem } from '@/lib/v1/http'
import { listPipeline } from '@/lib/v1/queries'
import { parseCursor, parsePipelineStatus, PIPELINE_STATUSES } from '@/lib/v1/rules'

// Pipeline lists: ?status=saved|applied|interviewing|closed|skipped&cursor=<from the last page>
export function GET(request: Request) {
  return withAccount(request, async ({ userId }) => {
    const params = new URL(request.url).searchParams
    const status = parsePipelineStatus(params.get('status'))
    if (!status) return problem(400, 'bad_status', `status must be one of ${PIPELINE_STATUSES.join(', ')}.`)
    return json(await listPipeline(userId, status, parseCursor(params.get('cursor'))))
  })
}
