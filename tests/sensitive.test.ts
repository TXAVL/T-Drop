import { describe, expect, it } from 'vitest'
import { findSensitive, isSensitive, maskSensitive } from '../shared/sensitive'

describe('sensitive data detection', () => {
  it('finds common tokens and keys', () => {
    expect(findSensitive('token: ghp_' + 'a1B2c3D4e5F6g7H8i9J0k1L2m3N4o5P6q7R8')[0].label).toBe('GitHub')
    expect(findSensitive('gsk_' + 'x'.repeat(48))[0].label).toBe('Groq')
    expect(findSensitive('AKIAIOSFODNN7EXAMPLE')[0].label).toBe('AWS')
    expect(findSensitive('eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjM0NTY3ODkwIn0.dozjgNryP4J3jVmNHl0w5N_XgL0n3I9PlFUP0THsR8U')[0].label).toBe('JWT')
    expect(findSensitive('-----BEGIN RSA PRIVATE KEY-----\nMIIEow\n-----END RSA PRIVATE KEY-----')[0].kind).toBe('privateKey')
  })

  it('accepts Luhn-valid card numbers only', () => {
    expect(isSensitive('card 4111 1111 1111 1111 exp')).toBe(true)
    expect(isSensitive('order 4111 1111 1111 1112')).toBe(false)
    expect(isSensitive('phone 0912345678, id 1234567890123')).toBe(false)
  })

  it('leaves ordinary text alone', () => {
    expect(isSensitive('Gửi báo cáo tiến độ lúc 9:00 sáng nhé')).toBe(false)
    expect(isSensitive('https://github.com/TXAVL/T-Drop/releases')).toBe(false)
  })

  it('masks only the secret and keeps a head and tail', () => {
    const tok = 'ghp_' + 'Z9y8X7w6V5u4T3s2R1q0P9o8N7m6L5k4J3i2'
    const out = maskSensitive(`repo token: ${tok} done`)
    expect(out.startsWith('repo token: ghp_')).toBe(true)
    expect(out).toContain('••••••••')
    expect(out).not.toContain(tok)
    expect(out.endsWith(`${tok.slice(-4)} done`)).toBe(true)
  })
})
