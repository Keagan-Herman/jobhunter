// Expo push for the phone app: the morning message and how to read Expo's answers. Pure, so it is
// tested without the network. lib/push.ts does the sending.

export const EXPO_SEND_URL = 'https://exp.host/--/api/v2/push/send'
export const EXPO_RECEIPTS_URL = 'https://exp.host/--/api/v2/push/getReceipts'
export const EXPO_BATCH = 100 // Expo takes at most 100 messages per request

export interface PushMessage {
  to: string
  title: string
  body: string
  data: { url: string }
  sound: 'default'
  channelId: string
  priority: 'high'
}

// The app opens `data.url` with its router, so it must be an app path, never a web address.
export function shortlistMessage(token: string, count: number): PushMessage {
  return {
    to: token,
    title: count === 1 ? 'A new match today' : `${count} new matches today`,
    body: count === 1 ? 'One job made your shortlist. Swipe it in the app.' : `${count} jobs made your shortlist. Swipe them in the app.`,
    data: { url: '/' },
    sound: 'default',
    channelId: 'daily',
    priority: 'high',
  }
}

export function chunk<T>(items: T[], size: number): T[][] {
  const out: T[][] = []
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size))
  return out
}

export interface TicketResult {
  token: string
  ticketId: string | null
  error: string | null
  deviceGone: boolean // the token no longer works: stop sending to it
}

type Ticket = { status?: unknown; id?: unknown; message?: unknown; details?: { error?: unknown } }

// Expo answers a send with one ticket per message, in the same order.
export function readTickets(tokens: string[], body: unknown): TicketResult[] {
  const data = body && typeof body === 'object' ? (body as { data?: unknown }).data : null
  const tickets = Array.isArray(data) ? (data as Ticket[]) : []
  return tokens.map((token, i) => {
    const t = tickets[i]
    if (!t) return { token, ticketId: null, error: 'no ticket', deviceGone: false }
    if (t.status === 'ok' && typeof t.id === 'string') return { token, ticketId: t.id, error: null, deviceGone: false }
    const code = typeof t.details?.error === 'string' ? t.details.error : null
    const message = typeof t.message === 'string' ? t.message.slice(0, 200) : 'error'
    return { token, ticketId: null, error: code ?? message, deviceGone: code === 'DeviceNotRegistered' }
  })
}

export interface ReceiptResult {
  ticketId: string
  ok: boolean
  error: string | null
  deviceGone: boolean
}

// Receipts come back as { data: { [ticketId]: { status, details } } }. A ticket with no receipt yet is
// left out, so it is checked again next time.
export function readReceipts(body: unknown): ReceiptResult[] {
  const data = body && typeof body === 'object' ? (body as { data?: unknown }).data : null
  if (!data || typeof data !== 'object') return []
  return Object.entries(data as Record<string, Ticket>).map(([ticketId, r]) => {
    const code = typeof r?.details?.error === 'string' ? r.details.error : null
    return { ticketId, ok: r?.status === 'ok', error: r?.status === 'ok' ? null : code ?? 'error', deviceGone: code === 'DeviceNotRegistered' }
  })
}
