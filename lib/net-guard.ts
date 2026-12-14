// Pure: is an IP address one a server-side fetch must never reach (this machine, the local network,
// cloud metadata)? Used before fetching a link a user pasted.

function ipv4Parts(address: string): number[] | null {
  const parts = address.split('.')
  if (parts.length !== 4) return null
  const numbers = parts.map(Number)
  return numbers.every(n => Number.isInteger(n) && n >= 0 && n <= 255) ? numbers : null
}

function privateIpv4([a, b]: number[]): boolean {
  return a === 0 || a === 10 || a === 127 || a >= 224 ||
    (a === 100 && b >= 64 && b <= 127) ||
    (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 168) ||
    (a === 192 && b === 0) ||
    (a === 198 && (b === 18 || b === 19))
}

export function isPrivateAddress(address: string): boolean {
  const v4 = ipv4Parts(address)
  if (v4) return privateIpv4(v4)

  const groups = ipv6Groups(address.toLowerCase().replace(/^\[|\]$/g, ''))
  if (!groups) return true // not an IP we understand: refuse

  const embedded = (hi: number, lo: number) => privateIpv4([hi >> 8, hi & 255, lo >> 8, lo & 255])
  const [first, second] = groups
  if (groups.slice(0, 5).every(g => g === 0)) {
    // ::, ::1 and IPv4-compatible (::a.b.c.d) are all local; IPv4-mapped (::ffff:a.b.c.d) is judged by its IPv4
    if (groups[5] === 0) return true
    if (groups[5] === 0xffff) return embedded(groups[6], groups[7])
  }
  if (first === 0x64 && second === 0xff9b && groups.slice(2, 6).every(g => g === 0)) return embedded(groups[6], groups[7]) // NAT64
  if (first === 0x2002) return embedded(second, groups[2]) // 6to4
  if (first === 0x2001 && second === 0) return true // Teredo
  return (first & 0xfe00) === 0xfc00 || (first & 0xffc0) === 0xfe80 || (first & 0xffc0) === 0xfec0 || (first & 0xff00) === 0xff00
}

// Eight 16-bit groups, or null when the text is not a valid IPv6 address.
function ipv6Groups(text: string): number[] | null {
  if (!text.includes(':')) return null
  let body = text
  const dotted = body.match(/^(.*:)(\d+\.\d+\.\d+\.\d+)$/)
  if (dotted) {
    const v4 = ipv4Parts(dotted[2])
    if (!v4) return null
    body = `${dotted[1]}${((v4[0] << 8) | v4[1]).toString(16)}:${((v4[2] << 8) | v4[3]).toString(16)}`
  }
  const halves = body.split('::')
  if (halves.length > 2) return null
  const parse = (part: string) => (part ? part.split(':') : [])
  const head = parse(halves[0])
  const tail = halves.length === 2 ? parse(halves[1]) : []
  const missing = 8 - head.length - tail.length
  if (halves.length === 2 ? missing < 1 : missing !== 0) return null
  const all = [...head, ...Array(halves.length === 2 ? missing : 0).fill('0'), ...tail]
  const numbers = all.map(g => (/^[0-9a-f]{1,4}$/.test(g) ? parseInt(g, 16) : NaN))
  return numbers.every(n => !Number.isNaN(n)) ? numbers : null
}
