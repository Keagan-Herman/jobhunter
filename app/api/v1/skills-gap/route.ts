import { withAccount, json } from '@/lib/v1/http'
import { skillsGap } from '@/lib/v1/queries'
import { parseDays } from '@/lib/v1/rules'

// The skills most often missing across recent good matches: ?days=1..30, default 7.
export function GET(request: Request) {
  return withAccount(request, async ({ userId }) => {
    const days = parseDays(new URL(request.url).searchParams.get('days'))
    return json(await skillsGap(userId, days))
  })
}
