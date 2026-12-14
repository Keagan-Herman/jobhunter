import { createClient } from '@libsql/client';
import { drizzle } from 'drizzle-orm/libsql';
import * as schema from './schema';
import path from 'path';
import fs from 'fs';
import os from 'os';
import { pathToFileURL } from 'url';

// Hosted demo: TURSO_DATABASE_URL points every Vercel instance at one shared database. Without it each
// instance only has its own private /tmp (the only writable path there), so data written by one request
// is invisible to the next. Local use keeps the file at data/jobhunter.sqlite.
function resolveDatabaseUrl(): string {
  if (process.env.TURSO_DATABASE_URL) return process.env.TURSO_DATABASE_URL;

  const dataDir = process.env.VERCEL ? os.tmpdir() : path.join(process.cwd(), 'data');
  fs.mkdirSync(dataDir, { recursive: true });
  return pathToFileURL(path.join(dataDir, 'jobhunter.sqlite')).href;
}

export const client = createClient({
  url: resolveDatabaseUrl(),
  authToken: process.env.TURSO_AUTH_TOKEN,
});
export const db = drizzle(client, { schema });

// Auto-initialize tables (simplified for personal use)
const SCHEMA_STATEMENTS = `
    CREATE TABLE IF NOT EXISTS profiles (
      id TEXT PRIMARY KEY,
      email TEXT,
      full_name TEXT,
      job_title TEXT,
      company TEXT,
      education TEXT,
      skills TEXT,
      experience TEXT,
      projects TEXT,
      country TEXT DEFAULT 'za',
      remote_only INTEGER DEFAULT 0,
      salary_min INTEGER,
      search_terms TEXT,
      cover_letter_tone TEXT DEFAULT 'professional',
      cover_letter_length TEXT DEFAULT 'short',
      career_context TEXT DEFAULT 'experienced',
      email_notifications INTEGER DEFAULT 1,
      last_notified_at TEXT,
      last_scan_at TEXT,
      career_boards TEXT,
      push_enabled INTEGER DEFAULT 1,
      shortlist_min_score INTEGER DEFAULT 60,
      created_at TEXT DEFAULT CURRENT_TIMESTAMP,
      updated_at TEXT DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS jobs (
      id TEXT PRIMARY KEY,
      user_id TEXT REFERENCES profiles(id) ON DELETE CASCADE,
      external_id TEXT NOT NULL,
      title TEXT NOT NULL,
      company TEXT NOT NULL,
      location TEXT,
      description TEXT,
      salary_min INTEGER,
      salary_max INTEGER,
      url TEXT,
      stack TEXT,
      score INTEGER,
      score_reason TEXT,
      score_is_fallback INTEGER DEFAULT 0,
      status TEXT DEFAULT 'pending',
      source TEXT,
      seniority TEXT,
      work_style TEXT,
      stack_overlap INTEGER,
      notes TEXT,
      interview_date TEXT,
      contact_name TEXT,
      contact_email TEXT,
      offer_amount REAL,
      follow_up_date TEXT,
      culture_fit TEXT,
      interview_prep TEXT,
      matched_skills TEXT,
      missing_skills TEXT,
      dealbreakers TEXT,
      salary_currency TEXT,
      salary_period TEXT,
      description_is_snippet INTEGER,
      outcome TEXT,
      applied_at TEXT,
      saved_at TEXT,
      decided_at TEXT,
      created_at TEXT DEFAULT CURRENT_TIMESTAMP,
      updated_at TEXT DEFAULT CURRENT_TIMESTAMP,
      UNIQUE(user_id, external_id)
    );

    CREATE TABLE IF NOT EXISTS job_feedback (
      id TEXT PRIMARY KEY,
      user_id TEXT REFERENCES profiles(id) ON DELETE CASCADE,
      job_id TEXT REFERENCES jobs(id) ON DELETE CASCADE,
      action TEXT NOT NULL,
      reason TEXT,
      client_id TEXT,
      created_at TEXT DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS cover_letters (
      id TEXT PRIMARY KEY,
      user_id TEXT REFERENCES profiles(id) ON DELETE CASCADE,
      job_id TEXT REFERENCES jobs(id) ON DELETE CASCADE,
      content TEXT NOT NULL,
      version INTEGER DEFAULT 1,
      outcome TEXT,
      created_at TEXT DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS cover_letter_patterns (
      id TEXT PRIMARY KEY,
      user_id TEXT REFERENCES profiles(id) ON DELETE CASCADE,
      pattern TEXT NOT NULL,
      outcome TEXT NOT NULL,
      job_title TEXT,
      company TEXT,
      created_at TEXT DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS learned_signals (
      id TEXT PRIMARY KEY,
      user_id TEXT REFERENCES profiles(id) ON DELETE CASCADE,
      signal_type TEXT NOT NULL,
      signal_value TEXT NOT NULL,
      weight REAL DEFAULT 1.0,
      outcome TEXT NOT NULL,
      created_at TEXT DEFAULT CURRENT_TIMESTAMP,
      updated_at TEXT DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS scan_logs (
      id TEXT PRIMARY KEY,
      jobs_found INTEGER,
      jobs_new INTEGER,
      jobs_scored INTEGER,
      status TEXT,
      created_at TEXT DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS interview_outcomes (
      id TEXT PRIMARY KEY,
      user_id TEXT REFERENCES profiles(id) ON DELETE CASCADE,
      job_id TEXT REFERENCES jobs(id) ON DELETE CASCADE,
      outcome TEXT NOT NULL,
      interview_round INTEGER DEFAULT 1,
      feedback TEXT,
      created_at TEXT DEFAULT CURRENT_TIMESTAMP
    );

    -- Accounts (Better Auth, see lib/auth.ts). Dates are milliseconds since 1970.
    CREATE TABLE IF NOT EXISTS auth_user (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      email TEXT NOT NULL UNIQUE,
      email_verified INTEGER NOT NULL DEFAULT 0,
      image TEXT,
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS auth_session (
      id TEXT PRIMARY KEY,
      expires_at INTEGER NOT NULL,
      token TEXT NOT NULL UNIQUE,
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL,
      ip_address TEXT,
      user_agent TEXT,
      user_id TEXT NOT NULL REFERENCES auth_user(id) ON DELETE CASCADE
    );

    CREATE INDEX IF NOT EXISTS auth_session_user_idx ON auth_session(user_id);

    CREATE TABLE IF NOT EXISTS auth_account (
      id TEXT PRIMARY KEY,
      account_id TEXT NOT NULL,
      provider_id TEXT NOT NULL,
      user_id TEXT NOT NULL REFERENCES auth_user(id) ON DELETE CASCADE,
      access_token TEXT,
      refresh_token TEXT,
      id_token TEXT,
      access_token_expires_at INTEGER,
      refresh_token_expires_at INTEGER,
      scope TEXT,
      password TEXT,
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL
    );

    CREATE INDEX IF NOT EXISTS auth_account_user_idx ON auth_account(user_id);

    CREATE TABLE IF NOT EXISTS auth_verification (
      id TEXT PRIMARY KEY,
      identifier TEXT NOT NULL,
      value TEXT NOT NULL,
      expires_at INTEGER NOT NULL,
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL
    );

    CREATE INDEX IF NOT EXISTS auth_verification_identifier_idx ON auth_verification(identifier);

    CREATE TABLE IF NOT EXISTS auth_rate_limit (
      id TEXT PRIMARY KEY,
      key TEXT NOT NULL UNIQUE,
      count INTEGER NOT NULL,
      last_request INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS usage_counts (
      subject TEXT NOT NULL,
      day TEXT NOT NULL,
      kind TEXT NOT NULL,
      count INTEGER NOT NULL DEFAULT 0,
      PRIMARY KEY (subject, day, kind)
    );

    CREATE TABLE IF NOT EXISTS shortlist_items (
      user_id TEXT NOT NULL,
      job_id TEXT NOT NULL,
      shortlist_date TEXT NOT NULL,
      rank INTEGER NOT NULL,
      created_at TEXT DEFAULT CURRENT_TIMESTAMP,
      PRIMARY KEY (user_id, shortlist_date, job_id)
    );

    CREATE TABLE IF NOT EXISTS devices (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      expo_push_token TEXT NOT NULL UNIQUE,
      platform TEXT NOT NULL,
      app_version TEXT,
      last_seen_at TEXT,
      disabled_at TEXT,
      created_at TEXT DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS push_log (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      device_id TEXT NOT NULL,
      shortlist_date TEXT NOT NULL,
      status TEXT NOT NULL,
      ticket_id TEXT,
      error TEXT,
      receipt_checked_at TEXT,
      created_at TEXT NOT NULL
    )
  `
  .split(';')
  .map(statement => statement.trim())
  .filter(Boolean);

