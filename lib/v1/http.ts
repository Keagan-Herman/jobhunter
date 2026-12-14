import { NextResponse } from 'next/server'
import { authEnabled } from '@/lib/auth'
import { initDb } from '@/lib/db'
import { accountFromHeaders, claimGuestProfile } from '@/lib/db/user'

// Shared plumbing for the phone app's API. Every /api/v1 route needs a signed-in account (the app sends
// its Better Auth session cookie in the Cookie header) and never falls back to a guest profile.

export interface V1Account { userId: string; email: string }

export function json(body: unknown, status = 200): NextResponse {
  return NextResponse.json(body, { status, headers: { 'Cache-Control': 'private, no-store' } })
}

export function problem(status: number, code: string, message: string): NextResponse {
  return json({ error: message, code }, status)
}

export async function withAccount(request: Request, handler: (account: V1Account) => Promise<Response>): Promise<Response> {
  try {
    if (!authEnabled()) return problem(503, 'accounts_off', 'Accounts are not set up on this server.')
    await initDb()
    const account = await accountFromHeaders(request.headers)
    if (!account) return problem(401, 'unauthenticated', 'Sign in again to continue.')
    // A new account (for example one made on the phone) gets an empty profile to fill in on the web.
    await claimGuestProfile(account, null)
    return await handler({ userId: account.id, email: account.email })
  } catch (err) {
    // Details stay in the server log; the app only needs to know to retry.
    console.error('[api/v1]', err)
    return problem(500, 'server_error', 'Something went wrong. Try again in a moment.')
  }
}

const MAX_BODY_BYTES = 32 * 1024

// Reads a JSON body. Only application/json is accepted, so a plain HTML form on another site can never
// post here with someone's cookie.
export async function readJson(request: Request): Promise<{ body: unknown } | { response: NextResponse }> {
  const type = request.headers.get('content-type') || ''
  if (!type.toLowerCase().startsWith('application/json')) {
    return { response: problem(415, 'json_only', 'Send the body as application/json.') }
  }
  const text = await request.text()
  if (text.length > MAX_BODY_BYTES) return { response: problem(413, 'too_large', 'The request body is too large.') }
  try {
    return { body: text ? JSON.parse(text) : {} }
  } catch {
    return { response: problem(400, 'bad_json', 'The request body is not valid JSON.') }
  }
}

// Route params arrive URL-encoded in some cases; decode once, and treat broken encoding as not found.
export function decodeParam(value: string): string | null {
  try {
    return decodeURIComponent(value)
  } catch {
    return null
  }
}
