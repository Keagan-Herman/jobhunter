import { relations } from 'drizzle-orm';
import { sqliteTable, text, integer, real } from 'drizzle-orm/sqlite-core';
import { sql } from 'drizzle-orm';

export const profiles = sqliteTable('profiles', {
  id: text('id').primaryKey(),
  email: text('email'),
  full_name: text('full_name'),
  job_title: text('job_title'),
  company: text('company'),
  education: text('education'),
  skills: text('skills', { mode: 'json' }).$type<string[]>(),
  experience: text('experience'),
  projects: text('projects'),
  country: text('country').default('za'),
  remote_only: integer('remote_only', { mode: 'boolean' }).default(false),
  salary_min: integer('salary_min'),
  search_terms: text('search_terms', { mode: 'json' }).$type<string[]>(),
  cover_letter_tone: text('cover_letter_tone').default('professional'),
  cover_letter_length: text('cover_letter_length').default('short'),
  career_context: text('career_context').default('experienced'),
  email_notifications: integer('email_notifications', { mode: 'boolean' }).default(true),
  last_notified_at: text('last_notified_at'),
  last_scan_at: text('last_scan_at'),
  // Company career boards to search, e.g. "greenhouse:yoco" or a jobs.lever.co link
  career_boards: text('career_boards', { mode: 'json' }).$type<string[]>(),
  // Phone app settings: morning push on or off, and the lowest score that makes the daily shortlist.
  push_enabled: integer('push_enabled', { mode: 'boolean' }).default(true),
  shortlist_min_score: integer('shortlist_min_score').default(60),
  created_at: text('created_at').default(sql`CURRENT_TIMESTAMP`),
  updated_at: text('updated_at').default(sql`CURRENT_TIMESTAMP`),
});

export const jobs = sqliteTable('jobs', {
  id: text('id').primaryKey(),
  user_id: text('user_id').references(() => profiles.id, { onDelete: 'cascade' }),
  external_id: text('external_id').notNull(),
  title: text('title').notNull(),
  company: text('company').notNull(),
  location: text('location'),
  description: text('description'),
  salary_min: integer('salary_min'),
  salary_max: integer('salary_max'),
  url: text('url'),
  stack: text('stack', { mode: 'json' }).$type<string[]>(),
  score: integer('score'),
  score_reason: text('score_reason'),
  score_is_fallback: integer('score_is_fallback', { mode: 'boolean' }).default(false),
  status: text('status').default('pending'), // pending, applied, skipped, interviewing
  source: text('source'),
  seniority: text('seniority'),
  work_style: text('work_style'),
  stack_overlap: integer('stack_overlap'),
  notes: text('notes'),
  interview_date: text('interview_date'),
  contact_name: text('contact_name'),
  contact_email: text('contact_email'),
  offer_amount: real('offer_amount'),
  follow_up_date: text('follow_up_date'),
  culture_fit: text('culture_fit'),
  interview_prep: text('interview_prep'),
  // Filled by the AI scorer: which of the job's skills the candidate has, which they lack, and hard blockers
  matched_skills: text('matched_skills', { mode: 'json' }).$type<string[]>(),
  missing_skills: text('missing_skills', { mode: 'json' }).$type<string[]>(),
  dealbreakers: text('dealbreakers', { mode: 'json' }).$type<string[]>(),
  // As the source gave them: an ISO currency code and 'year' | 'month' | 'hour'. Null when unknown.
  salary_currency: text('salary_currency'),
  salary_period: text('salary_period'),
  // True when the source only gave a short snippet of the description (Adzuna), so scores are rougher.
  description_is_snippet: integer('description_is_snippet', { mode: 'boolean' }),
  // How an application ended: offer, rejected, ghosted (no reply) or withdrew. Null while it is open.
  outcome: text('outcome'),
  // When it was marked applied (ISO), for follow-up reminders.
  applied_at: text('applied_at'),
  // Kept from the phone app: still pending, but the person wants it (the app's "Saved" list). ISO.
  saved_at: text('saved_at'),
  // When the person last saved, skipped or applied from the shortlist (ISO).
  decided_at: text('decided_at'),
  created_at: text('created_at').default(sql`CURRENT_TIMESTAMP`),
  updated_at: text('updated_at').default(sql`CURRENT_TIMESTAMP`),
});

