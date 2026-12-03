import { randomUUID } from 'crypto';
import { cookies } from 'next/headers';
import { db, initDb } from './index';
import { profiles } from './schema';
import { eq } from 'drizzle-orm';

export const LOCAL_USER_ID = 'local-user';

const VISITOR_COOKIE = 'jh_visitor';
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// Hosted demo: each browser gets its own profile via a cookie so visitors never see each other's data.
// Local use keeps the single fixed user.
async function resolveUserId(): Promise<string> {
  if (!process.env.VERCEL) return LOCAL_USER_ID;

  const jar = await cookies();
  const existing = jar.get(VISITOR_COOKIE)?.value;
  if (existing && UUID_PATTERN.test(existing)) return existing;

  const id = randomUUID();
  jar.set(VISITOR_COOKIE, id, {
    httpOnly: true,
    sameSite: 'lax',
    secure: true,
    path: '/',
    maxAge: 60 * 60 * 24 * 30,
  });
  return id;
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
        // No email for visitors so /api/notify never tries to mail them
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
