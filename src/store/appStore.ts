/**
 * Renderer state store (Zustand).
 *
 * Holds the item list + settings and exposes thin actions that call the bridge
 * and update local state optimistically where it's safe. The main process is
 * always the source of truth; it pushes a fresh DTO list after every mutation,
 * so we mostly just *apply* what it sends us.
 */
import { create } from 'zustand'
import { edge } from '../lib/edge'
import { takeSearchEngaged } from '../lib/searchFocus'
import { t } from '../i18n'
import { loadRecents } from '../lib/emoji/prefs'
import type { ClipboardItemDto, Settings, DragRequest } from '../../shared/types'
import { DEFAULT_SETTINGS } from '../../shared/types'
import { isKept, normalizeNote, type ItemMetaPatch } from '../../shared/itemMeta'
import { playEdgeRetractSound, playEdgeBeaconAppearSound, playEdgeExpandSound, playButtonClickSound } from '../lib/soundEffects'

let flareTimer: ReturnType<typeof setTimeout> | null = null

/** Saves the open note editor (registered by CardMenu while it is mounted). */
let cardEditorCommit: (() => void) | null = null
export function registerCardEditorCommit(commit: (() => void) | null): void {
  cardEditorCommit = commit
}

export interface CardMenuState {
  itemId: string
  /** Where the right-click happened, in window (client) pixels. */
  x: number
  y: number
  mode: 'menu' | 'edit'
}

/** Grace after the card menu closes before hover-close may shut the shelf. */
export const CARD_MENU_STAY_MS = 1500

export interface CardMenuRect {
  left: number
  top: number
  right: number
  bottom: number
}

/**
 * Version dismissed this run. Session-only (never persisted): quitting and
 * relaunching clears it, so a skipped update prompts again next launch —
 * the "remind me next restart" contract. Manual checks bypass it entirely.
 */
let sessionSkippedVersion: string | null = null

export type EdgeTransitionStage =
  | 'retracting'
  | 'bar_fade_out'
  | 'bar_fade_in'
  | 'expanding'

export interface EdgeTransitionState {
  active: boolean
  from: 'left' | 'right' | 'top'
  to: 'left' | 'right' | 'top'
  stage: EdgeTransitionStage
}

/** A transient user-facing notice shown as a toast. */
export interface ToastMsg {
  id: string
  message: string
  tone: 'info' | 'error'
  params?: Record<string, string | number>
  action?: {
    label: string
    onClick: () => void
  }
}

export interface UpdateProgress {
  percent: number
  bytesPerSecond?: number
  transferred?: number
  total?: number
}

export interface QrModalState {
  text: string
  title?: string
}

export interface RestoreModalState {
  open: boolean
  filePath: string
  manifest?: { app: string; version: string; createdAt: string; itemsCount: number; imagesCount: number }
  mode: 'merge' | 'overwrite'
  isRestoring: boolean
  autoDetected?: boolean
}

interface AppState {
  items: ClipboardItemDto[]
  settings: Settings
  /** True until the first `state:load` resolves. */
  hydrated: boolean
  /** Free-text search filter (UI-only state). */
  query: string
  /**
   * Set by the interactive welcome tour so cards act like a sandbox: actions
   * stay local to the renderer (we don't write the OS clipboard, which steals
   * focus from the panel window and pauses the global hotkey) and a note stays in this
   * store, never reaching main.
   */
  demo: boolean
  typeFilter: import('../../shared/types').TypeFilter
  setTypeFilter: (filter: import('../../shared/types').TypeFilter) => void
  /** Whether the panel blade is expanded. */
  open: boolean
  /** When true, the shelf stays pinned open and ignores hover-leave / blur auto-close. */
  shelfPinned: boolean
  /** Pinned-folder filter (Settings.pinFolders id), null = all pins. */
  pinFolderFilter: string | null
  setPinFolderFilter: (id: string | null) => void
  setShelfPinned: (pinned: boolean) => void
  toggleShelfPinned: () => void
  /** Item ID currently in inline text edit mode inside PreviewFlyout. */
  previewEditingId: string | null
  setPreviewEditingId: (id: string | null) => void
  /** Ordered IDs of text cards selected for multi-copy / multi-paste (PR #93). */
  selectedTextIds: string[]
  toggleSelectedTextId: (id: string) => void
  clearSelectedTextIds: () => void
  /** Settings sheet visibility. */
  settingsOpen: boolean
  /** Emoji library view (replaces the clipboard list). */
  emojiOpen: boolean
  setEmojiOpen: (open: boolean) => void
  emojiCategory: import('../lib/emoji/catalog').EmojiCategoryId
  setEmojiCategory: (cat: import('../lib/emoji/catalog').EmojiCategoryId) => void
  /** True while an OS file drag is hovering the panel (prevents premature close). */
  dragActive: boolean
  externalDrag: boolean
  setExternalDrag: (active: boolean) => void
  /** In-app drag: the card a drop would stack the dragged card into. */
  dropTargetId: string | null
  setDropTargetId: (id: string | null) => void
  /**
   * The one stack/bundle whose expanded sub-item list is open (accordion).
   * Single source of truth so expanding one stack collapses the previous,
   * and so Escape / outside-click / view switches can coordinate closure.
   */
  expandedStackId: string | null
  setExpandedStackId: (id: string | null) => void
  /** True if the active drag originated from within the app itself. Stores the drag request (which item/sub-item). */
  internalDragReq: import('../../shared/types').DragRequest | null
  /** Active toasts (auto-dismissed after a short delay). */
  toasts: ToastMsg[]
  tutorialStep: number
  currentVersion: string
  isStoreBuild: boolean
  updateInfo: {
    hasUpdate: boolean
    latestVersion: string
    downloaded: boolean
    /** GitHub release page for "What's new". */
    notesUrl?: string
    /** Last failure (check/download/install); the banner offers a retry. */
    error?: { message: string; phase: 'check' | 'download' | 'install' }
    downloadProgress?: UpdateProgress
    installSource?: 'standard' | 'txa'
  } | null
  /** Item ID currently being previewed in the flyout. */
  previewItemId: string | null
  previewItemRect: { x?: number; y?: number; width?: number; height?: number } | null
  restoreModal: RestoreModalState | null
  setRestoreModal: (modal: RestoreModalState | null) => void
  qrModal: QrModalState | null
  setQrModal: (qrModal: QrModalState | null) => void

