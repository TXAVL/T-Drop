/**
 * Detects secrets in copied text (API keys, access tokens, private keys, card numbers)
 * so the shelf can mask them and, if the user wants, erase them after a while.
 * Shared by the renderer (masking) and the main process (auto-erase).
 *
 * Only shapes that are hard to hit by accident are matched: a known prefix, a fixed
 * structure (JWT, PEM block), or a Luhn-valid card number. Ordinary words never match.
 */

export type SensitiveKind = 'apiKey' | 'token' | 'privateKey' | 'card'

export interface SensitiveMatch {
  kind: SensitiveKind
  /** Short human label for the detected format, e.g. "GitHub". */
  label: string
  start: number
  end: number
}

interface Rule {
  kind: SensitiveKind
  label: string
  re: RegExp
}

const RULES: Rule[] = [
  { kind: 'privateKey', label: 'Private key', re: /-----BEGIN (?:[A-Z0-9]+ )*PRIVATE KEY-----[\s\S]*?(?:-----END (?:[A-Z0-9]+ )*PRIVATE KEY-----|$)/g },
  { kind: 'token', label: 'GitHub', re: /\b(?:gh[pousr]_[A-Za-z0-9]{30,}|github_pat_[A-Za-z0-9_]{40,})\b/g },
  { kind: 'apiKey', label: 'Anthropic', re: /\bsk-ant-[A-Za-z0-9_-]{20,}/g },
  { kind: 'apiKey', label: 'OpenAI', re: /\bsk-(?:proj-|svcacct-)?[A-Za-z0-9_-]{32,}/g },
  { kind: 'apiKey', label: 'OpenRouter', re: /\bsk-or-v1-[a-f0-9]{48,}\b/g },
  { kind: 'apiKey', label: 'Groq', re: /\bgsk_[A-Za-z0-9]{40,}\b/g },
  { kind: 'apiKey', label: 'Google', re: /\b(?:AIza[0-9A-Za-z_-]{35}|AQ\.Ab[0-9A-Za-z_-]{30,})/g },
  { kind: 'apiKey', label: 'AWS', re: /\b(?:AKIA|ASIA)[0-9A-Z]{16}\b/g },
  { kind: 'apiKey', label: 'Stripe', re: /\b(?:sk|rk)_(?:live|test)_[0-9A-Za-z]{20,}\b/g },
  { kind: 'token', label: 'Slack', re: /\bxox[abprs]-[0-9A-Za-z-]{10,}/g },
  { kind: 'token', label: 'Discord', re: /\b[MNO][A-Za-z0-9_-]{23,27}\.[A-Za-z0-9_-]{6}\.[A-Za-z0-9_-]{27,40}\b/g },
  { kind: 'token', label: 'JWT', re: /\beyJ[A-Za-z0-9_-]{8,}\.eyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}/g },
  { kind: 'token', label: 'npm', re: /\bnpm_[A-Za-z0-9]{36}\b/g },
  { kind: 'token', label: 'Telegram', re: /\b\d{8,10}:AA[A-Za-z0-9_-]{33}\b/g }
]

const CARD_RE = /\b(?:\d[ -]?){13,19}\b/g

function luhn(digits: string): boolean {
  let sum = 0
  let double = false
  for (let i = digits.length - 1; i >= 0; i--) {
    let d = digits.charCodeAt(i) - 48
    if (double) {
      d *= 2
      if (d > 9) d -= 9
    }
    sum += d
    double = !double
  }
  return sum % 10 === 0
}

/** Every secret in `text`, in order, without overlaps. */
export function findSensitive(text: string): SensitiveMatch[] {
  if (!text || text.length < 12) return []
  const found: SensitiveMatch[] = []
  for (const r of RULES) {
    r.re.lastIndex = 0
    for (const m of text.matchAll(r.re)) {
      found.push({ kind: r.kind, label: r.label, start: m.index!, end: m.index! + m[0].length })
    }
  }
  CARD_RE.lastIndex = 0
  for (const m of text.matchAll(CARD_RE)) {
    const digits = m[0].replace(/\D/g, '')
    if (digits.length >= 13 && digits.length <= 19 && !/^(\d)\1+$/.test(digits) && luhn(digits)) {
      found.push({ kind: 'card', label: 'Card', start: m.index!, end: m.index! + m[0].trimEnd().length })
    }
  }
  found.sort((a, b) => a.start - b.start || b.end - a.end)
  const out: SensitiveMatch[] = []
  for (const f of found) {
    const last = out[out.length - 1]
    if (!last || f.start >= last.end) out.push(f)
  }
  return out
}

export function isSensitive(text: string): boolean {
  return findSensitive(text).length > 0
}

/** Mask one secret: keep a short head and tail so the user can still tell which one it is. */
export function maskSecret(secret: string, kind: SensitiveKind): string {
  if (kind === 'privateKey') {
    const head = secret.match(/^-----BEGIN [^-]+-----/)?.[0] ?? '-----BEGIN PRIVATE KEY-----'
    return `${head} ••••••••`
  }
  if (kind === 'card') {
    const digits = secret.replace(/\D/g, '')
    return `•••• •••• •••• ${digits.slice(-4)}`
  }
  if (secret.length <= 12) return '•'.repeat(secret.length)
  const head = Math.min(6, Math.floor(secret.length / 5))
  return `${secret.slice(0, head)}••••••••${secret.slice(-4)}`
}

/** `text` with every secret masked (the rest of the text stays readable). */
export function maskSensitive(text: string, matches = findSensitive(text)): string {
  if (matches.length === 0) return text
  let out = ''
  let at = 0
  for (const m of matches) {
    out += text.slice(at, m.start) + maskSecret(text.slice(m.start, m.end), m.kind)
    at = m.end
  }
  return out + text.slice(at)
}

/** Auto-erase choices for unpinned secrets, in minutes (0 = keep). */
export const SENSITIVE_ERASE_CHOICES = [0, 5, 15, 60] as const
