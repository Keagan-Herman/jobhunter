import { ImageResponse } from 'next/og'

export const alt = 'JobHunter: developer jobs in South Africa, scored against your CV'
export const size = { width: 1200, height: 630 }
export const contentType = 'image/png'

// The preview shown when a JobHunter link is shared on LinkedIn, WhatsApp or Slack.
export default function OpengraphImage() {
  return new ImageResponse(
    (
      <div style={{ width: '100%', height: '100%', display: 'flex', flexDirection: 'column', justifyContent: 'center', padding: 80, background: '#f4f3ee', color: '#1a1a17' }}>
        <div style={{ display: 'flex', fontSize: 96, fontWeight: 700, letterSpacing: -2 }}>
          Job<span style={{ color: '#2b6777', fontStyle: 'italic' }}>Hunter</span>
        </div>
        <div style={{ display: 'flex', fontSize: 48, fontWeight: 600, marginTop: 24, maxWidth: 950 }}>
          Developer jobs in South Africa, scored against your CV.
        </div>
        <div style={{ display: 'flex', gap: 24, marginTop: 48, fontSize: 28, color: '#4a4a44' }}>
          <span>Matched and missing skills</span>
          <span style={{ color: '#c5a059' }}>•</span>
          <span>No duplicate listings</span>
          <span style={{ color: '#c5a059' }}>•</span>
          <span>Application tracking</span>
        </div>
      </div>
    ),
    size
  )
}
