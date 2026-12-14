import { track } from '@vercel/analytics'

// The three events that show whether JobHunter is used, not just visited. Vercel Web Analytics
// only records these on the hosted app once Web Analytics is turned on for the project.
export type AnalyticsEvent = 'signed_in' | 'scan_completed' | 'job_applied' | 'job_link_scored'

export function trackEvent(event: AnalyticsEvent, data?: Record<string, string | number | boolean>) {
  try {
    track(event, data)
  } catch {
    // Analytics must never break the app.
  }
}
