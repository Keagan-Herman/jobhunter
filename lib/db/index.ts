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

const client = createClient({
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
    )
  `
  .split(';')
  .map(statement => statement.trim())
  .filter(Boolean);

// Runs once per server instance. A failed attempt is not cached so the next request retries.
let ready: Promise<unknown> | undefined;

// There is no migration tool, so columns added after a database was created (for example the hosted
// Turso database) are added here. Each step is safe to run on every cold start.
const ADDED_COLUMNS: Record<string, string[]> = {
  jobs: ['matched_skills', 'missing_skills', 'dealbreakers'],
  profiles: ['career_boards'],
};

async function upgradeExistingTables(): Promise<void> {
  for (const [table, columns] of Object.entries(ADDED_COLUMNS)) {
    const info = await client.execute(`PRAGMA table_info(${table})`);
    const existing = new Set(info.rows.map(row => String(row.name)));
    for (const column of columns.filter(c => !existing.has(c))) {
      await client.execute(`ALTER TABLE ${table} ADD COLUMN ${column} TEXT`);
    }
  }
  // Failed scores used to be saved as 50, which looked like a real "fair fit". They are now "not scored".
  await client.execute('UPDATE jobs SET score = NULL WHERE score_is_fallback = 1 AND score IS NOT NULL');
}

export async function initDb(): Promise<void> {
  ready ??= client.batch(SCHEMA_STATEMENTS, 'write').then(upgradeExistingTables).catch(err => {
    ready = undefined;
    throw err;
  });
  await ready;
}