  sliderActive: boolean
  sliderReleasedTime: number
  setSliderActive: (active: boolean) => void
  notifyPositionChanged: () => void
  resetPositionChangedTime: () => void
  edgeHintActive: boolean
  setEdgeHintActive: (active: boolean) => void

  /* hydration + sync */
  hydrate: () => Promise<void>
  manualCheckState: {
    status: 'idle' | 'checking' | 'up-to-date' | 'available' | 'downloading' | 'error' | 'repo-pending'
    version?: string
    error?: string
  }
  startManualCheck: () => Promise<void>
  startManualDownload: () => Promise<void>
  resetManualCheck: () => void
  /**
   * True while the user is driving an update flow by hand (check/download in
   * progress or a manual result on screen). Decides placement: manual flows
   * render in place where clicked; background finds promote to the top.
   */
  manualUpdateActive: boolean
  setUpdateAvailable: (info: { version: string; notesUrl?: string }) => void
  setUpdateProgress: (progress: UpdateProgress) => void
  setUpdateDownloaded: (info: { version: string }) => void
  setUpdateError: (info: { message: string; version?: string; phase: 'check' | 'download' | 'install' }) => void
  dismissUpdate: () => void
  installUpdate: () => Promise<void>
  setItems: (items: ClipboardItemDto[], meta?: { reason?: 'usage' | 'capture' }) => void
  setSettings: (next: Settings) => void

  /* UI */
  setQuery: (q: string) => void
  setOpen: (open: boolean) => void
  setSettingsOpen: (open: boolean) => void
  settingsTab: 'behaviour' | 'position' | 'appearance'
  setSettingsTab: (tab: 'behaviour' | 'position' | 'appearance') => void
  setDragActive: (active: boolean) => void
  setInternalDragReq: (req: import('../../shared/types').DragRequest | null) => void
  setPreviewItemId: (id: string | null, rect?: { x?: number; y?: number; width?: number; height?: number }) => void
  styleFlyoutOpen: boolean
  styleFlyoutAnchorRect: { x?: number; y?: number; width?: number; height?: number } | null
  setStyleFlyoutOpen: (open: boolean, rect?: { x?: number; y?: number; width?: number; height?: number } | null) => void
  languageFlyoutOpen: boolean
  languageFlyoutAnchorRect: { x?: number; y?: number; width?: number; height?: number } | null
  setLanguageFlyoutOpen: (open: boolean, rect?: { x?: number; y?: number; width?: number; height?: number } | null) => void
  previewFlyoutRect: { top: number; bottom: number; left?: number; right?: number } | null
  setPreviewFlyoutRect: (rect: { top: number; bottom: number; left?: number; right?: number } | null) => void
  isInternalCopying: boolean
  copyFlareActive: boolean
  flareKey: number
  triggerCopyFlare: () => void

