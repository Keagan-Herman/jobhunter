import { withAccount, json, problem, readJson } from '@/lib/v1/http'
import { getMe, updateSettings } from '@/lib/v1/queries'
import { parseSettings } from '@/lib/v1/rules'

// Push on or off, the shortlist's minimum score, and the daily email on or off.
export function PATCH(request: Request) {
  return withAccount(request, async ({ userId, email }) => {
    const read = await readJson(request)
    if ('response' in read) return read.response
    const update = parseSettings(read.body)
    if ('error' in update) return problem(400, 'bad_request', update.error)
    await updateSettings(userId, update)
    return json({ settings: (await getMe(userId, email)).settings })
  })
}
