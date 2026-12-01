/**
 * Text transformation & metrics utilities for T-Drop Text Studio.
 */

export function toUpper(text: string): string {
  return text.toUpperCase()
}

export function toLower(text: string): string {
  return text.toLowerCase()
}

export function toTitleCase(text: string): string {
  return text.replace(
    /\b[\p{L}\p{N}]+/gu,
    (txt) => txt.charAt(0).toUpperCase() + txt.slice(1).toLowerCase()
  )
}

export function toCamelCase(text: string): string {
  const words = text
    .trim()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .split(/\s+/)
    .filter(Boolean)

  if (words.length === 0) return ''

  return words
    .map((word, index) => {
      const lower = word.toLowerCase()
      if (index === 0) return lower
      return lower.charAt(0).toUpperCase() + lower.slice(1)
    })
    .join('')
}

export function toCleanSpace(text: string): string {
  return text
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .split('\n')
    .map((line) => line.replace(/[ \t]+/g, ' ').trim())
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
}

export interface TextStats {
  characters: number
  charactersNoSpaces: number
  words: number
  lines: number
}

export function getTextStats(text: string): TextStats {
  const clean = text.replace(/\r\n/g, '\n').replace(/\r/g, '\n')
  const characters = clean.length
  const charactersNoSpaces = clean.replace(/\s/g, '').length
  const words = clean.trim().length === 0 ? 0 : clean.trim().split(/\s+/).length
  const lines = clean.length === 0 ? 0 : clean.split('\n').length

  return {
    characters,
    charactersNoSpaces,
    words,
    lines
  }
}

/**
 * Sentence case: lower-case everything, then capitalize the first letter of the text
 * and of every sentence (after . ! ? … followed by space, and after each line break).
 */
export function toSentenceCase(text: string): string {
  const lower = text.toLocaleLowerCase()
  return lower.replace(/(^\s*|[.!?…]\s+|\n\s*)(\p{L})/gu, (_m, lead: string, ch: string) => lead + ch.toLocaleUpperCase())
}

const BOLD_UPPER = 0x1d400
const BOLD_LOWER = 0x1d41a
const BOLD_DIGIT = 0x1d7ce

/**
 * "Bold" for places without formatting (chat, social posts): Latin letters and digits become
 * Mathematical Bold characters. Text is decomposed first so accents (Vietnamese and others)
 * stay on the bold letter as combining marks; anything else is left as it is.
 */
export function toBoldUnicode(text: string): string {
  let out = ''
  for (const ch of text.normalize('NFD')) {
    const c = ch.codePointAt(0)!
    if (c >= 65 && c <= 90) out += String.fromCodePoint(BOLD_UPPER + c - 65)
    else if (c >= 97 && c <= 122) out += String.fromCodePoint(BOLD_LOWER + c - 97)
    else if (c >= 48 && c <= 57) out += String.fromCodePoint(BOLD_DIGIT + c - 48)
    else out += ch
  }
  return out
}

/** The next case in the card's Aa cycle: UPPER → lower → Sentence → Title → UPPER. */
export function nextCase(text: string): string {
  const upper = toUpper(text)
  const lower = toLower(text)
  if (upper === lower) return text
  if (text === upper) return lower
  if (text === lower) return toSentenceCase(text)
  if (text === toSentenceCase(text)) return toTitleCase(text)
  return upper
}