  /** The card right-click menu (one at a time), or null when closed. */
  cardMenu: CardMenuState | null
  /** The open menu's on-screen box (window pixels), so hover-close keeps the shelf open over it. */
  cardMenuRect: CardMenuRect | null
  /**
   * Until this time (ms epoch) hover-close waits before closing the shelf:
   * the menu can reach outside the blade, so after it closes the pointer may
   * be outside and needs a moment to come back. 0 when not active.
   */
  cardMenuStayUntil: number
  clearCardMenuStay: () => void
  openCardMenu: (itemId: string, x: number, y: number) => void
  /** Turn the open menu into the note editor. */
  editCardMeta: () => void
  closeCardMenu: () => void
  setCardMenuRect: (rect: CardMenuRect | null) => void
  /** Save or remove a note (main normalizes). */
  setItemMeta: (id: string, patch: ItemMetaPatch) => Promise<void>
  /** Edit a text card's content in place (persists to main store & disk payload). */
  updateItemText: (id: string, text: string) => Promise<boolean>
  /** Put derived text (clean link, color format, path) on the clipboard without a new card. */
  copyText: (text: string, opts?: { quiet?: boolean }) => Promise<boolean>
  /** Write arbitrary text (e.g. merged selected cards) to clipboard and Ctrl+V into active app. */
  pasteText: (text: string) => Promise<boolean>
  saveImages: (id: string) => Promise<void>

  /* toasts */
  pushToast: (toast: ToastMsg) => void
  dismissToast: (id: string) => void

  /* mutations (delegate to main) */
  togglePin: (id: string, pinned: boolean) => Promise<void>
  reorderPinned: (sourceId: string, targetId: string) => Promise<void>
  openImageExternal: (id: string, imageId?: string) => Promise<boolean>
  remove: (id: string) => Promise<void>
  clear: (ids?: string[]) => Promise<void>
  copy: (id: string) => Promise<void>
  copySubitem: (req: DragRequest) => Promise<void>
  paste: (id: string, opts?: { plain?: boolean }) => Promise<void>
  pasteSubitem: (req: DragRequest) => Promise<void>
  pasteEmoji: (text: string) => Promise<void>
  patchSettings: (patch: Partial<Settings>) => Promise<void>
  refreshLaunchAtLogin: () => Promise<void>
  setTutorialStep: (step: number) => void
  edgeTransition: EdgeTransitionState | null
  startEdgeTransition: (to: 'left' | 'right' | 'top') => Promise<void>
}

