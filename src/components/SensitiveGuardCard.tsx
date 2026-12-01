/**
 * Settings card: hide detected secrets (tokens, API keys, private keys, card numbers) on
 * the cards, and optionally erase unpinned ones after a few minutes.
 */
import { SENSITIVE_ERASE_CHOICES } from '../../shared/sensitive'
import { useTranslation } from '../i18n'
import { playButtonClickSound } from '../lib/soundEffects'
import type { ReactNode } from 'react'

export function SensitiveGuardCard({
  maskToggle,
  eraseMinutes,
  cardClass,
  onChangeErase
}: {
  /** The Settings toggle for masking (Settings owns the Toggle component). */
  maskToggle: ReactNode
  eraseMinutes: number
  cardClass: string
  onChangeErase: (minutes: number) => void
}) {
  const { t } = useTranslation()
  const label = (m: number) => (m === 0 ? t('sensitive.eraseNever') : m < 60 ? t('sensitive.eraseMinutes', { n: m }) : t('sensitive.eraseHour'))

  return (
    <div className={cardClass} style={cardClass.includes('shelf-card') ? { minWidth: 300 } : undefined}>
      <div className="shelf-card-top">
        <div className="setting-group-label">{t('sensitive.group')}</div>
      </div>
      <div className="shelf-card-inline">
        <div className="shelf-card-inline-text">
          <div className="setting-title">{t('sensitive.maskTitle')}</div>
          <div className="setting-desc">{t('sensitive.maskDesc')}</div>
        </div>
        <div className="shelf-card-inline-action">
          {maskToggle}
        </div>
      </div>
      <div className="shelf-card-bottom" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        <div>
          <div className="setting-title" style={{ marginBottom: 2 }}>{t('sensitive.eraseTitle')}</div>
          <div className="setting-desc">{t('sensitive.eraseDesc')}</div>
        </div>
        <div className="setting-pills">
          {SENSITIVE_ERASE_CHOICES.map((m) => (
            <button
              key={m}
              type="button"
              className={`pill ${eraseMinutes === m ? 'active' : ''}`}
              onClick={() => {
                playButtonClickSound()
                onChangeErase(m)
              }}
            >
              {label(m)}
            </button>
          ))}
        </div>
      </div>
    </div>
  )
}
