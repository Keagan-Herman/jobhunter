import { withAccount, json, problem, readJson } from '@/lib/v1/http'
import { registerDevice } from '@/lib/v1/queries'
import { parseDevice } from '@/lib/v1/rules'

// Registers this phone's Expo push token for the morning shortlist notification.
export function POST(request: Request) {
  return withAccount(request, async ({ userId }) => {
    const read = await readJson(request)
    if ('response' in read) return read.response
    const device = parseDevice(read.body)
    if ('error' in device) return problem(400, 'bad_request', device.error)
    await registerDevice(userId, device)
    return json({ registered: true })
  })
}
