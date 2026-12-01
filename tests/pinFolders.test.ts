import { describe, expect, it } from 'vitest'
import { normalizePinFolders, PIN_FOLDER_MAX } from '../shared/types'
import { normalizeFolderId } from '../shared/itemMeta'

describe('pinned folders', () => {
  it('keeps well-formed folders and fixes or drops the rest', () => {
    const out = normalizePinFolders([
      { id: 'f-work', name: '  Công   việc ', color: '#22c55e' },
      { id: 'f-work', name: 'dup', color: '#000000' },
      { id: 'BAD ID', name: 'x', color: '#000000' },
      { id: 'f-empty', name: '   ', color: '#000000' },
      { id: 'f-color', name: 'Wifi', color: 'red' },
      null
    ])
    expect(out).toHaveLength(2)
    expect(out[0]).toEqual({ id: 'f-work', name: 'Công việc', color: '#22c55e' })
    expect(out[1].color).toMatch(/^#[0-9a-f]{6}$/i)
    expect(normalizePinFolders('nope')).toEqual([])
  })

  it('caps the number of folders and the name length', () => {
    const many = Array.from({ length: 20 }, (_, i) => ({ id: `f-${i}`, name: 'N'.repeat(40), color: '#3b82f6' }))
    const out = normalizePinFolders(many)
    expect(out).toHaveLength(PIN_FOLDER_MAX)
    expect(out[0].name).toHaveLength(24)
  })

  it('accepts only safe folder ids on items', () => {
    expect(normalizeFolderId('f-abc123')).toBe('f-abc123')
    expect(normalizeFolderId('../etc')).toBeUndefined()
    expect(normalizeFolderId(null)).toBeUndefined()
  })
})
