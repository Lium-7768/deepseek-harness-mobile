import { describe, expect, it } from 'vitest'
import { isLocalNetworkHost, normalizeGatewayUrl } from '@/api/mobile-api'

describe('gateway address checks', () => {
  it('accepts plain http only on the local network', () => {
    const local = ['127.0.0.1', 'localhost', '10.0.2.2', '192.168.1.29', '172.20.0.5', '100.101.1.2', '[::1]']
    for (const host of local) expect(isLocalNetworkHost(host)).toBe(true)
    const external = ['8.8.8.8', '172.32.0.1', 'example.com', 'abc.trycloudflare.com', 'mac.local', '192.168.1.999']
    for (const host of external) expect(isLocalNetworkHost(host)).toBe(false)
  })

  it('refuses a public plain-http address before any secret is sent', () => {
    expect(() => normalizeGatewayUrl('http://example.com', 'invalid')).toThrow(/https/)
    expect(normalizeGatewayUrl('http://192.168.1.29:57748/', 'invalid')).toBe('http://192.168.1.29:57748')
  })

  it('keeps a path prefix but drops credentials, query and fragment', () => {
    expect(normalizeGatewayUrl(' https://user:pw@desktop.example.test/mobile/?a=1#x ', 'invalid')).toBe(
      'https://desktop.example.test/mobile',
    )
  })

  it('reports an unparsable address with the caller text', () => {
    expect(() => normalizeGatewayUrl('not a url', 'invalid address')).toThrow('invalid address')
    expect(() => normalizeGatewayUrl('ftp://desktop.example.test', 'invalid address')).toThrow('invalid address')
  })
})