export const useStore = create<AppState>((set, get) => ({
  items: [],
  settings: { ...DEFAULT_SETTINGS },
  hydrated: false,
  query: '',
  demo: false,
  typeFilter: 'all',
  setTypeFilter: (typeFilter) => {
    if (get().typeFilter === typeFilter && !get().emojiOpen) return
    set({ typeFilter, emojiOpen: false, expandedStackId: null, cardMenu: null, cardMenuRect: null })
    // The list remounts on filter change; leave the flyout open and it
    // would float over a tab that no longer contains the source card.
    if (get().previewItemId) get().setPreviewItemId(null)
  },
  open: false,
  shelfPinned: false,
  pinFolderFilter: null,
  setPinFolderFilter: (pinFolderFilter) => set({ pinFolderFilter }),
  setShelfPinned: (shelfPinned) => set({ shelfPinned }),
  toggleShelfPinned: () => set((s) => ({ shelfPinned: !s.shelfPinned })),
  previewEditingId: null,
  setPreviewEditingId: (previewEditingId) => set({ previewEditingId }),
  selectedTextIds: [],
  toggleSelectedTextId: (id) =>
    set((s) => {
      const exists = s.selectedTextIds.includes(id)
      return {
        selectedTextIds: exists
          ? s.selectedTextIds.filter((x) => x !== id)
          : [...s.selectedTextIds, id]
      }
    }),
  clearSelectedTextIds: () => {
    if (get().selectedTextIds.length > 0) set({ selectedTextIds: [] })
  },
  settingsOpen: false,
  settingsTab: 'behaviour',
  setSettingsTab: (settingsTab) => set({ settingsTab }),
  emojiOpen: false,
  emojiCategory: 'smileys',
  setEmojiCategory: (emojiCategory) => set({ emojiCategory }),
  setEmojiOpen: (emojiOpen) => {
    if (emojiOpen) {
      // Every open lands on the first page: recents when any exist,
      // otherwise smileys. Scroll/budget reset happens in the picker.
      let landing: import('../lib/emoji/catalog').EmojiCategoryId = 'smileys'
      try {
        if (loadRecents().length > 0) landing = 'recents'
      } catch { /* ignore */ }
      set({
        emojiOpen: true,
        emojiCategory: landing,
        settingsOpen: false,
        previewItemId: null,
        previewItemRect: null,
        previewFlyoutRect: null,
        styleFlyoutOpen: false,
        styleFlyoutAnchorRect: null,
        languageFlyoutOpen: false,
        languageFlyoutAnchorRect: null,
        expandedStackId: null
      })
      edge.setPreviewMode(false)
    } else {
      set({ emojiOpen: false })
    }
  },
  dragActive: false,
  externalDrag: false,
  dropTargetId: null,
  expandedStackId: null,
  setExpandedStackId: (expandedStackId) => set({ expandedStackId }),
  internalDragReq: null,
  toasts: [],
  tutorialStep: 0,
  currentVersion: '',
  isStoreBuild: false,
  updateInfo: null,
  previewItemId: null,
  previewItemRect: null,
  restoreModal: null,
  setRestoreModal: (restoreModal) => set({ restoreModal }),
  qrModal: null,
  setQrModal: (qrModal) => set({ qrModal }),
  sliderActive: false,
  sliderReleasedTime: 0,
  setSliderActive: (active) => set({
    sliderActive: active,
    sliderReleasedTime: active ? 0 : Date.now()
  }),
  notifyPositionChanged: () => set({ sliderReleasedTime: Date.now() }),
  resetPositionChangedTime: () => set({ sliderReleasedTime: 0 }),
  edgeHintActive: false,
  setEdgeHintActive: (active) => set({ edgeHintActive: active }),
  styleFlyoutOpen: false,
  styleFlyoutAnchorRect: null,
  setStyleFlyoutOpen: (open, rect) => {
    const isHorizontal = get().settings.stickPosition === 'top'
    if (open && get().languageFlyoutOpen) {
      set({ languageFlyoutOpen: false, languageFlyoutAnchorRect: null })
    }
    set({
      styleFlyoutOpen: open,
      styleFlyoutAnchorRect: open && rect ? rect : null,
      ...(open ? {} : { previewFlyoutRect: null })
    })
    // In horizontal mode (top), the flyout fits natively inside the 480px dock bounds.
    // Resizing the Electron window to 720px across IPC takes ~1s in Windows DWM, which caused
    // the flyout to mount squeezed vertically at 240px and then expand 1s later when the resize event fired.
    if (open && !isHorizontal) {
      edge.setPreviewMode(true)
    }
    // NOTE: Do NOT call edge.setPreviewMode(false) here when closing.
    // If we do, Electron immediately shrinks the window, cutting the flyout exit
    // spring in half (the 25%/75% split the user sees). Instead, IndicatorStyleFlyout's
    // AnimatePresence.onExitComplete callback is the one that calls setPreviewMode(false)
    // after the exit animation has fully settled.
  },
  languageFlyoutOpen: false,
  languageFlyoutAnchorRect: null,
  setLanguageFlyoutOpen: (open, rect) => {
    const isHorizontal = get().settings.stickPosition === 'top'
    if (open && get().styleFlyoutOpen) {
      set({ styleFlyoutOpen: false, styleFlyoutAnchorRect: null })
    }
    set({
      languageFlyoutOpen: open,
      languageFlyoutAnchorRect: open && rect ? rect : null,
      ...(open ? {} : { previewFlyoutRect: null })
    })
    if (open && !isHorizontal) {
      edge.setPreviewMode(true)
    }
  },
  isInternalCopying: false,
  copyFlareActive: false,
  flareKey: 0,

  async hydrate() {
    const { items, settings, version, isStoreBuild, updateInfo } = await edge.loadState()
    const skipped = settings?.skippedUpdateVersion
    const validUpdateInfo = (updateInfo && (!skipped || updateInfo.latestVersion !== skipped)) ? updateInfo : null
    set({ 
      items, 
      settings, 
      currentVersion: version,
      isStoreBuild: isStoreBuild ?? false,
      updateInfo: validUpdateInfo ?? get().updateInfo,
      hydrated: true
    })
  },

  manualCheckState: { status: 'idle' },
  manualUpdateActive: false,

  startManualCheck: async () => {
    sessionSkippedVersion = null
    set({ manualCheckState: { status: 'checking' }, manualUpdateActive: true })
    try {
      const res = await edge.checkForUpdatesManual()
      if (res.status === 'available') {
        set({
          manualCheckState: { status: 'available', version: res.version },
          updateInfo: { hasUpdate: true, latestVersion: res.version || '', downloaded: false },
          manualUpdateActive: true
        })
      } else if (res.status === 'up-to-date') {
        set({
          manualCheckState: { status: 'up-to-date', version: res.version },
          manualUpdateActive: false
        })
        get().pushToast({
          id: `update-check-${Date.now()}`,
          message: t('behaviour.isUpToDate'),
          tone: 'info'
        })
      } else if (res.status === 'repo-pending') {
        set({
          manualCheckState: { status: 'repo-pending', version: res.version },
          manualUpdateActive: false
        })
        get().pushToast({
          id: `update-check-${Date.now()}`,
          message: res.error || 'Waiting for TXA Repo package sync',
          tone: 'info'
        })
      } else {
        set({
          manualCheckState: { status: 'error', error: res.error || 'Check failed' },
          manualUpdateActive: false
        })
      }
    } catch (err: any) {
      set({
        manualCheckState: { status: 'error', error: err?.message || 'Check failed' },
        manualUpdateActive: false
      })
    }
  },

  startManualDownload: async () => {
    sessionSkippedVersion = null
    const current = get().updateInfo
    set({
      manualCheckState: { status: 'downloading' },
      manualUpdateActive: true,
      ...(current ? { updateInfo: { ...current, error: undefined } } : {})
    })
    try {
      await edge.startUpdateDownload()
    } catch {
      set({ manualCheckState: { status: 'error', error: 'Download failed' } })
    }
  },

  resetManualCheck: () => set({ manualCheckState: { status: 'idle' } }),

  setUpdateAvailable: (info) => {
    // Session skip: a version dismissed this run is not re-prompted by
    // background pushes, but WILL prompt again after the next launch (the
    // "remind me next restart" contract). A different version clears the
    // session skip and surfaces normally. Manual checks bypass this.
    if (sessionSkippedVersion && (info.version === sessionSkippedVersion || sessionSkippedVersion === 'dismissed')) {
      console.log(`[Updater] Suppressing prompt for session-skipped v${info.version}`)
      return
    }
    if (sessionSkippedVersion && info.version !== sessionSkippedVersion && sessionSkippedVersion !== 'dismissed') {
      sessionSkippedVersion = null
    }
    // A background find arriving while no manual flow owns the UI resets the
    // manual marker, so placement below keys off fresh truth, not stale flags.
    if (get().manualCheckState.status === 'idle') {
      set({ manualUpdateActive: false })
    }
    // A background find for a DIFFERENT version than a settled manual result
    // retires the stale manual result — the top card then shows the newer
    // version instead of two disagreeing prompts.
    const mc = get().manualCheckState
    if ((mc.status === 'available' || mc.status === 'up-to-date' || mc.status === 'error') && mc.version && mc.version !== info.version) {
      set({ manualCheckState: { status: 'idle' }, manualUpdateActive: false })
    }
    const prev = get().updateInfo
    const same = prev?.latestVersion === info.version
    set({
      updateInfo: {
        hasUpdate: true,
        latestVersion: info.version,
        downloaded: false,
        notesUrl: info.notesUrl || (same ? prev?.notesUrl : undefined),
        // A repeat announcement of the same version must not wipe live progress.
        downloadProgress: same ? prev?.downloadProgress : undefined
      }
    })
  },

  setUpdateProgress: (progress) => {
    const current = get().updateInfo
    // If the banner was dismissed or updateInfo is not active, never resurrect it!
    if (!current) return
    if (sessionSkippedVersion && (current.latestVersion === sessionSkippedVersion || sessionSkippedVersion === 'dismissed')) {
      return
    }
    set({
      updateInfo: {
        ...current,
        error: undefined,
        downloadProgress: progress
      }
    })
  },

  setUpdateDownloaded: (info) => {
    if (sessionSkippedVersion && (info.version === sessionSkippedVersion || sessionSkippedVersion === 'dismissed')) {
      return
    }
    set({
      updateInfo: {
        hasUpdate: true,
        latestVersion: info.version,
        downloaded: true,
        notesUrl: get().updateInfo?.notesUrl,
        downloadProgress: undefined
      },
      manualCheckState: { status: 'idle' }
    })
  },

  setUpdateError: (info) => {
    const current = get().updateInfo
    const mc = get().manualCheckState
    if (mc.status === 'downloading' || mc.status === 'checking') {
      set({ manualCheckState: { status: 'error', error: info.message, version: info.version ?? mc.version } })
    }
    if (!current) return
    set({
      updateInfo: {
        ...current,
        downloadProgress: undefined,
        error: { message: info.message, phase: info.phase }
      }
    })
  },

  dismissUpdate: () => {
    // Skip = "not now": remember for this session only. The next launch
    // re-prompts (nothing persisted), a newer version always surfaces.
    const skipped = get().updateInfo?.latestVersion || get().manualCheckState.version
    sessionSkippedVersion = skipped || 'dismissed'
    set({ updateInfo: null, manualCheckState: { status: 'idle' }, manualUpdateActive: false })
    void edge.dismissUpdate?.()
  },

  async installUpdate() {
    try {
      await edge.installUpdate()
    } catch {
      /* ignore */
    }
  },

  setItems: (items, _meta) => {
    const prevItems = get().items
    if (
      prevItems.length === items.length &&
      prevItems.every((it, i) => it.id === items[i]?.id && it.pinned === items[i]?.pinned && it.hitCount === items[i]?.hitCount && it.capturedAt === items[i]?.capturedAt && it.note === items[i]?.note)
    ) {
      return
    }
    // Copy confirmation is owned by `ui:copy-flare` (App.tsx). Firing it again
    // here replayed the indicator after a slow capture (large spreadsheet)
    // finished — the hint already showed it ~780ms earlier.
    set({ items })
  },
  setSettings: (next) => set({ settings: next }),

  setQuery: (query) => set({ query }),
  setOpen: (open) => {
    // Already closed: nothing to close, and no focus to hand back (a repeated close
    // request used to release the keyboard of whatever field was just taking it).
    if (!open && !get().open) return
    // The shelf closing with the note editor open (the pointer left it, the
    // hotkey, the tray) keeps what was typed, like a click outside does.
    if (!open && get().cardMenu?.mode === 'edit') {
      try {
        cardEditorCommit?.()
      } catch { /* ignore */ }
    }
    set({ open })
    if (!open) {
      if (get().previewEditingId) set({ previewEditingId: null })
      if (get().selectedTextIds.length > 0) set({ selectedTextIds: [] })
      // Release any focused control inside the blade. Without this, a button
      // left focused from a click keeps matching the card's :focus-within
      // rule and its action bar stays lit after the next open.
      // (Accessed via globalThis with structural typing so this module keeps
      // compiling under the DOM-less node tsconfig.)
      const active = (globalThis as { document?: { activeElement?: { blur?: () => void } } }).document?.activeElement
      try { active?.blur?.() } catch { /* ignore */ }
      // If search held temporary OS focusability + paused hotkey through a
      // close path that skipped the input's blur (tray toggle, cursor
      // leave), restore both exactly once. No-op when search was never used.
      try {
        if (takeSearchEngaged()) {
          void edge.focusWindow(false)?.catch?.(() => {})
          void edge.pauseHotkey(false)?.catch?.(() => {})
        }
      } catch { /* ignore */ }
      try {
        void edge.focusWindow(false)?.catch?.(() => {})
        void edge.pauseHotkey(false)?.catch?.(() => {})
      } catch { /* ignore */ }
      // NOTE: Do NOT reset styleFlyoutOpen here — closePanel() handles the
      // sequencing so the flyout exit animation completes before the panel closes.
      // Only reset previewItemId so the normal preview flyout clears correctly.
      set({ settingsOpen: false, previewItemId: null, previewItemRect: null, expandedStackId: null, qrModal: null, cardMenu: null, cardMenuRect: null, cardMenuStayUntil: 0 })
      edge.setPreviewMode(false)
    }
  },
  setSettingsOpen: (settingsOpen) => {
    set({
      settingsOpen,
      settingsTab: 'behaviour',
      previewItemId: null,
      previewItemRect: null,
      previewFlyoutRect: null,
      styleFlyoutOpen: false,
      styleFlyoutAnchorRect: null,
      languageFlyoutOpen: false,
      languageFlyoutAnchorRect: null,
      expandedStackId: null,
      cardMenu: null,
      cardMenuRect: null,
      emojiOpen: settingsOpen ? false : get().emojiOpen
    })
  },
  setExternalDrag: (externalDrag) => {
    if (get().externalDrag !== externalDrag) set({ externalDrag })
  },
  setDropTargetId: (dropTargetId) => {
    if (get().dropTargetId !== dropTargetId) set({ dropTargetId })
  },
  setDragActive: (dragActive) => set({ dragActive }),
  setInternalDragReq: (internalDragReq) => {
    if (internalDragReq === null) {
      set({ internalDragReq: null, dragActive: false, dropTargetId: null })
    } else {
      set({ internalDragReq })
    }
    edge.setInternalDrag?.(!!internalDragReq)
  },
  previewFlyoutRect: null,
  setPreviewFlyoutRect: (rect) => set({ previewFlyoutRect: rect }),
  setPreviewItemId: (id, rect) => {
    set({ previewItemId: id, previewItemRect: rect || null, ...(id ? {} : { previewFlyoutRect: null }) })
    if (id) {
      edge.setPreviewMode(true)
    }
  },
  triggerCopyFlare: () => {
    if (get().settings.showCopyIndicator === false) return
    if (flareTimer) clearTimeout(flareTimer)
    // Already showing: only extend the hold. Restarting flareKey mid-flight
    // is what made the indicator look late (hint, then items-push retrigger).
    if (!get().copyFlareActive) {
      set({ copyFlareActive: true, flareKey: Date.now() })
      if (!get().open) {
        edge.setPreviewMode(true)
      }
    }
    flareTimer = setTimeout(() => {
      set({ copyFlareActive: false })
      if (!get().open && !get().previewItemId && !get().styleFlyoutOpen) {
        edge.setPreviewMode(false)
      }
      flareTimer = null
    }, 780)
  },

  pushToast: (toast) => {
    set({ toasts: [...get().toasts, toast] })
    // Auto-dismiss after 2.6s. Errors linger slightly longer for readability.
    const ttl = toast.tone === 'error' ? 3400 : 2600
    setTimeout(() => get().dismissToast(toast.id), ttl)
  },

  dismissToast: (id) => {
    set({ toasts: get().toasts.filter((t) => t.id !== id) })
  },

  async togglePin(id, pinned) {
    // Optimistic: flip locally, then let the pushed list confirm.
    set({
      items: get().items.map((it) => (it.id === id ? { ...it, pinned } : it))
    })
    const items = await edge.setPinned(id, pinned)
    const current = get().items
    if (items.length !== current.length || items.some((it, i) => it.id !== current[i]?.id || it.pinned !== current[i]?.pinned)) {
      set({ items })
    }
  },

  async reorderPinned(sourceId, targetId) {
    if (!sourceId || !targetId || sourceId === targetId) return
    const items = await edge.reorderPinned(sourceId, targetId)
    set({ items })
  },

  async openImageExternal(id, imageId) {
    try {
      return await edge.openImageExternal(id, imageId)
    } catch {
      return false
    }
  },

  async remove(id) {
    const previousItems = get().items
    const removedItem = previousItems.find((it) => it.id === id)
    set({ items: previousItems.filter((it) => it.id !== id) })
    try {
      const items = await edge.deleteItem(id)
      const current = get().items
      if (items.length !== current.length || items.some((it, i) => it.id !== current[i]?.id)) {
        set({ items })
      }
      if (removedItem) {
        get().pushToast({
          id: `undo-${Date.now()}`,
          message: t('toast.itemDeleted'),
          tone: 'info',
          action: {
            label: t('common.undo'),
            onClick: async () => {
              try {
                const restored = await edge.addItemData(removedItem.data)
                set({ items: restored })
                playButtonClickSound()
              } catch (err) {
                console.error('Failed to undo delete:', err)
              }
            }
          }
        })
      }
    } catch {
      // Do not leave the UI claiming an item was deleted when the main-process
      // persistence request failed (for example during a renderer reload).
      set({ items: previousItems })
      get().pushToast({ id: `delete-${Date.now()}`, message: t('toast.deleteFailed'), tone: 'error' })
    }
  },

  async clear(ids?: string[]) {
    if (!ids || ids.length === 0) {
      const previousItems = get().items
      set({ items: previousItems.filter((it) => isKept(it)) })
      try {
        const items = await edge.clearItems()
        const current = get().items
        if (items.length !== current.length || items.some((it, i) => it.id !== current[i]?.id)) {
          set({ items })
        }
      } catch {
        set({ items: previousItems })
        get().pushToast({ id: `clear-${Date.now()}`, message: t('toast.clearFailed'), tone: 'error' })
      }
    } else {
      const previousItems = get().items
      const idSet = new Set(ids)
      set({ items: previousItems.filter((it) => !idSet.has(it.id)) })
      try {
        const items = await edge.deleteBatchItems(ids)
        const current = get().items
        if (items.length !== current.length || items.some((it, i) => it.id !== current[i]?.id)) {
          set({ items })
        }
      } catch {
        set({ items: previousItems })
        get().pushToast({ id: `clear-${Date.now()}`, message: t('toast.clearFailed'), tone: 'error' })
      }
    }
  },

  async copy(id) {
    // Internal copy from the clipboard: write to OS clipboard with internal copy
    // guard active so the external edge copy indicator flare does not appear.
    set({ isInternalCopying: true })
    try {
      await edge.copyItem(id)
    } finally {
      setTimeout(() => set({ isInternalCopying: false }), 400)
    }
  },

  async copySubitem(req) {
    set({ isInternalCopying: true })
    try {
      await edge.copySubitem(req)
    } finally {
      setTimeout(() => set({ isInternalCopying: false }), 400)
    }
  },

  async paste(id, opts) {
    set({ isInternalCopying: true })
    await edge.pasteItem(id, opts?.plain ? { plain: true } : undefined)
    setTimeout(() => set({ isInternalCopying: false }), 600)
  },

  cardMenu: null,
  cardMenuRect: null,
  openCardMenu: (itemId, x, y) => {
    set({ cardMenu: { itemId, x, y, mode: 'menu' }, cardMenuRect: null })
  },
  editCardMeta: () => {
    const menu = get().cardMenu
    if (!menu) return
    set({ cardMenu: { ...menu, mode: 'edit' } })
  },
  closeCardMenu: () => {
    if (!get().cardMenu && !get().cardMenuRect) return
    set({
      cardMenu: null,
      cardMenuRect: null,
      cardMenuStayUntil: get().open ? Date.now() + CARD_MENU_STAY_MS : 0
    })
  },
  cardMenuStayUntil: 0,
  clearCardMenuStay: () => {
    if (get().cardMenuStayUntil !== 0) set({ cardMenuStayUntil: 0 })
  },
  setCardMenuRect: (cardMenuRect) => set({ cardMenuRect }),

  async setItemMeta(id, patch) {
    const before = get().items.find((it) => it.id === id)
    if (!before) return
    // Optimistic: show the cleaned note at once; main sends the stored truth.
    const note = 'note' in patch ? normalizeNote(patch.note) : before.note
    const folder = 'folder' in patch ? (typeof patch.folder === 'string' && patch.folder ? patch.folder : undefined) : before.folder
    set({
      items: get().items.map((it) => {
        if (it.id !== id) return it
        const next: ClipboardItemDto = { ...it }
        if (note) next.note = note
        else delete next.note
        if (folder) next.folder = folder
        else delete next.folder
        return next
      })
    })
    if (get().demo) return
    try {
      const items = await edge.setItemMeta(id, patch)
      set({ items })
    } catch {
      set({ items: get().items.map((it) => (it.id === id ? before : it)) })
      get().pushToast({ id: `meta-${Date.now()}`, message: t('toast.noteFailed'), tone: 'error' })
    }
  },

  async copyText(text, opts) {
    set({ isInternalCopying: true })
    try {
      const ok = await edge.copyText(text)
      if (ok && !opts?.quiet) get().pushToast({ id: `copied-${Date.now()}`, message: t('toast.copiedToClipboard'), tone: 'info' })
      return ok
    } catch {
      return false
    } finally {
      setTimeout(() => set({ isInternalCopying: false }), 400)
    }
  },

  async saveImages(id) {
    // Main shows the result toast (saved name or failure).
    try {
      await edge.saveImages(id)
    } catch { /* ignore */ }
  },

  async updateItemText(id, nextText) {
    if (typeof nextText !== 'string' || nextText.trim().length === 0) return false
    const trimmed = nextText.trim()
    const isUrl = /^(https?:\/\/|www\.)[^\s]+$/i.test(trimmed)
    const isColor = /^#([0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$|^rgba?\(\s*\d{1,3}\s*,\s*\d{1,3}\s*,\s*\d{1,3}(?:\s*,\s*[\d.]+%?\s*)?\)$|^hsla?\(\s*\d{1,3}(?:deg)?\s*,\s*\d{1,3}%\s*,\s*\d{1,3}%(?:\s*,\s*[\d.]+%?\s*)?\)$/i.test(trimmed)
    set({
      items: get().items.map((it) => {
        if (it.id !== id || it.data.kind !== 'text') return it
        const isLong = nextText.length > 300
        return {
          ...it,
          data: {
            ...it.data,
            text: isLong ? nextText.slice(0, 300) : nextText,
            previewText: isLong ? nextText.slice(0, 300) : undefined,
            hasFullPayload: isLong ? true : undefined,
            hasHtml: false,
            html: undefined,
            isUrl,
            isColor
          }
        }
      })
    })
    if (get().demo) return true
    try {
      const items = await edge.updateItemText(id, nextText)
      set({ items })
      return true
    } catch {
      return false
    }
  },

  async pasteText(text) {
    if (!text) return false
    set({ isInternalCopying: true })
    try {
      return await edge.pasteText(text)
    } catch {
      return false
    } finally {
      setTimeout(() => set({ isInternalCopying: false }), 600)
    }
  },

  async pasteSubitem(req) {
    set({ isInternalCopying: true })
    try {
      await edge.pasteSubitem(req)
    } finally {
      setTimeout(() => set({ isInternalCopying: false }), 600)
    }
  },

  async pasteEmoji(text) {
    set({ isInternalCopying: true })
    try {
      await edge.pasteEmoji(text)
    } finally {
      setTimeout(() => set({ isInternalCopying: false }), 400)
    }
  },

  async patchSettings(patch) {
    const next = await edge.updateSettings(patch)
    set({ settings: next })
  },

  async refreshLaunchAtLogin() {
    try {
      const next = await edge.refreshLaunchAtLogin()
      if (next) set({ settings: next })
    } catch {
      /* ignore */
    }
  },

  setTutorialStep: (step) => {
    set({ tutorialStep: step })
    edge.broadcastTutorialStep(step)
  },

  edgeTransition: null,
  async startEdgeTransition(to) {
    if (get().edgeTransition?.active) return
    const current = (get().settings.stickPosition || 'left') as 'left' | 'right' | 'top'
    if (current === to) return

    const reduceMotion = get().settings.reduceMotion

    if (reduceMotion) {
      playButtonClickSound()
      set({ settingsTab: 'position' })
      await get().patchSettings({ stickPosition: to })
      get().notifyPositionChanged()
      return
    }

    // 1. T-drop retracts into the bar (260ms)
    playEdgeRetractSound()
    set({
      edgeTransition: {
        active: true,
        from: current,
        to,
        stage: 'retracting'
      }
    })
    await new Promise((resolve) => setTimeout(resolve, 260))

    // 2. Edge bar instantly fades away (100ms)
    set({
      edgeTransition: {
        active: true,
        from: current,
        to,
        stage: 'bar_fade_out'
      }
    })
    await new Promise((resolve) => setTimeout(resolve, 100))

    // 3. Reposition window & patch settings to selected edge while invisible
    await get().patchSettings({ stickPosition: to })
    get().notifyPositionChanged()
    await new Promise((resolve) => setTimeout(resolve, 30))

    // 4. In selected edge, edge bar fades in (120ms)
    playEdgeBeaconAppearSound()
    set({
      settingsTab: 'position',
      edgeTransition: {
        active: true,
        from: current,
        to,
        stage: 'bar_fade_in'
      }
    })
    await new Promise((resolve) => setTimeout(resolve, 120))

    // 5. Clipboard expands from the bar (300ms)
    playEdgeExpandSound()
    set({
      edgeTransition: {
        active: true,
        from: current,
        to,
        stage: 'expanding'
      }
    })
    await new Promise((resolve) => setTimeout(resolve, 300))

    // 6. Reset transition state & start stay window from expansion completion
    set({ edgeTransition: null })
    get().notifyPositionChanged()
  }
}))
