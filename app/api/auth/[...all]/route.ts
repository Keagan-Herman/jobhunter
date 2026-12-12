import { toNextJsHandler } from 'better-auth/next-js'
import { NextResponse } from 'next/server'
import { getAuth, authEnabled } from '@/lib/auth'
import { initDb } from '@/lib/db'

type Method = 'GET' | 'POST'

async function handle(method: Method, request: Request) {
  if (!authEnabled()) {
    return NextResponse.json({ error: 'Sign-in is not set up on this deployment.' }, { status: 404 })
  }
  await initDb()
  return toNextJsHandler(getAuth())[method](request)
}

export const GET = (request: Request) => handle('GET', request)
export const POST = (request: Request) => handle('POST', request)
