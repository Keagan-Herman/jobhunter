/**
 * @jest-environment node
 */
// The morning push against a real SQLite file, with Expo's API faked: who gets it, at most once a day,
// and phones that uninstalled the app are switched off.
import os from 'os'
import path from 'path'
import fs from 'fs'

const dbFile = path.join(os.tmpdir(), `jobhunter-push-${process.pid}-${Date.now()}.sqlite`)
const previousUrl = process.env.TURSO_DATABASE_URL
const previousToken = process.env.TURSO_AUTH_TOKEN
process.env.TURSO_DATABASE_URL = `file:${dbFile}`
delete process.env.TURSO_AUTH_TOKEN

let dbm: typeof import('@/lib/db')
let schema: typeof import('@/lib/db/schema')
let push: typeof import('@/lib/push')
let shortlist: typeof import('@/lib/shortlist')
let queries: typeof import('@/lib/v1/queries')

const realFetch = global.fetch
let calls: { url: string; body: unknown }[] = []
let reply: (url: string, body: unknown) => unknown

let counter = 0
const uid = (p: string) => `${p}-${++counter}`
const token = () => `ExponentPushToken[${uid('tok')}]`

async function addUser(fields: Partial<typeof schema.profiles.$inferInsert> = {}) {
  const id = uid('user')
  await dbm.db.insert(schema.profiles).values({ id, email: `${id}@example.com`, full_name: 'Test', skills: [], search_terms: [], ...fields })
  return id
}

async function addJob(userId: string) {
  const id = uid('job')
  await dbm.db.insert(schema.jobs).values({ id, user_id: userId, external_id: id, title: 'Dev', company: 'Acme', score: 85, score_is_fallback: false, status: 'pending' })
  return id
}

async function logRows(userId: string) {
  const { eq } = await import('drizzle-orm')
  return dbm.db.select().from(schema.pushLog).where(eq(schema.pushLog.user_id, userId))
}

beforeAll(async () => {
  dbm = await import('@/lib/db')
  schema = await import('@/lib/db/schema')
  push = await import('@/lib/push')
  shortlist = await import('@/lib/shortlist')
  queries = await import('@/lib/v1/queries')
  await dbm.initDb()
  global.fetch = (async (url: string, init?: RequestInit) => {
    const body = JSON.parse(String(init?.body ?? 'null'))
    calls.push({ url, body })
    return new Response(JSON.stringify(reply(url, body)), { status: 200, headers: { 'Content-Type': 'application/json' } })
  }) as unknown as typeof fetch
})

beforeEach(() => {
  calls = []
  reply = (_url, body) => ({ data: (body as unknown[]).map((_, i) => ({ status: 'ok', id: `ticket-${counter}-${i}` })) })
})

afterAll(() => {
  global.fetch = realFetch
  dbm?.client.close()
  if (previousUrl === undefined) delete process.env.TURSO_DATABASE_URL
  else process.env.TURSO_DATABASE_URL = previousUrl
  if (previousToken !== undefined) process.env.TURSO_AUTH_TOKEN = previousToken
  // Windows keeps the native handle on the file for a moment after close(); the OS temp folder clears it later
  for (const suffix of ['', '-wal', '-shm', '-journal']) {
    try { fs.rmSync(dbFile + suffix, { force: true }) } catch { /* temp file, left for the OS */ }
  }
})

test('sends once per phone per day, counting jobs still to swipe', async () => {
  const user = await addUser()
  await addJob(user)
  await addJob(user)
  const tok = token()
  await queries.registerDevice(user, { token: tok, platform: 'android', appVersion: '1.0.0' })
  const date = await shortlist.ensureShortlist(user)

  expect(await push.pushShortlist(user, date)).toBe('sent 1')
  expect(calls).toHaveLength(1)
  expect(calls[0].body).toEqual([expect.objectContaining({ to: tok, title: '2 new matches today' })])
  expect(await push.pushShortlist(user, date)).toBe('already_sent')
  expect(calls).toHaveLength(1)
  expect((await logRows(user))[0]).toMatchObject({ status: 'sent', shortlist_date: date })
})

test('sends nothing when push is off, no phone is registered, or nothing is left to swipe', async () => {
  const off = await addUser({ push_enabled: false })
  await addJob(off)
  await queries.registerDevice(off, { token: token(), platform: 'ios', appVersion: null })
  expect(await push.pushShortlist(off, await shortlist.ensureShortlist(off))).toBe('off')

  const noPhone = await addUser()
  await addJob(noPhone)
  expect(await push.pushShortlist(noPhone, await shortlist.ensureShortlist(noPhone))).toBe('no_devices')

  const empty = await addUser()
  await queries.registerDevice(empty, { token: token(), platform: 'android', appVersion: null })
  expect(await push.pushShortlist(empty, await shortlist.ensureShortlist(empty))).toBe('nothing_new')
  expect(calls).toHaveLength(0)
})

test('a phone Expo says is gone is switched off', async () => {
  const user = await addUser()
  await addJob(user)
  await queries.registerDevice(user, { token: token(), platform: 'android', appVersion: null })
  reply = () => ({ data: [{ status: 'error', message: 'gone', details: { error: 'DeviceNotRegistered' } }] })
  expect(await push.pushShortlist(user, await shortlist.ensureShortlist(user))).toBe('sent 0')
  const { eq } = await import('drizzle-orm')
  const [phone] = await dbm.db.select().from(schema.devices).where(eq(schema.devices.user_id, user))
  expect(phone.disabled_at).not.toBeNull()
})

test('a failed send can be tried again by the next run', async () => {
  const user = await addUser()
  await addJob(user)
  await queries.registerDevice(user, { token: token(), platform: 'android', appVersion: null })
  const date = await shortlist.ensureShortlist(user)
  reply = () => { throw new Error('Expo down') }
  expect(await push.pushShortlist(user, date)).toMatch(/^error: /)
  expect(await logRows(user)).toHaveLength(0)
  reply = (_url, body) => ({ data: (body as unknown[]).map(() => ({ status: 'ok', id: 'again' })) })
  expect(await push.pushShortlist(user, date)).toBe('sent 1')
})

test('receipts mark deliveries and switch off uninstalled phones', async () => {
  const user = await addUser()
  await addJob(user)
  await queries.registerDevice(user, { token: token(), platform: 'android', appVersion: null })
  const date = await shortlist.ensureShortlist(user)
  const sentAt = new Date('2026-12-01T06:00:00Z')
  reply = () => ({ data: [{ status: 'ok', id: 'receipt-me' }] })
  expect(await push.pushShortlist(user, date, sentAt)).toBe('sent 1')

  reply = () => ({ data: { 'receipt-me': { status: 'error', details: { error: 'DeviceNotRegistered' } } } })
  expect(await push.checkReceipts(new Date('2026-12-01T07:00:00Z'))).toBeGreaterThanOrEqual(1)
  const [row] = await logRows(user)
  expect(row).toMatchObject({ status: 'failed', error: 'DeviceNotRegistered' })
  const { eq } = await import('drizzle-orm')
  const [phone] = await dbm.db.select().from(schema.devices).where(eq(schema.devices.user_id, user))
  expect(phone.disabled_at).not.toBeNull()
})

test('deleting the account removes its push log', async () => {
  const user = await addUser()
  await addJob(user)
  await queries.registerDevice(user, { token: token(), platform: 'android', appVersion: null })
  expect(await push.pushShortlist(user, await shortlist.ensureShortlist(user))).toBe('sent 1')
  await queries.deleteAccount(user, `${user}@example.com`)
  expect(await logRows(user)).toHaveLength(0)
})
