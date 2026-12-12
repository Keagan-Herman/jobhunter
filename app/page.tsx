import Link from 'next/link'
import { authEnabled } from '@/lib/auth-enabled'

// Read the setting on each request rather than freezing it at build time.
export const dynamic = 'force-dynamic'

// Rendered on the server so link previews and search engines see the pitch, not an empty page.
const FEATURES = [
  {
    title: 'Scores that explain themselves',
    desc: 'Every job is scored against your CV with the skills you match, the ones you are missing and any dealbreakers. Jobs it could not score say so instead of guessing.',
  },
  {
    title: 'One list, no repeats',
    desc: 'Listings from Adzuna, JSearch and the Greenhouse and Lever career pages you choose, with the same role from two sites shown once.',
  },
  {
    title: 'Track every application',
    desc: 'Applied, interviewing or skipped, with follow-up dates, notes and a cover letter drafted for each role.',
  },
]

export default function LandingPage() {
  const accounts = authEnabled()

  return (
    <div className="min-h-screen bg-surface-2 text-ink font-sans relative overflow-hidden flex flex-col items-center justify-center px-6">
      <div className="absolute inset-0 z-0 pointer-events-none" aria-hidden="true">
        <div className="absolute inset-0 grid-overlay opacity-50" />
        <div className="absolute top-[-5%] left-[-10%] w-[50%] h-[50%] rounded-full bg-[#c5a059]/5 blur-[80px] animate-organic" />
        <div className="absolute bottom-[-10%] right-[-5%] w-[45%] h-[45%] rounded-full bg-[#2b6777]/5 blur-[100px] animate-organic" style={{ animationDelay: '3s' }} />
      </div>

      <main className="relative z-10 max-w-5xl w-full py-16 space-y-16">
        <div className="space-y-6 text-center animate-in fade-in slide-in-from-bottom-4 duration-1000">
          <h1 className="font-syne text-5xl sm:text-7xl font-bold tracking-tight text-ink leading-none">
            Job<span className="text-accent-ink italic">Hunter</span>
          </h1>
          <p className="font-syne text-2xl sm:text-3xl font-bold text-ink max-w-3xl mx-auto leading-snug">
            Developer jobs in South Africa, scored against your CV.
          </p>
          <p className="text-base text-ink-secondary max-w-2xl mx-auto leading-relaxed">
            Upload your CV once. JobHunter finds matching roles, tells you why each one fits and what you&apos;re missing, and keeps track of where you&apos;ve applied.
          </p>
        </div>

        <div className="flex flex-col sm:flex-row items-center justify-center gap-4">
          <Link href="/onboarding"
                className="px-10 py-4 bg-ink text-ink-inverse rounded-sm font-mono text-xs font-bold tracking-[3px] uppercase transition-all hover:bg-[#c5a059] active:scale-95 shadow-2xl">
            Try it without an account
          </Link>
          {accounts && (
            <Link href="/signin"
                  className="px-10 py-4 border border-line-strong bg-surface-1 rounded-sm font-mono text-xs font-bold tracking-[3px] uppercase text-ink-secondary hover:bg-surface-3 transition-all">
              Sign in
            </Link>
          )}
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-8">
          {FEATURES.map(feature => (
            <div key={feature.title} className="p-8 text-left bg-surface-1/50 border border-line">
              <div className="w-10 h-1 bg-[#c5a059]/40 mb-6" />
              <h2 className="font-syne text-lg font-bold text-ink mb-3">{feature.title}</h2>
              <p className="text-sm text-ink-secondary leading-relaxed">{feature.desc}</p>
            </div>
          ))}
        </div>

        <p className="text-center text-xs text-ink-muted max-w-xl mx-auto">
          {accounts
            ? 'As a guest, your data stays on this browser for 30 days. Sign in with your email to keep it and use it on any device.'
            : 'Your data stays on this browser for 30 days.'}
        </p>

        <p className="text-center text-xs">
          <Link href="/privacy" className="text-ink-muted underline hover:text-ink">Privacy</Link>
        </p>
      </main>
    </div>
  )
}
