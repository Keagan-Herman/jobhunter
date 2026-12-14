import { randomUUID } from 'crypto';
import { cookies, headers } from 'next/headers';
import { db, initDb } from './index';
import {
  profiles, jobs, jobFeedback, coverLetters, coverLetterPatterns, learnedSignals, interviewOutcomes,
  shortlistItems, devices, pushLog
} from './schema';
import { eq } from 'drizzle-orm';
import { authEnabled, getAuth } from '@/lib/auth';

export const LOCAL_USER_ID = 'local-user';

const VISITOR_COOKIE = 'jh_visitor';
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export interface SignedInAccount {
  id: string;
  email: string;
}

// The signed-in account, or null for a guest (or when accounts are off).
export async function getSignedInAccount(): Promise<SignedInAccount | null> {
  return accountFromHeaders(await headers());
}

// Same, from a request's headers. The phone app sends its session cookie in the Cookie header.
export async function accountFromHeaders(requestHeaders: Headers): Promise<SignedInAccount | null> {
  if (!authEnabled()) return null;
  try {
    const session = await getAuth().api.getSession({ headers: requestHeaders });
    return session ? { id: session.user.id, email: session.user.email } : null;
  } catch (err) {
    // A broken session must not lock anyone out of the app: treat it as signed out.
    console.error('Session check failed:', err);
    return null;
  }
}

// The guest profile this browser already has, without creating one.
async function existingGuestId(): Promise<string | null> {
  if (!process.env.VERCEL) return LOCAL_USER_ID;
  const value = (await cookies()).get(VISITOR_COOKIE)?.value;
  return value && UUID_PATTERN.test(value) ? value : null;
}

// Guests: on the hosted app each browser gets its own profile via a cookie so visitors never see each
// other's data. Local use keeps the single fixed user.
async function resolveGuestId(): Promise<string> {
  const existing = await existingGuestId();
  if (existing) return existing;

  const id = randomUUID();
  (await cookies()).set(VISITOR_COOKIE, id, {
    httpOnly: true,
    sameSite: 'lax',
    secure: true,
    path: '/',
    maxAge: 60 * 60 * 24 * 30,
  });
  return id;
}

// First sign-in: the account takes over this browser's guest profile, so jobs, scores, feedback and
// cover letters carry over. An account that already has a profile is left as it is, so signing in on a
// shared browser never mixes two people's data. Safe to run twice at once: every step is idempotent.
// Returns true only when the guest's data was moved, so the caller knows the guest cookie is spent.
export async function claimGuestProfile(account: SignedInAccount, guestId: string | null): Promise<boolean> {
  const existing = await db.query.profiles.findFirst({ where: eq(profiles.id, account.id) });
  if (existing) return false;

  const guest = guestId ? await db.query.profiles.findFirst({ where: eq(profiles.id, guestId) }) : undefined;
  if (!guest || !guestId) {
    await db.insert(profiles).values({
      id: account.id,
      email: account.email,
      full_name: '',
      job_title: '',
      skills: [],
      search_terms: [],
    }).onConflictDoNothing();
    return false;
  }

  await db.batch([
    db.insert(profiles).values({ ...guest, id: account.id, email: account.email }).onConflictDoNothing(),
    // Every table with a user_id column. Add new ones here too.
    db.update(jobs).set({ user_id: account.id }).where(eq(jobs.user_id, guestId)),
    db.update(jobFeedback).set({ user_id: account.id }).where(eq(jobFeedback.user_id, guestId)),
    db.update(coverLetters).set({ user_id: account.id }).where(eq(coverLetters.user_id, guestId)),
    db.update(coverLetterPatterns).set({ user_id: account.id }).where(eq(coverLetterPatterns.user_id, guestId)),
    db.update(learnedSignals).set({ user_id: account.id }).where(eq(learnedSignals.user_id, guestId)),
    db.update(interviewOutcomes).set({ user_id: account.id }).where(eq(interviewOutcomes.user_id, guestId)),
    db.update(shortlistItems).set({ user_id: account.id }).where(eq(shortlistItems.user_id, guestId)),
    db.update(devices).set({ user_id: account.id }).where(eq(devices.user_id, guestId)),
    db.update(pushLog).set({ user_id: account.id }).where(eq(pushLog.user_id, guestId)),
    db.delete(profiles).where(eq(profiles.id, guestId)),
  ]);
  return true;
}

async function resolveUserId(): Promise<string> {
  const account = await getSignedInAccount();
  if (!account) return resolveGuestId();

  const guestId = await existingGuestId();
  const claimed = await claimGuestProfile(account, guestId);
  // Keep the cookie when the account already had a profile: the guest's data was not moved, and dropping
  // the cookie would strand it.
  if (claimed && guestId && guestId !== LOCAL_USER_ID) {
    try {
      // The guest profile now belongs to the account; signing out starts a fresh guest.
      (await cookies()).delete(VISITOR_COOKIE);
    } catch {
      // Cookies can't change while a page renders; the stale cookie then points at nothing.
    }
  }
  return account.id;
}

export async function ensureLocalUser() {
  // Ensure tables exist before querying
  await initDb();

  const userId = await resolveUserId();

  try {
    const existing = await db.query.profiles.findFirst({
      where: eq(profiles.id, userId)
    });

    if (!existing) {
      await db.insert(profiles).values({
        id: userId,
        // No email for guests so the daily email never tries to mail them
        email: userId === LOCAL_USER_ID ? 'local@user.com' : null,
        full_name: 'Local User',
        job_title: '',
        skills: [],
        search_terms: []
      });
    }
  } catch (err) {
    // If table doesn't exist yet even after initDb (rare race condition)
    // We can try to catch and re-run initDb or just log
    console.error('Error ensuring local user:', err);
    throw err;
  }

  return userId;
}
