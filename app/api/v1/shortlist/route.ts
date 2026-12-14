import { withAccount, json, problem } from '@/lib/v1/http'
import { ensureShortlist, getShortlist } from '@/lib/shortlist'
import { jobSummary } from '@/lib/v1/queries'
import { isShortlistDate, shortlistDate } from '@/lib/v1/rules'

// Today's shortlist (topped up to 5 from matches not shown before), or an earlier day's with ?date=.
export function GET(request: Request) {
  return withAccount(request, async ({ userId }) => {
    const asked = new URL(request.url).searchParams.get('date')
    if (asked !== null && !isShortlistDate(asked)) return problem(400, 'bad_date', 'date must look like 2026-12-12.')

    const today = shortlistDate(new Date())
    const date = asked && asked !== today ? asked : await ensureShortlist(userId)
    const items = await getShortlist(userId, date)
    return json({
      date,
      is_today: date === today,
      items: items.map(job => ({ rank: job.rank, job: jobSummary(job) })),
    })
  })
}
