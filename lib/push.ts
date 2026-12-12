import { v4 as uuidv4 } from 'uuid'
import { and, eq, inArray, isNull, lt } from 'drizzle-orm'
import { db } from '@/lib/db'
import { devices, jobs, profiles, pushLog, shortlistItems } from '@/lib/db/schema'
import { withTimeout } from '@/lib/timeout'
import {
  chunk, EXPO_BATCH, EXPO_RECEIPTS_URL, EXPO_SEND_URL, readReceipts, readTickets, shortlistMessage,
} from '@/lib/push-rules'

export type PushOutcome = 'off' | 'no_devices' | 'nothing_new' | 'already_sent' | `sent ${number}` | `error: ${string}`

async function expo(url: string, body: unknown): Promise<unknown> {
  const headers: Record<string, string> = { 'Content-Type': 'application/json', Accept: 'application/json' }
  // Optional: with "enhanced push security" on in Expo, only requests with this token are accepted.
  if (process.env.EXPO_ACCESS_TOKEN) headers.Authorization = `Bearer ${process.env.EXPO_ACCESS_TOKEN}`
  const res = await withTimeout(fetch(url, { method: 'POST', headers, body: JSON.stringify(body) }), 10_000, 'Expo push')
  const data: unknown = await res.json().catch(() => null)
  if (!res.ok) {
    const message = data && typeof data === 'object' && 'errors' in data ? JSON.stringify((data as { errors: unknown }).errors).slice(0, 200) : `HTTP ${res.status}`
    throw new Error(message)
  }
  return data
}

// The morning notification: one per phone per day, only when today's shortlist has a job still to swipe.
export async function pushShortlist(userId: string, date: string, now = new Date()): Promise<PushOutcome> {
  const profile = await db.query.profiles.findFirst({ where: eq(profiles.id, userId), columns: { push_enabled: true } })
  if (!profile || profile.push_enabled === false) return 'off'

  const phones = await db.select({ id: devices.id, token: devices.expo_push_token })
    .from(devices)
    .where(and(eq(devices.user_id, userId), isNull(devices.disabled_at)))
  if (phones.length === 0) return 'no_devices'

  const todo = await db.select({ id: jobs.id })
    .from(shortlistItems)
    .innerJoin(jobs, eq(jobs.id, shortlistItems.job_id))
    .where(and(
      eq(shortlistItems.user_id, userId),
      eq(shortlistItems.shortlist_date, date),
      eq(jobs.user_id, userId),
      eq(jobs.status, 'pending'),
      isNull(jobs.saved_at),
    ))
  if (todo.length === 0) return 'nothing_new'

  const sentToday = await db.select({ device: pushLog.device_id })
    .from(pushLog)
    .where(and(eq(pushLog.user_id, userId), eq(pushLog.shortlist_date, date)))
  const done = new Set(sentToday.map(r => r.device))
  const targets = phones.filter(p => !done.has(p.id))
  if (targets.length === 0) return 'already_sent'

  // Claim each phone for today before sending, so two overlapping runs can't both send.
  const claimed: typeof targets = []
  for (const phone of targets) {
    const inserted = await db.insert(pushLog)
      .values({ id: uuidv4(), user_id: userId, device_id: phone.id, shortlist_date: date, status: 'sending', created_at: now.toISOString() })
      .onConflictDoNothing()
      .returning({ id: pushLog.id })
    if (inserted.length > 0) claimed.push(phone)
  }
  if (claimed.length === 0) return 'already_sent'

  let sent = 0
  try {
    for (const batch of chunk(claimed, EXPO_BATCH)) {
      const tokens = batch.map(p => p.token)
      const answer = await expo(EXPO_SEND_URL, tokens.map(t => shortlistMessage(t, todo.length)))
      const results = readTickets(tokens, answer)
      for (const [i, r] of results.entries()) {
        const phone = batch[i]
        await db.update(pushLog)
          .set({ status: r.ticketId ? 'sent' : 'error', ticket_id: r.ticketId, error: r.error })
          .where(and(eq(pushLog.device_id, phone.id), eq(pushLog.shortlist_date, date)))
        if (r.deviceGone) await db.update(devices).set({ disabled_at: now.toISOString() }).where(eq(devices.id, phone.id))
        if (r.ticketId) sent++
      }
    }
  } catch (err) {
    // Release unsent claims so the next run can try again.
    await db.delete(pushLog).where(and(
      eq(pushLog.user_id, userId), eq(pushLog.shortlist_date, date), eq(pushLog.status, 'sending'),
    ))
    return `error: ${err instanceof Error ? err.message : String(err)}`
  }
  return `sent ${sent}`
}

const RECEIPT_DELAY_MS = 15 * 60 * 1000 // Expo's receipts are ready about 15 minutes after sending

// Reads Expo's receipts for earlier sends and stops sending to phones that uninstalled the app.
export async function checkReceipts(now = new Date(), limit = 300): Promise<number> {
  const due = await db.select({ id: pushLog.id, ticket: pushLog.ticket_id, device: pushLog.device_id })
    .from(pushLog)
    .where(and(
      eq(pushLog.status, 'sent'),
      isNull(pushLog.receipt_checked_at),
      lt(pushLog.created_at, new Date(now.getTime() - RECEIPT_DELAY_MS).toISOString()),
    ))
    .limit(limit)
  const withTicket = due.filter((r): r is typeof r & { ticket: string } => Boolean(r.ticket))
  let checked = 0
  for (const batch of chunk(withTicket, 300)) {
    const answer = await expo(EXPO_RECEIPTS_URL, { ids: batch.map(r => r.ticket) })
    const receipts = new Map(readReceipts(answer).map(r => [r.ticketId, r]))
    const gone: string[] = []
    for (const row of batch) {
      const receipt = receipts.get(row.ticket)
      if (!receipt) continue // not ready yet
      await db.update(pushLog)
        .set({ receipt_checked_at: now.toISOString(), status: receipt.ok ? 'delivered' : 'failed', error: receipt.error })
        .where(eq(pushLog.id, row.id))
      if (receipt.deviceGone) gone.push(row.device)
      checked++
    }
    if (gone.length) await db.update(devices).set({ disabled_at: now.toISOString() }).where(inArray(devices.id, gone))
  }
  return checked
}
