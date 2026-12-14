import { isPrivateAddress } from '@/lib/net-guard'

describe('isPrivateAddress', () => {
  test('refuses this machine, the local network and cloud metadata', () => {
    for (const address of ['127.0.0.1', '10.1.2.3', '172.16.0.1', '192.168.1.1', '169.254.169.254', '100.64.0.1', '0.0.0.0', '::1', '::', 'fd00::1', 'fe80::1', '::ffff:127.0.0.1', '::7f00:1', '::127.0.0.1', '64:ff9b::7f00:1', '2002:7f00:1::1', 'fec0::1', '2001:0:1::1']) {
      expect(isPrivateAddress(address)).toBe(true)
    }
  })

  test('allows public addresses', () => {
    for (const address of ['8.8.8.8', '104.16.0.1', '172.32.0.1', '2606:4700::1111', '64:ff9b::808:808', '2002:808:808::1', '::ffff:8.8.8.8']) {
      expect(isPrivateAddress(address)).toBe(false)
    }
  })

  test('refuses anything it cannot read', () => {
    expect(isPrivateAddress('not an address')).toBe(true)
  })
})
