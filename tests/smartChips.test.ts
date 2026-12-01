import { describe, expect, it } from 'vitest'
import { findSmartChips } from '../src/lib/smartChips'

describe('smart chips', () => {
  it('finds one-time codes next to a keyword', () => {
    expect(findSmartChips('Mã xác thực của bạn là 482913. Không chia sẻ mã này.')).toEqual([{ kind: 'otp', value: '482913' }])
    expect(findSmartChips('Your verification code: 0731')[0]).toEqual({ kind: 'otp', value: '0731' })
  })

  it('does not take years or prices for codes', () => {
    expect(findSmartChips('Meeting moved to 15/12/2026 at 9:30, budget 25000000 VND for the whole team this quarter').find((c) => c.kind === 'otp')).toBeUndefined()
  })

  it('finds emails, links and phone numbers', () => {
    const chips = findSmartChips('Liên hệ anh Tùng: tung.nguyen@txa.dev hoặc 0912 345 678, xem https://txa.dev/t-drop.')
    expect(chips).toContainEqual({ kind: 'email', value: 'tung.nguyen@txa.dev' })
    expect(chips).toContainEqual({ kind: 'phone', value: '0912 345 678' })
    expect(chips).toContainEqual({ kind: 'url', value: 'https://txa.dev/t-drop' })
  })

  it('stays quiet on plain text and on a card that is only the value', () => {
    expect(findSmartChips('Gửi báo cáo tiến độ lúc chín giờ sáng')).toEqual([])
    expect(findSmartChips('someone@example.com')).toEqual([])
  })
})
