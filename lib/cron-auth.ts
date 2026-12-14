// Vercel Cron sends "Authorization: Bearer <CRON_SECRET>". The ?secret= form is kept for manual runs.
// With no CRON_SECRET set, nothing is authorised, so the routes cannot be triggered by anyone.
export function isCronAuthorised(request: Request): boolean {
  const secret = process.env.CRON_SECRET
  if (!secret) return false
  const header = request.headers.get('authorization')
  const query = new URL(request.url).searchParams.get('secret')
  return header === `Bearer ${secret}` || query === secret
}
