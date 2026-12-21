/**
 * @jest-environment node
 */
// The phone app's data layer against a real SQLite file: shortlist, decisions, undo, pipeline, skills
// gap, devices and account deletion, including that one person can never see or change another's jobs.
import os from 'os'
import path from 'path'
import fs from 'fs'

const dbFile = path.join(os.tmpdir(), `jobhunter-v1-${process.pid}-${Date.now()}.sqlite`)
const previousUrl = process.env.TURSO_DATABASE_URL
const previousToken = process.env.TURSO_AUTH_TOKEN
process.env.TURSO_DATABASE_URL = `file:${dbFile}`
delete process.env.TURSO_AUTH_TOKEN

type Db = typeof import('@/lib/db')
type Schema = typeof import('@/lib/db/schema')
let dbm: Db
let schema: Schema
let shortlist: typeof import('@/lib/shortlist')
let actions: typeof import('@/lib/job-actions')
let queries: typeof import('@/lib/v1/queries')
let rules: typeof import('@/lib/v1/rules')

let counter = 0
const uid = (prefix: string) => `${prefix}-${++counter}`

async function addUser(id = uid('user')) {
  await dbm.db.insert(schema.profiles).values({ id, email: `${id}@example.com`, full_name: 'Test', skills: [], search_terms: [] })
  return id
}

async function addJob(userId: string, fields: Partial<typeof schema.jobs.$inferInsert> = {}) {
  const id = uid('job')
  await dbm.db.insert(schema.jobs).values({
    id,
    user_id: userId,
    external_id: id,
    title: `Developer ${id}`,
    company: 'Acme',
    score: 80,
    score_is_fallback: false,
    status: 'pending',
    ...fields,
  })
  return id
}

async function job(id: string) {
  const { eq } = await import('drizzle-orm')
  return dbm.db.query.jobs.findFirst({ where: eq(schema.jobs.id, id) })
}

beforeAll(async () => {
  dbm = await import('@/lib/db')
  schema = await import('@/lib/db/schema')
  shortlist = await import('@/lib/shortlist')
  actions = await import('@/lib/job-actions')
  queries = await import('@/lib/v1/queries')
  rules = await import('@/lib/v1/rules')
  await dbm.initDb()
})

afterAll(() => {
  dbm?.client.close()
  if (previousUrl === undefined) delete process.env.TURSO_DATABASE_URL
  else process.env.TURSO_DATABASE_URL = previousUrl
  if (previousToken !== undefined) process.env.TURSO_AUTH_TOKEN = previousToken
  // Windows keeps the native handle on the file for a moment after close(); the OS temp folder clears it later
  for (const suffix of ['', '-wal', '-shm', '-journal']) {
    try { fs.rmSync(dbFile + suffix, { force: true }) } catch { /* temp file, left for the OS */ }
  }
})

