// Pure: builds the morning shortlist email. No imports, so it can be unit tested in isolation.

export interface DigestJob {
  title: string
  company: string
  location: string | null
  score: number | null
  score_reason: string | null
  missing_skills: string[] | null
  url: string | null
}

// An application that needs a nudge today, with the line to show (from lib/follow-up).
export interface DigestFollowUp {
  title: string
  company: string
  message: string
}

export function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

// Only http(s) links go into the email, so a listing cannot inject a javascript: or data: link.
function safeUrl(url: string | null): string | null {
  return url && /^https?:\/\//i.test(url) ? url : null
}

// SQLite's CURRENT_TIMESTAMP is "YYYY-MM-DD HH:MM:SS" (UTC). Comparing it with an ISO string fails on
// the same day because " " sorts before "T", so convert before comparing.
export function sqliteTimestamp(date: Date): string {
  return date.toISOString().replace('T', ' ').slice(0, 19)
}

export function digestSince(lastNotifiedAt: string | null | undefined, now: Date): string {
  const fallback = new Date(now.getTime() - 24 * 60 * 60 * 1000)
  const parsed = lastNotifiedAt ? new Date(lastNotifiedAt.includes('T') ? lastNotifiedAt : lastNotifiedAt.replace(' ', 'T') + 'Z') : fallback
  return sqliteTimestamp(Number.isNaN(parsed.getTime()) ? fallback : parsed)
}

export function digestSubject(matches: number, followUps: number): string {
  const due = `${followUps} follow-up${followUps === 1 ? '' : 's'} due`
  if (!matches) return `${due} today`
  const top = `Your top ${matches} new job match${matches === 1 ? '' : 'es'} today`
  return followUps ? `${top}, and ${due}` : top
}

export function buildDigest(input: { firstName: string; jobs: DigestJob[]; siteUrl: string; followUps?: DigestFollowUp[] }): { subject: string; html: string; text: string } {
  const { jobs, siteUrl } = input
  const followUps = input.followUps || []
  const firstName = escapeHtml(input.firstName || 'there')
  const subject = digestSubject(jobs.length, followUps.length)
  const dashboard = safeUrl(siteUrl) ? `${siteUrl.replace(/\/$/, '')}/dashboard` : null

  const rows = jobs.map(job => {
    const link = safeUrl(job.url)
    const title = escapeHtml(job.title)
    const gaps = (job.missing_skills || []).slice(0, 3).map(escapeHtml).join(', ')
    return `
      <tr><td style="padding:16px 0;border-bottom:1px solid #e2e2d9;">
        <div style="font-size:15px;font-weight:600;color:#1a1a17;">${link ? `<a href="${escapeHtml(link)}" style="color:#1a1a17;">${title}</a>` : title}</div>
        <div style="font-size:13px;color:#6b6b63;margin-top:2px;">${escapeHtml(job.company)}${job.location ? ` · ${escapeHtml(job.location)}` : ''}</div>
        <div style="font-size:13px;color:#2b6777;margin-top:6px;font-family:monospace;">${job.score === null ? 'Not scored' : `${job.score}% match`}</div>
        ${job.score_reason ? `<div style="font-size:13px;color:#3d3d38;margin-top:4px;">${escapeHtml(job.score_reason)}</div>` : ''}
        ${gaps ? `<div style="font-size:12px;color:#8a8a80;margin-top:4px;">Missing: ${gaps}</div>` : ''}
      </td></tr>`
  }).join('')

  const followUpRows = followUps.map(item => `
      <tr><td style="padding:10px 0;border-bottom:1px solid #e2e2d9;">
        <div style="font-size:14px;font-weight:600;color:#1a1a17;">${escapeHtml(item.title)} · ${escapeHtml(item.company)}</div>
        <div style="font-size:13px;color:#6b6b63;margin-top:2px;">${escapeHtml(item.message)}</div>
      </td></tr>`).join('')

  const intro = jobs.length
    ? `Hi ${firstName}, here are your best new matches from this morning's scan.`
    : `Hi ${firstName}, no new matches this morning, but some applications need a nudge.`

  const html = `
  <div style="font-family:-apple-system,Segoe UI,sans-serif;max-width:560px;margin:0 auto;padding:24px;background:#fafaf7;color:#1a1a17;">
    <h1 style="font-size:20px;margin:0 0 4px;">JobHunter</h1>
    <p style="font-size:14px;color:#6b6b63;margin:0 0 16px;">${intro}</p>
    ${rows ? `<table role="presentation" width="100%" cellpadding="0" cellspacing="0">${rows}</table>` : ''}
    ${followUpRows ? `<h2 style="font-size:15px;margin:24px 0 4px;">Follow-ups due</h2><table role="presentation" width="100%" cellpadding="0" cellspacing="0">${followUpRows}</table>` : ''}
    ${dashboard ? `<p style="margin-top:20px;"><a href="${escapeHtml(dashboard)}" style="color:#2b6777;font-weight:600;">Open your dashboard</a></p>` : ''}
    <p style="font-size:11px;color:#8a8a80;margin-top:24px;">You get this because daily email is on in your JobHunter profile.</p>
  </div>`

  const text = [
    jobs.length
      ? `Hi ${input.firstName || 'there'}, here are your best new matches from this morning's scan.`
      : `Hi ${input.firstName || 'there'}, no new matches this morning, but some applications need a nudge.`,
    '',
    ...jobs.map(job => `${job.score === null ? 'Not scored' : `${job.score}%`}  ${job.title} at ${job.company}${job.location ? ` (${job.location})` : ''}${job.url ? `\n     ${job.url}` : ''}`),
    ...(followUps.length ? ['', 'Follow-ups due:', ...followUps.map(item => `- ${item.title} at ${item.company}: ${item.message}`)] : []),
    '',
    dashboard ? `Dashboard: ${dashboard}` : ''
  ].join('\n').trim()

  return { subject, html, text }
}

// Until JobHunter has real logins, anyone on the demo could type someone else's address. Only addresses
// listed in DIGEST_EMAILS (comma separated) get mail.
export function isAllowedRecipient(email: string | null | undefined, allowList: string | undefined): boolean {
  if (!email) return false
  const allowed = (allowList || '').split(',').map(e => e.trim().toLowerCase()).filter(Boolean)
  return allowed.includes(email.trim().toLowerCase())
}
