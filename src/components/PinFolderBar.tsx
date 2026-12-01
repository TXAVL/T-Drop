/**
 * Folders for pinned items: a row of pills above the pinned cards ("All", one per folder,
 * "+" to make a new one). Picking a pill shows only that folder's pins. A folder is
 * removed with a second click on its ×; its pins simply go back to "no folder".
 */
import { useEffect, useRef, useState } from 'react'
import type { PinFolder } from '../../shared/types'
import { PIN_FOLDER_COLORS, PIN_FOLDER_MAX } from '../../shared/types'
import { useTranslation } from '../i18n'
import { playButtonClickSound } from '../lib/soundEffects'
import { acquireKeyboard, releaseKeyboard } from '../lib/keyboardFocus'

const FOCUS_OWNER = 'pin-folder-name'

export function PinFolderBar({
  folders,
  counts,
  active,
  onSelect,
  onCreate,
  onDelete
}: {
  folders: PinFolder[]
  /** Pinned items per folder id ('' = all pins). */
  counts: Record<string, number>
  /** Selected folder id, or null for all pins. */
  active: string | null
  onSelect: (id: string | null) => void
  onCreate: (name: string, color: string) => void
  onDelete: (id: string) => void
}) {
  const { t } = useTranslation()
  const [adding, setAdding] = useState(false)
  const [name, setName] = useState('')
  const [armedDelete, setArmedDelete] = useState<string | null>(null)
  const inputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (!adding) return
    let alive = true
    void acquireKeyboard(FOCUS_OWNER).then(() => {
      if (alive) inputRef.current?.focus()
    })
    return () => {
      alive = false
      releaseKeyboard(FOCUS_OWNER)
    }
  }, [adding])

  useEffect(() => {
    if (!armedDelete) return
    const id = window.setTimeout(() => setArmedDelete(null), 2500)
    return () => window.clearTimeout(id)
  }, [armedDelete])

  const submit = () => {
    const clean = name.replace(/\s+/g, ' ').trim()
    if (clean) onCreate(clean, PIN_FOLDER_COLORS[folders.length % PIN_FOLDER_COLORS.length])
    setName('')
    setAdding(false)
  }

  const pill = (id: string | null, label: string, color?: string) => {
    const on = active === id
    const count = counts[id ?? ''] ?? 0
    return (
      <button
        key={id ?? 'all'}
        type="button"
        className={`pin-folder-pill${on ? ' active' : ''}`}
        aria-pressed={on}
        onClick={(e) => {
          e.stopPropagation()
          playButtonClickSound()
          onSelect(on && id !== null ? null : id)
        }}
      >
        {color && <span className="pin-folder-dot" style={{ background: color }} aria-hidden="true" />}
        <span className="pin-folder-name">{label}</span>
        <span className="pin-folder-count">{count}</span>
        {id !== null && on && (
          <span
            role="button"
            tabIndex={0}
            className={`pin-folder-del${armedDelete === id ? ' armed' : ''}`}
            title={armedDelete === id ? t('pinFolders.deleteConfirm') : t('pinFolders.delete')}
            aria-label={armedDelete === id ? t('pinFolders.deleteConfirm') : t('pinFolders.delete')}
            onClick={(e) => {
              e.stopPropagation()
              playButtonClickSound()
              if (armedDelete === id) {
                setArmedDelete(null)
                onDelete(id)
              } else {
                setArmedDelete(id)
              }
            }}
          >
            {armedDelete === id ? t('pinFolders.deleteShort') : '×'}
          </span>
        )}
      </button>
    )
  }

  return (
    <div className="pin-folder-bar" role="toolbar" aria-label={t('pinFolders.bar')} onClick={(e) => e.stopPropagation()}>
      {pill(null, t('pinFolders.all'))}
      {folders.map((f) => pill(f.id, f.name, f.color))}
      {adding ? (
        <form
          className="pin-folder-new"
          onSubmit={(e) => {
            e.preventDefault()
            submit()
          }}
        >
          <input
            ref={inputRef}
            value={name}
            maxLength={24}
            placeholder={t('pinFolders.namePlaceholder')}
            spellCheck={false}
            onChange={(e) => setName(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Escape') {
                e.preventDefault()
                setName('')
                setAdding(false)
              }
            }}
            onBlur={submit}
          />
        </form>
      ) : (
        folders.length < PIN_FOLDER_MAX && (
          <button
            type="button"
            className="pin-folder-pill pin-folder-add"
            title={t('pinFolders.new')}
            aria-label={t('pinFolders.new')}
            onClick={(e) => {
              e.stopPropagation()
              playButtonClickSound()
              setAdding(true)
            }}
          >
            +
          </button>
        )
      )}
    </div>
  )
}