describe('daily shortlist', () => {
  test('picks the five best scored pending matches, best first', async () => {
    const user = await addUser()
    for (const score of [61, 95, 70, 88, 59, 90, 75]) await addJob(user, { score })
    const date = await shortlist.ensureShortlist(user)
    const items = await shortlist.getShortlist(user, date)
    expect(items.map(j => j.score)).toEqual([95, 90, 88, 75, 70])
  })

  test('leaves out not-scored, saved and decided jobs', async () => {
    const user = await addUser()
    await addJob(user, { score: null, score_is_fallback: true })
    await addJob(user, { saved_at: new Date().toISOString() })
    await addJob(user, { status: 'skipped' })
    const keep = await addJob(user, { score: 65 })
    const items = await shortlist.getShortlist(user, await shortlist.ensureShortlist(user))
    expect(items.map(j => j.id)).toEqual([keep])
  })

  test('stays the same when asked again', async () => {
    const user = await addUser()
    for (const score of [70, 80, 90]) await addJob(user, { score })
    const first = await shortlist.getShortlist(user, await shortlist.ensureShortlist(user))
    const second = await shortlist.getShortlist(user, await shortlist.ensureShortlist(user))
    expect(second.map(j => j.id)).toEqual(first.map(j => j.id))
  })

  test('tops up a short list with new matches after the existing ranks', async () => {
    const user = await addUser()
    await addJob(user, { score: 70 })
    const date = await shortlist.ensureShortlist(user)
    await addJob(user, { score: 99 })
    await shortlist.ensureShortlist(user)
    const items = await shortlist.getShortlist(user, date)
    expect(items.map(j => j.rank)).toEqual([1, 2])
  })

  test('never shows a job an earlier shortlist already showed', async () => {
    const user = await addUser()
    const old = await addJob(user, { score: 99 })
    await dbm.db.insert(schema.shortlistItems).values({ user_id: user, job_id: old, shortlist_date: '2026-01-01', rank: 1 })
    const items = await shortlist.getShortlist(user, await shortlist.ensureShortlist(user))
    expect(items).toHaveLength(0)
  })

  test('respects the person\'s minimum score', async () => {
    const user = await addUser()
    const { eq } = await import('drizzle-orm')
    await dbm.db.update(schema.profiles).set({ shortlist_min_score: 85 }).where(eq(schema.profiles.id, user))
    await addJob(user, { score: 80 })
    const high = await addJob(user, { score: 86 })
    const items = await shortlist.getShortlist(user, await shortlist.ensureShortlist(user))
    expect(items.map(j => j.id)).toEqual([high])
  })

  test('never includes another person\'s jobs', async () => {
    const mine = await addUser()
    const theirs = await addUser()
    await addJob(theirs, { score: 99 })
    const items = await shortlist.getShortlist(mine, await shortlist.ensureShortlist(mine))
    expect(items).toHaveLength(0)
  })
})

describe('decisions', () => {
  test('saving keeps the job pending and marks it saved', async () => {
    const user = await addUser()
    const id = await addJob(user)
    await actions.recordJobAction({ userId: user, job: (await job(id))!, action: 'saved', clientId: 'client-save-1' })
    expect(rules.decisionOf((await job(id))!)).toBe('saved')
  })

  test('the same client id cannot be stored twice', async () => {
    const user = await addUser()
    const id = await addJob(user)
    await actions.recordJobAction({ userId: user, job: (await job(id))!, action: 'skipped', clientId: 'client-dup-1' })
    await expect(actions.recordJobAction({ userId: user, job: (await job(id))!, action: 'skipped', clientId: 'client-dup-1' })).rejects.toThrow()
  })

  test('two people can use the same client id', async () => {
    const a = await addUser()
    const b = await addUser()
    await actions.recordJobAction({ userId: a, job: (await job(await addJob(a)))!, action: 'saved', clientId: 'client-shared-1' })
    await expect(actions.recordJobAction({ userId: b, job: (await job(await addJob(b)))!, action: 'saved', clientId: 'client-shared-1' })).resolves.toBeDefined()
  })

  test('the phone app keeps the AI\'s score reason when skipping', async () => {
    const user = await addUser()
    const id = await addJob(user, { score_reason: 'Strong React match' })
    await actions.recordJobAction({ userId: user, job: (await job(id))!, action: 'skipped', reason: 'salary', clientId: 'client-reason-1' })
    expect((await job(id))!.score_reason).toBe('Strong React match')
  })

  test('undoing a skip puts the job back in the list', async () => {
    const user = await addUser()
    const id = await addJob(user)
    await actions.recordJobAction({ userId: user, job: (await job(id))!, action: 'skipped', reason: 'stack', clientId: 'client-undo-1' })
    await actions.undoDecision(user, id, 'client-undo-1')
    expect(rules.decisionOf((await job(id))!)).toBe('pending')
  })

  test('undoing a skip removes the learned signal it made', async () => {
    const user = await addUser()
    const id = await addJob(user)
    await actions.recordJobAction({ userId: user, job: (await job(id))!, action: 'skipped', reason: 'stack', clientId: 'client-undo-2' })
    await actions.undoDecision(user, id, 'client-undo-2')
    const { eq } = await import('drizzle-orm')
    const signals = await dbm.db.query.learnedSignals.findMany({ where: eq(schema.learnedSignals.user_id, user) })
    expect(signals).toHaveLength(0)
  })

  test('undoing twice changes nothing the second time', async () => {
    const user = await addUser()
    const id = await addJob(user)
    await actions.recordJobAction({ userId: user, job: (await job(id))!, action: 'saved', clientId: 'client-undo-3' })
    await actions.undoDecision(user, id, 'client-undo-3')
    expect(await actions.undoDecision(user, id, 'client-undo-3')).toBe('already_undone')
  })

  test('an undone decision is still recognised if the app retries it', async () => {
    const user = await addUser()
    const id = await addJob(user)
    await actions.recordJobAction({ userId: user, job: (await job(id))!, action: 'saved', clientId: 'client-undo-4' })
    await actions.undoDecision(user, id, 'client-undo-4')
    expect(await actions.findDecision(user, 'client-undo-4')).toBeDefined()
  })

  test('someone else cannot undo my decision', async () => {
    const me = await addUser()
    const other = await addUser()
    const id = await addJob(me)
    await actions.recordJobAction({ userId: me, job: (await job(id))!, action: 'skipped', clientId: 'client-undo-5' })
    expect(await actions.undoDecision(other, id, 'client-undo-5')).toBe('not_found')
  })

  test('a save cannot be undone once the job was marked applied', async () => {
    const user = await addUser()
    const id = await addJob(user)
    await actions.recordJobAction({ userId: user, job: (await job(id))!, action: 'saved', clientId: 'client-undo-7' })
    await actions.recordJobAction({ userId: user, job: (await job(id))!, action: 'applied', clientId: 'client-undo-8' })
    expect(await actions.undoDecision(user, id, 'client-undo-7')).toBe('not_latest')
  })

  test('applied cannot be undone from the app', async () => {
    const user = await addUser()
    const id = await addJob(user)
    await actions.recordJobAction({ userId: user, job: (await job(id))!, action: 'applied', clientId: 'client-undo-6' })
    expect(await actions.undoDecision(user, id, 'client-undo-6')).toBe('not_undoable')
  })
})

