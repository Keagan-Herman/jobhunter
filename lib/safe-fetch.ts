import { lookup } from 'dns/promises'
import { isIP } from 'net'
import { isPrivateAddress } from '@/lib/net-guard'

const MAX_BYTES = 2_000_000
const MAX_REDIRECTS = 3
const TIMEOUT_MS = 10_000

async function assertPublicHost(url: URL): Promise<void> {
  if (url.protocol !== 'https:' && url.protocol !== 'http:') throw new Error('Only web links can be scored')
  if (url.username || url.password) throw new Error('Links with a username or password are not allowed')
  if (url.port && url.port !== '80' && url.port !== '443') throw new Error('That link uses an unusual port')
  const host = url.hostname.replace(/^\[|\]$/g, '')
  const addresses = isIP(host) ? [{ address: host }] : await lookup(host, { all: true })
  if (!addresses.length || addresses.some(a => isPrivateAddress(a.address))) {
    throw new Error('That link points to a private address')
  }
}

// Fetches a page a user pasted without letting it reach this server's own network: every hop's host
// must resolve to public addresses, redirects are followed by hand, and the body is capped.
// The address is checked just before each request, so a host that changes its DNS answer in between
// could still slip through; on Vercel there is no private network worth reaching, so that is accepted.
export async function safeFetchText(input: string, accept = 'text/html,application/json'): Promise<{ url: string; body: string; contentType: string }> {
  let url = new URL(input)
  const deadline = AbortSignal.timeout(TIMEOUT_MS)

  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    await assertPublicHost(url)
    const res = await fetch(url, {
      redirect: 'manual',
      signal: deadline,
      headers: { Accept: accept, 'User-Agent': 'Mozilla/5.0 (compatible; JobHunter link scorer)' },
    })
    if (res.status >= 300 && res.status < 400) {
      const location = res.headers.get('location')
      if (!location) throw new Error('The link redirected nowhere')
      url = new URL(location, url)
      continue
    }
    if (!res.ok) throw new Error(`The site answered ${res.status}`)

    const reader = res.body?.getReader()
    if (!reader) return { url: url.toString(), body: '', contentType: res.headers.get('content-type') || '' }
    const chunks: Uint8Array[] = []
    let size = 0
    while (true) {
      const { done, value } = await reader.read()
      if (done) break
      size += value.byteLength
      if (size > MAX_BYTES) {
        await reader.cancel()
        break
      }
      chunks.push(value)
    }
    const body = new TextDecoder().decode(Buffer.concat(chunks))
    return { url: url.toString(), body, contentType: res.headers.get('content-type') || '' }
  }
  throw new Error('The link redirected too many times')
}