// Runs once per server instance. A failed attempt is not cached so the next request retries.
let ready: Promise<unknown> | undefined;

// Numbered migrations for databases that already exist (for example the hosted Turso database).
// A new database gets every table from SCHEMA_STATEMENTS above; each migration is also written so it
// is safe to run again, so a half-finished run or a fresh database never fails. Add new steps at the
// end with the next number, and never edit or reorder a step that has shipped.
type Migration = { id: number; name: string; run: () => Promise<void> };

async function addColumns(table: string, columns: Record<string, string>): Promise<void> {
  const info = await client.execute(`PRAGMA table_info(${table})`);
  const existing = new Set(info.rows.map(row => String(row.name)));
  for (const [column, type] of Object.entries(columns)) {
    if (!existing.has(column)) await client.execute(`ALTER TABLE ${table} ADD COLUMN ${column} ${type}`);
  }
}

export const MIGRATIONS: Migration[] = [
  {
    id: 1,
    name: 'skill lists, career boards, clear fake 50 scores',
    run: async () => {
      await addColumns('jobs', { matched_skills: 'TEXT', missing_skills: 'TEXT', dealbreakers: 'TEXT' });
      await addColumns('profiles', { career_boards: 'TEXT' });
      // Failed scores used to be saved as 50, which looked like a real "fair fit". They are now "not scored".
      await client.execute('UPDATE jobs SET score = NULL WHERE score_is_fallback = 1 AND score IS NOT NULL');
    },
  },
  {
    id: 2,
    name: 'salary currency and period, snippet flag',
    run: () => addColumns('jobs', { salary_currency: 'TEXT', salary_period: 'TEXT', description_is_snippet: 'INTEGER' }),
  },
  {
    id: 3,
    name: 'daily usage counts',
    run: async () => {
      await client.execute(`CREATE TABLE IF NOT EXISTS usage_counts (
        subject TEXT NOT NULL,
        day TEXT NOT NULL,
        kind TEXT NOT NULL,
        count INTEGER NOT NULL DEFAULT 0,
        PRIMARY KEY (subject, day, kind)
      )`);
    },
  },
  {
    id: 4,
    name: 'job outcomes and applied date',
    run: async () => {
      await addColumns('jobs', { outcome: 'TEXT', applied_at: 'TEXT' });
      // Rejected, withdrawn and ghosted interviews used to be moved to "skipped", which reads as "didn't
      // want it". Put them back in interviewing with the real outcome, from the recorded outcome rows.
      await client.execute(`UPDATE jobs SET
          status = 'interviewing',
          outcome = CASE (SELECT o.outcome FROM interview_outcomes o WHERE o.job_id = jobs.id ORDER BY o.created_at DESC LIMIT 1)
            WHEN 'rejected_after_interview' THEN 'rejected' WHEN 'withdrew' THEN 'withdrew' WHEN 'ghosted' THEN 'ghosted' END
        WHERE status = 'skipped' AND outcome IS NULL
          AND (SELECT o.outcome FROM interview_outcomes o WHERE o.job_id = jobs.id ORDER BY o.created_at DESC LIMIT 1)
            IN ('rejected_after_interview', 'withdrew', 'ghosted')`);
      await client.execute(`UPDATE jobs SET outcome = 'offer'
        WHERE outcome IS NULL AND EXISTS (SELECT 1 FROM interview_outcomes o WHERE o.job_id = jobs.id AND o.outcome = 'offer')`);
      // Best guess at when each applied job was applied to: the latest "applied" feedback row.
      await client.execute(`UPDATE jobs SET applied_at = (
          SELECT REPLACE(MAX(f.created_at), ' ', 'T') || 'Z' FROM job_feedback f WHERE f.job_id = jobs.id AND f.action = 'applied')
        WHERE applied_at IS NULL AND status IN ('applied', 'interviewing')`);
    },
  },
  {
    id: 5,
    name: 'phone app: shortlist, devices, saved jobs, settings',
    run: async () => {
      await addColumns('jobs', { saved_at: 'TEXT', decided_at: 'TEXT' })
      await addColumns('job_feedback', { client_id: 'TEXT' })
      await addColumns('profiles', { push_enabled: 'INTEGER DEFAULT 1', shortlist_min_score: 'INTEGER DEFAULT 60' })
      await client.execute(`CREATE TABLE IF NOT EXISTS shortlist_items (
        user_id TEXT NOT NULL,
        job_id TEXT NOT NULL,
        shortlist_date TEXT NOT NULL,
        rank INTEGER NOT NULL,
        created_at TEXT DEFAULT CURRENT_TIMESTAMP,
        PRIMARY KEY (user_id, shortlist_date, job_id)
      )`)
      await client.execute(`CREATE TABLE IF NOT EXISTS devices (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL,
        expo_push_token TEXT NOT NULL UNIQUE,
        platform TEXT NOT NULL,
        app_version TEXT,
        last_seen_at TEXT,
        disabled_at TEXT,
        created_at TEXT DEFAULT CURRENT_TIMESTAMP
      )`)
      // A retried decision from the app carries the same client id, so it can only be saved once.
      await client.execute(`CREATE UNIQUE INDEX IF NOT EXISTS job_feedback_client_idx
        ON job_feedback(user_id, client_id) WHERE client_id IS NOT NULL`)
    },
  },
  {
    id: 6,
    name: 'indexes for pipeline, shortlist and devices',
    run: async () => {
      await client.execute('CREATE INDEX IF NOT EXISTS jobs_user_status_idx ON jobs(user_id, status)')
      await client.execute('CREATE INDEX IF NOT EXISTS jobs_user_created_idx ON jobs(user_id, created_at)')
      await client.execute('CREATE INDEX IF NOT EXISTS shortlist_items_user_job_idx ON shortlist_items(user_id, job_id)')
      await client.execute('CREATE INDEX IF NOT EXISTS devices_user_idx ON devices(user_id)')
    },
  },
  {
    id: 7,
    name: 'push log for the morning notification',
    run: async () => {
      await client.execute(`CREATE TABLE IF NOT EXISTS push_log (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL,
        device_id TEXT NOT NULL,
        shortlist_date TEXT NOT NULL,
        status TEXT NOT NULL,
        ticket_id TEXT,
        error TEXT,
        receipt_checked_at TEXT,
        created_at TEXT NOT NULL
      )`)
      await client.execute('CREATE UNIQUE INDEX IF NOT EXISTS push_log_device_day_idx ON push_log(device_id, shortlist_date)')
      await client.execute('CREATE INDEX IF NOT EXISTS push_log_user_day_idx ON push_log(user_id, shortlist_date)')
      await client.execute('CREATE INDEX IF NOT EXISTS push_log_receipts_idx ON push_log(status, receipt_checked_at)')
    },
  },
];

async function runMigrations(): Promise<void> {
  await client.execute(`CREATE TABLE IF NOT EXISTS schema_migrations (
    id INTEGER PRIMARY KEY,
    name TEXT NOT NULL,
    applied_at INTEGER NOT NULL
  )`);
  const done = await client.execute('SELECT id FROM schema_migrations');
  const applied = new Set(done.rows.map(row => Number(row.id)));
  for (const migration of MIGRATIONS) {
    if (applied.has(migration.id)) continue;
    await migration.run();
    await client.execute({
      sql: 'INSERT OR IGNORE INTO schema_migrations (id, name, applied_at) VALUES (?, ?, ?)',
      args: [migration.id, migration.name, Date.now()],
    });
  }
}

export async function initDb(): Promise<void> {
  ready ??= client.batch(SCHEMA_STATEMENTS, 'write').then(runMigrations).catch(err => {
    ready = undefined;
    throw err;
  });
  await ready;
}