describe('pipeline, skills gap, devices and deletion', () => {
  test('the saved list only holds my saved jobs', async () => {
    const me = await addUser()
    const other = await addUser()
    const mine = await addJob(me, { saved_at: '2026-12-12T06:00:00.000Z' })
    await addJob(other, { saved_at: '2026-12-12T06:00:00.000Z' })
    await addJob(me)
    const page = await queries.listPipeline(me, 'saved', 0)
    expect(page.jobs.map(j => j.id)).toEqual([mine])
  })

  test('a job belonging to someone else is not found', async () => {
    const me = await addUser()
    const other = await addUser()
    const theirs = await addJob(other)
    expect(await queries.getJobWithLetter(me, theirs)).toBeNull()
  })

  test('the skills gap counts missing skills across good recent matches', async () => {
    const user = await addUser()
    await addJob(user, { score: 90, missing_skills: ['Docker', 'AWS'] })
    await addJob(user, { missing_skills: ['docker'] })
    await addJob(user, { score: 30, missing_skills: ['Kubernetes'] })
    const gap = await queries.skillsGap(user, 7)
    expect(gap.skills.map(s => [s.skill, s.count])).toEqual([['Docker', 2], ['AWS', 1]])
  })

  test('a phone token moves to whoever signed in last', async () => {
    const a = await addUser()
    const b = await addUser()
    const token = 'ExponentPushToken[abcdefghij123]'
    await queries.registerDevice(a, { token, platform: 'android', appVersion: '1.0.0' })
    await queries.registerDevice(b, { token, platform: 'android', appVersion: '1.0.0' })
    expect(await queries.removeDevice(a, token)).toBe(false)
  })

  test('deleting an account removes its jobs', async () => {
    const user = await addUser()
    await addJob(user)
    await queries.deleteAccount(user, `${user}@example.com`)
    const { eq } = await import('drizzle-orm')
    expect(await dbm.db.query.jobs.findMany({ where: eq(schema.jobs.user_id, user) })).toHaveLength(0)
  })

  test('deleting an account leaves other people\'s jobs alone', async () => {
    const user = await addUser()
    const other = await addUser()
    await addJob(other)
    await queries.deleteAccount(user, `${user}@example.com`)
    const { eq } = await import('drizzle-orm')
    expect(await dbm.db.query.jobs.findMany({ where: eq(schema.jobs.user_id, other) })).toHaveLength(1)
  })
})
