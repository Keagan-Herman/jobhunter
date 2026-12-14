import { timingSafeEqual } from 'node:crypto'

// Vercel Cron sends "Authorization: Bearer <CRON_SECRET>". For a manual run, send the same header.
// A ?secret= query is not accepted: URLs end up in logs and browser history.
// With no CRON_SECRET set, nothing is authorised, so the routes cannot be triggered by anyone.
export function isCronAuthorised(request: Request): boolean {
  const secret = process.env.CRON_SECRET
  if (!secret) return false
  const expected = Buffer.from(`Bearer ${secret}`)
  const given = Buffer.from(request.headers.get('authorization') ?? '')
  return given.length === expected.length && timingSafeEqual(given, expected)
}
