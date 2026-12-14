import type { Metadata } from 'next'
import Link from 'next/link'
import { signInMethods } from '@/lib/auth-methods'

// Read PRIVACY_CONTACT_EMAIL on each request rather than freezing it at build time.
export const dynamic = 'force-dynamic'

export const metadata: Metadata = {
  title: 'Privacy | JobHunter',
  description: 'What JobHunter keeps about you, who it shares it with and how to have it deleted.',
}

const UPDATED = '12 December 2026'

function contactEmail(): string | null {
  const email = process.env.PRIVACY_CONTACT_EMAIL?.trim()
  return email && email.includes('@') ? email : null
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="space-y-3">
      <h2 className="font-syne text-xl font-bold text-ink">{title}</h2>
      <div className="space-y-3 text-sm text-ink-secondary leading-relaxed">{children}</div>
    </section>
  )
}

export default function PrivacyPage() {
  const email = contactEmail()
  const methods = signInMethods()
  const providers = [methods.google && 'Google', methods.github && 'GitHub'].filter(Boolean) as string[]
  const contact = email ? (
    <a href={`mailto:${email}`} className="underline text-ink">{email}</a>
  ) : (
    <span>the contact address that will be listed here</span>
  )

  return (
    <div className="min-h-screen bg-surface-2 text-ink font-sans px-6">
      <main className="max-w-2xl mx-auto py-16 space-y-10">
        <div className="space-y-3">
          <Link href="/" className="font-mono text-xs tracking-[3px] uppercase text-ink-muted hover:text-ink">
            &larr; JobHunter
          </Link>
          <h1 className="font-syne text-4xl font-bold tracking-tight">Privacy</h1>
          <p className="text-xs text-ink-muted">Last updated {UPDATED}</p>
          <p className="text-sm text-ink-secondary leading-relaxed">
            JobHunter is a personal project that scores developer jobs in South Africa against your CV. This page
            says what it keeps about you, who else sees it and how to have it deleted. It is written to follow
            South Africa&apos;s Protection of Personal Information Act (POPIA).
          </p>
        </div>

        <Section title="Who is responsible">
          <p>
            JobHunter is run by one person, its developer, who decides what happens to your information. You can
            reach them at {contact}.
          </p>
        </Section>

        <Section title="What JobHunter keeps">
          <ul className="list-disc pl-5 space-y-2">
            <li>
              <strong className="text-ink">Your CV details:</strong> what you upload or type in, such as your name,
              job title, education, skills, experience and projects. The CV file itself isn&apos;t kept, only the
              text taken from it.
            </li>
            <li>
              <strong className="text-ink">Your search settings:</strong> the roles you search for, your country and
              the company career pages you choose.
            </li>
            <li>
              <strong className="text-ink">Your job list:</strong> the jobs found for you, their scores, your notes,
              statuses, follow-up dates, cover letters and any interview details you add, including a recruiter&apos;s
              name and email if you type them in.
            </li>
            <li>
              <strong className="text-ink">Your account, if you sign in:</strong> the email address and password
              you choose
              {providers.length > 0 && <>, or your name, email address and profile picture from {providers.join(' or ')}</>}
              . Passwords are stored only as a scrambled hash, never as the password itself.
            </li>
            <li>
              <strong className="text-ink">Usage counts:</strong> how many scans, scores and cover letters you used
              today, so the daily limits work.
            </li>
          </ul>
          <p>
            As a guest, a cookie on your browser links you to your data for 30 days. When you sign in, your guest
            data moves to your account.
          </p>
        </Section>

        <Section title="Why">
          <p>
            Only to find and score jobs for you, track your applications, draft cover letters and, if you turn it
            on, email you a daily shortlist. JobHunter doesn&apos;t sell your information, show you ads or use it
            for anything else.
          </p>
        </Section>

        <Section title="Who else sees it">
          <p>JobHunter uses these services to work. Each gets only what it needs:</p>
          <ul className="list-disc pl-5 space-y-2">
            <li><strong className="text-ink">Vercel</strong> hosts the site and counts page visits without cookies.</li>
            <li><strong className="text-ink">Turso</strong> stores the database.</li>
            <li>
              <strong className="text-ink">Groq</strong> runs the AI that reads your CV, scores jobs and writes cover
              letters, so your CV details and job descriptions are sent to it.
            </li>
            <li>
              <strong className="text-ink">Adzuna and JSearch</strong> receive the job titles you search for, not
              your CV.
            </li>
            <li><strong className="text-ink">Resend</strong> sends the daily shortlist email to your address.</li>
            {providers.length > 0 && (
              <li><strong className="text-ink">{providers.join(' and ')}</strong> handle sign-in if you choose {providers.length > 1 ? 'them' : 'it'}.</li>
            )}
          </ul>
          <p>
            Some of these services are based outside South Africa, mostly in the United States, so your information
            may be stored or processed there.
          </p>
        </Section>

        <Section title="How long it's kept">
          <p>
            Your data stays until you ask for it to be deleted. Guest data that hasn&apos;t been used for a long time
            may be cleared without notice.
          </p>
        </Section>

        <Section title="Your rights">
          <p>
            You can ask to see what JobHunter holds about you, have it corrected or have all of it deleted. Most of
            it you can change yourself on your profile. For anything else, email {contact} and it will be handled
            within 30 days.
          </p>
          <p>
            If you&apos;re not happy with the answer, you can complain to the Information Regulator of South Africa
            at{' '}
            <a href="https://inforegulator.org.za" className="underline text-ink" rel="noreferrer" target="_blank">
              inforegulator.org.za
            </a>
            .
          </p>
        </Section>

        <Section title="Changes">
          <p>If this page changes in a way that matters, the date at the top changes too.</p>
        </Section>
      </main>
    </div>
  )
}
