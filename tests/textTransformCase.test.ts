import { describe, expect, it } from 'vitest'
import { nextCase, toBoldUnicode, toSentenceCase } from '../src/lib/textTransform'

describe('text case tools', () => {
  it('sentence case capitalizes each sentence and line', () => {
    expect(toSentenceCase('HELLO WORLD. how ARE you? fine\nnew LINE')).toBe('Hello world. How are you? Fine\nNew line')
    expect(toSentenceCase('xin CHÀO. đây là T-DROP')).toBe('Xin chào. Đây là t-drop')
  })

  it('bold keeps accents and leaves other characters alone', () => {
    expect(toBoldUnicode('Ab 9!')).toBe('𝐀𝐛 𝟗!')
    const vi = toBoldUnicode('Việt')
    expect(vi.startsWith('𝐕𝐢')).toBe(true)
    expect(vi.normalize('NFD')).toContain('\u0302')
  })

  it('the card cycle goes UPPER → lower → Sentence → Title → UPPER', () => {
    const s1 = nextCase('hello there. general kenobi')
    expect(s1).toBe('Hello there. General kenobi')
    const s2 = nextCase(s1)
    expect(s2).toBe('Hello There. General Kenobi')
    const s3 = nextCase(s2)
    expect(s3).toBe('HELLO THERE. GENERAL KENOBI')
    expect(nextCase(s3)).toBe('hello there. general kenobi')
    expect(nextCase('123 !!')).toBe('123 !!')
  })
})
