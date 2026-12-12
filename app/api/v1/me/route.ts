import { withAccount, json } from '@/lib/v1/http'
import { getMe } from '@/lib/v1/queries'

// The signed-in account, whether its profile is ready for the app (skills and search terms set on
// the web), and the app's settings.
export function GET(request: Request) {
  return withAccount(request, async ({ userId, email }) => json(await getMe(userId, email)))
}
