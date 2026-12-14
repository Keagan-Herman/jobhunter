import { chunk, readReceipts, readTickets, shortlistMessage } from '@/lib/push-rules'

describe('push rules', () => {
  test('the morning message counts the jobs and opens Today', () => {
    expect(shortlistMessage('ExponentPushToken[a]', 3)).toMatchObject({ to: 'ExponentPushToken[a]', title: '3 new matches today', data: { url: '/' }, channelId: 'daily' })
    expect(shortlistMessage('t', 1).title).toBe('A new match today')
  })

  test('chunks into batches Expo accepts', () => {
    expect(chunk([1, 2, 3, 4, 5], 2)).toEqual([[1, 2], [3, 4], [5]])
    expect(chunk([], 100)).toEqual([])
  })

  test('reads tickets in order and spots uninstalled apps', () => {
    const results = readTickets(['a', 'b', 'c'], {
      data: [
        { status: 'ok', id: 't1' },
        { status: 'error', message: 'not registered', details: { error: 'DeviceNotRegistered' } },
      ],
    })
    expect(results).toEqual([
      { token: 'a', ticketId: 't1', error: null, deviceGone: false },
      { token: 'b', ticketId: null, error: 'DeviceNotRegistered', deviceGone: true },
      { token: 'c', ticketId: null, error: 'no ticket', deviceGone: false },
    ])
    expect(readTickets(['a'], null)[0].ticketId).toBeNull()
  })

  test('reads receipts, leaving out ones not ready', () => {
    expect(readReceipts({ data: { t1: { status: 'ok' }, t2: { status: 'error', details: { error: 'DeviceNotRegistered' } } } })).toEqual([
      { ticketId: 't1', ok: true, error: null, deviceGone: false },
      { ticketId: 't2', ok: false, error: 'DeviceNotRegistered', deviceGone: true },
    ])
    expect(readReceipts({ errors: [] })).toEqual([])
  })
})