export const jobFeedback = sqliteTable('job_feedback', {
  id: text('id').primaryKey(),
  user_id: text('user_id').references(() => profiles.id, { onDelete: 'cascade' }),
  job_id: text('job_id').references(() => jobs.id, { onDelete: 'cascade' }),
  action: text('action').notNull(), // applied, interviewing, skipped, pending, saved
  reason: text('reason'),
  // Set by the phone app so a retried request is only counted once (unique per user).
  client_id: text('client_id'),
  created_at: text('created_at').default(sql`CURRENT_TIMESTAMP`),
});

export const coverLetters = sqliteTable('cover_letters', {
  id: text('id').primaryKey(),
  user_id: text('user_id').references(() => profiles.id, { onDelete: 'cascade' }),
  job_id: text('job_id').references(() => jobs.id, { onDelete: 'cascade' }),
  content: text('content').notNull(),
  version: integer('version').default(1),
  outcome: text('outcome'), // interviewed, rejected, no_response
  created_at: text('created_at').default(sql`CURRENT_TIMESTAMP`),
});

export const coverLetterPatterns = sqliteTable('cover_letter_patterns', {
  id: text('id').primaryKey(),
  user_id: text('user_id').references(() => profiles.id, { onDelete: 'cascade' }),
  pattern: text('pattern').notNull(),
  outcome: text('outcome').notNull(),
  job_title: text('job_title'),
  company: text('company'),
  created_at: text('created_at').default(sql`CURRENT_TIMESTAMP`),
});

export const learnedSignals = sqliteTable('learned_signals', {
  id: text('id').primaryKey(),
  user_id: text('user_id').references(() => profiles.id, { onDelete: 'cascade' }),
  signal_type: text('signal_type').notNull(), // stack, seniority, work_style
  signal_value: text('signal_value').notNull(),
  weight: real('weight').default(1.0),
  outcome: text('outcome').notNull(), // positive, negative
  created_at: text('created_at').default(sql`CURRENT_TIMESTAMP`),
  updated_at: text('updated_at').default(sql`CURRENT_TIMESTAMP`),
});

export const scanLogs = sqliteTable('scan_logs', {
  id: text('id').primaryKey(),
  jobs_found: integer('jobs_found'),
  jobs_new: integer('jobs_new'),
  jobs_scored: integer('jobs_scored'),
  status: text('status'),
  created_at: text('created_at').default(sql`CURRENT_TIMESTAMP`),
});

export const interviewOutcomes = sqliteTable('interview_outcomes', {
  id: text('id').primaryKey(),
  user_id: text('user_id').references(() => profiles.id, { onDelete: 'cascade' }),
  job_id: text('job_id').references(() => jobs.id, { onDelete: 'cascade' }),
  outcome: text('outcome').notNull(), // offer, rejected_after_interview, withdrew, ghosted
  interview_round: integer('interview_round').default(1),
  feedback: text('feedback'),
  created_at: text('created_at').default(sql`CURRENT_TIMESTAMP`),
});

// Accounts. Better Auth (lib/auth.ts) reads and writes these through the Drizzle adapter, so the
// property names must stay as Better Auth expects them. A signed-in person's profiles.id is their
// auth_user.id, so every existing user_id column keeps working unchanged.
export const authUser = sqliteTable('auth_user', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  email: text('email').notNull().unique(),
  emailVerified: integer('email_verified', { mode: 'boolean' }).notNull().default(false),
  image: text('image'),
  createdAt: integer('created_at', { mode: 'timestamp_ms' }).notNull(),
  updatedAt: integer('updated_at', { mode: 'timestamp_ms' }).notNull(),
});

export const authSession = sqliteTable('auth_session', {
  id: text('id').primaryKey(),
  expiresAt: integer('expires_at', { mode: 'timestamp_ms' }).notNull(),
  token: text('token').notNull().unique(),
  createdAt: integer('created_at', { mode: 'timestamp_ms' }).notNull(),
  updatedAt: integer('updated_at', { mode: 'timestamp_ms' }).notNull(),
  ipAddress: text('ip_address'),
  userAgent: text('user_agent'),
  userId: text('user_id').notNull().references(() => authUser.id, { onDelete: 'cascade' }),
});

