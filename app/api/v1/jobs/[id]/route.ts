import { withAccount, json, problem } from '@/lib/v1/http'
import { getJobWithLetter } from '@/lib/v1/queries'

// One job in full: score reason, gap, description and the latest cover letter.
export function GET(request: Request, context: { params: Promise<{ id: string }> }) {
  return withAccount(request, async ({ userId }) => {
    const { id } = await context.params
    const job = await getJobWithLetter(userId, id)
    if (!job) return problem(404, 'not_found', 'That job was not found.')
    return json({ job })
  })
}
