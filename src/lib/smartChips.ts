/**
 * Pulls the parts of a text card people usually want on their own (a one-time code, an
 * email address, a phone number, a link) so each can be copied with one click.
 */
export type ChipKind = 'otp' | 'email' | 'phone' | 'url'

export interface SmartChip {
  kind: ChipKind
  /** What is copied. */
  value: string
}

const EMAIL_RE = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g
const URL_RE = /\b(?:https?:\/\/|www\.)[^\s<>"')\]]+/gi
// Vietnamese mobile/landline (0xxx / +84) and international numbers written with a +
const PHONE_RE = /(?:\+84|\b0)(?:[\s.-]?\d){8,10}\b|\+\d{1,3}(?:[\s.-]?\d){6,13}\b/g
// \b only knows ASCII letters, so "mã" needs Unicode-aware edges
const OTP_WORDS = /(?<!\p{L})(?:otp|code|codes|pin|passcode|verification|verify|mã|xác\s*(?:thực|minh|nhận))(?!\p{L})/iu
// 4–8 digits standing alone: not part of a date, time, price or decimal (a sentence's full stop is fine)
const DIGITS_RE = /(?<![\d.,:/-])\d{4,8}(?![\d,:/-]|\.\d)/g

const MAX_CHIPS = 4

export function findSmartChips(text: string): SmartChip[] {
  if (!text || text.length > 2000) return []
  const chips: SmartChip[] = []
  const seen = new Set<string>()
  const add = (kind: ChipKind, value: string) => {
    const v = value.replace(/[.,;:!?]+$/, '')
    if (!v || seen.has(v) || chips.length >= MAX_CHIPS) return
    seen.add(v)
    chips.push({ kind, value: v })
  }

  // A one-time code: digits next to a word like "code" / "mã", or the only number in a short message.
  const codes = [...text.matchAll(DIGITS_RE)].map((m) => m[0])
  if (codes.length > 0 && (OTP_WORDS.test(text) || (text.length <= 60 && codes.length === 1))) {
    add('otp', codes[0])
  }
  for (const m of text.matchAll(EMAIL_RE)) add('email', m[0])
  const withoutEmails = text.replace(EMAIL_RE, ' ')
  for (const m of withoutEmails.matchAll(URL_RE)) add('url', m[0])
  for (const m of text.replace(URL_RE, ' ').matchAll(PHONE_RE)) {
    const v = m[0].trim()
    if (!codes.includes(v)) add('phone', v)
  }
  // a card that is nothing but the chip itself needs no chip
  if (chips.length === 1 && chips[0].value === text.trim()) return []
  return chips
}
