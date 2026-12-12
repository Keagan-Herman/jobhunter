import { withAccount, json, problem, decodeParam } from '@/lib/v1/http'
import { removeDevice } from '@/lib/v1/queries'
import { isPushToken } from '@/lib/v1/rules'

// Stops pushes to this phone, on sign-out. Safe to repeat.
export function DELETE(request: Request, context: { params: Promise<{ token: string }> }) {
  return withAccount(request, async ({ userId }) => {
    const token = decodeParam((await context.params).token)
    if (!isPushToken(token)) return problem(400, 'bad_token', 'That is not an Expo push token.')
    return json({ removed: await removeDevice(userId, token) })
  })
}
