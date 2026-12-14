import { withAccount, json, problem, readJson } from '@/lib/v1/http'
import { deleteAccount } from '@/lib/v1/queries'
import { ACCOUNT_DELETE_CONFIRM as CONFIRM_PHRASE } from '@/lib/v1/rules'

// Deletes the account and all its data: profile, jobs, letters, feedback, phones and sign-ins.
// The body must be {"confirm": "delete my account"} so a stray request can never do it.

export function DELETE(request: Request) {
  return withAccount(request, async ({ userId, email }) => {
    const read = await readJson(request)
    if ('response' in read) return read.response
    const body = read.body as { confirm?: unknown } | null
    if (!body || body.confirm !== CONFIRM_PHRASE) {
      return problem(400, 'confirm_required', `Send {"confirm": "${CONFIRM_PHRASE}"} to delete the account.`)
    }
    await deleteAccount(userId, email)
    return json({ deleted: true })
  })
}