export const authAccount = sqliteTable('auth_account', {
  id: text('id').primaryKey(),
  accountId: text('account_id').notNull(),
  providerId: text('provider_id').notNull(),
  userId: text('user_id').notNull().references(() => authUser.id, { onDelete: 'cascade' }),
  accessToken: text('access_token'),
  refreshToken: text('refresh_token'),
  idToken: text('id_token'),
  accessTokenExpiresAt: integer('access_token_expires_at', { mode: 'timestamp_ms' }),
  refreshTokenExpiresAt: integer('refresh_token_expires_at', { mode: 'timestamp_ms' }),
  scope: text('scope'),
  password: text('password'),
  createdAt: integer('created_at', { mode: 'timestamp_ms' }).notNull(),
  updatedAt: integer('updated_at', { mode: 'timestamp_ms' }).notNull(),
});

export const authVerification = sqliteTable('auth_verification', {
  id: text('id').primaryKey(),
  identifier: text('identifier').notNull(),
  value: text('value').notNull(),
  expiresAt: integer('expires_at', { mode: 'timestamp_ms' }).notNull(),
  createdAt: integer('created_at', { mode: 'timestamp_ms' }).notNull(),
  updatedAt: integer('updated_at', { mode: 'timestamp_ms' }).notNull(),
});

export const authRateLimit = sqliteTable('auth_rate_limit', {
  id: text('id').primaryKey(),
  key: text('key').notNull().unique(),
  count: integer('count').notNull(),
  lastRequest: integer('last_request').notNull(),
});

// The daily shortlist: the same 5 jobs for the email, the push and the app. One row per job per day.
// Created by migration 5 in lib/db/index.ts.
export const shortlistItems = sqliteTable('shortlist_items', {
  user_id: text('user_id').notNull(),
  job_id: text('job_id').notNull(),
  shortlist_date: text('shortlist_date').notNull(), // YYYY-MM-DD, South African time
  rank: integer('rank').notNull(),
  created_at: text('created_at').default(sql`CURRENT_TIMESTAMP`),
});

// Phones registered for push notifications. Created by migration 5.
export const devices = sqliteTable('devices', {
  id: text('id').primaryKey(),
  user_id: text('user_id').notNull(),
  expo_push_token: text('expo_push_token').notNull().unique(),
  platform: text('platform').notNull(), // android, ios
  app_version: text('app_version'),
  last_seen_at: text('last_seen_at'),
  disabled_at: text('disabled_at'),
  created_at: text('created_at').default(sql`CURRENT_TIMESTAMP`),
});

// One row per phone per day the morning notification was sent (or is being sent). Created by migration 7.
// The unique (device_id, shortlist_date) index stops a second send the same day.
export const pushLog = sqliteTable('push_log', {
  id: text('id').primaryKey(),
  user_id: text('user_id').notNull(),
  device_id: text('device_id').notNull(),
  shortlist_date: text('shortlist_date').notNull(),
  status: text('status').notNull(), // sending, sent, error, delivered, failed
  ticket_id: text('ticket_id'),
  error: text('error'),
  receipt_checked_at: text('receipt_checked_at'),
  created_at: text('created_at').notNull(),
});

// Relations
export const jobFeedbackRelations = relations(jobFeedback, ({ one }) => ({
  job: one(jobs, {
    fields: [jobFeedback.job_id],
    references: [jobs.id],
  }),
}));

export const jobRelations = relations(jobs, ({ many }) => ({
  coverLetters: many(coverLetters),
}));

export const coverLetterRelations = relations(coverLetters, ({ one }) => ({
  job: one(jobs, {
    fields: [coverLetters.job_id],
    references: [jobs.id],
  }),
}));

// How many scans and AI calls a person (or the whole site, subject '*') has used each day.
// Created by migration 3 in lib/db/index.ts.
export const usageCounts = sqliteTable('usage_counts', {
  subject: text('subject').notNull(),
  day: text('day').notNull(),
  kind: text('kind').notNull(),
  count: integer('count').notNull().default(0),
});
