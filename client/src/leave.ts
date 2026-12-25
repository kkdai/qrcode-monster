import { getLanguage, t, type TextKey } from './i18n.ts'

export type LeaveBattleMode = 'pve' | 'pvp' | 'clone' | 'raid'

export interface LeaveGuardOptions {
  getBattleMode?: () => LeaveBattleMode | null
  playSfx?: (sfx: 'confirm' | 'cancel') => void
  /** Delay before showing the close-tab hint when `history.back()` fails to leave the page. */
  fallbackMs?: number
  win?: Window
  doc?: Document
}

const GUARD_KEY = '__qrmLeaveGuard'
const IGNORED_KEYS = new Set(['Alt', 'Control', 'Meta', 'Shift', 'Escape', 'Tab', 'CapsLock', 'BrowserBack', 'BrowserForward'])

const BODY_KEY: Record<LeaveBattleMode, TextKey> = {
  pve: 'leaveBodyPve',
  pvp: 'leaveBodyPvp',
  clone: 'leaveBodyClone',
  raid: 'leaveBodyRaid',
}

function isGuardState(state: unknown): boolean {
  return typeof state === 'object' && state !== null && (state as Record<string, unknown>)[GUARD_KEY] === true
}

/**
 * Guards against accidental browser back navigation with a single history sentinel pushed only
 * after the player interacts. Never traps the player: pressing Back while open leaves directly.
 */
export function installLeaveGuard(options: LeaveGuardOptions = {}): () => void {
  const win = options.win ?? window
  const doc = options.doc ?? document
  const getBattleMode = options.getBattleMode ?? (() => null)
  const playSfx = options.playSfx ?? (() => {})
  const fallbackMs = options.fallbackMs ?? 1000

  let armed = false
  let leaving = false
  let wasGuardOnLoad = isGuardState(win.history.state)
  let fallbackTimer: number | undefined

  let backdrop: HTMLDivElement | null = null
  let dialog: HTMLDivElement | null = null
  let bodyEl: HTMLParagraphElement | null = null
  let stayBtn: HTMLButtonElement | null = null
  let leaveBtn: HTMLButtonElement | null = null
  let previousFocus: HTMLElement | null = null

  const clearFallback = () => {
    if (fallbackTimer !== undefined) {
      win.clearTimeout(fallbackTimer)
      fallbackTimer = undefined
    }
  }

  const visibleButtons = (): HTMLButtonElement[] =>
    [stayBtn, leaveBtn].filter((btn): btn is HTMLButtonElement => btn !== null && !btn.hidden)

  const arm = () => {
    if (armed || backdrop || leaving) return
    armed = true
    wasGuardOnLoad = false
    // Reuse an existing sentinel after a reload so history entries never stack.
    if (!isGuardState(win.history.state)) {
      win.history.pushState({ [GUARD_KEY]: true }, '', win.location.href)
    }
  }

  const closeDialog = (restoreFocus: boolean) => {
    if (!backdrop) return
    const target = previousFocus
    previousFocus = null
    backdrop.remove()
    backdrop = null
    dialog = null
    bodyEl = null
    stayBtn = null
    leaveBtn = null
    if (restoreFocus && target?.isConnected) {
      target.focus()
    }
  }

  const showCloseTabHint = () => {
    if (!bodyEl || !stayBtn || !leaveBtn) return
    bodyEl.textContent = t('leaveCloseTab')
    leaveBtn.hidden = true
    stayBtn.focus()
  }

  const stay = () => {
    if (!backdrop) return
    clearFallback()
    playSfx('confirm')
    closeDialog(true)
    arm()
  }

  const leave = () => {
    if (!backdrop) return
    playSfx('cancel')
    // When armed from index 0 (direct open), pushing the sentinel gives length 2 with no prior page.
    if (win.history.length <= 2) {
      showCloseTabHint()
      return
    }
    leaving = true
    closeDialog(false)
    clearFallback()
    fallbackTimer = win.setTimeout(() => {
      fallbackTimer = undefined
      if (!leaving || doc.hidden) return
      leaving = false
      openDialog(true)
    }, fallbackMs)
    win.history.back()
  }

  const openDialog = (closeTabOnly = false) => {
    if (backdrop) {
      if (closeTabOnly) showCloseTabHint()
      return
    }
    const active = doc.activeElement as HTMLElement | null
    previousFocus = active && typeof active.focus === 'function' ? active : null

    const mode = getBattleMode()
    const layer = doc.createElement('div')
    layer.className = 'qrm-leave-backdrop'

    const box = doc.createElement('div')
    box.className = 'qrm-leave-dialog'
    box.setAttribute('role', 'dialog')
    box.setAttribute('aria-modal', 'true')
    box.setAttribute('aria-labelledby', 'qrm-leave-title')
    box.setAttribute('aria-describedby', 'qrm-leave-body')
    box.style.fontFamily = getLanguage() === 'ja' ? 'QrmPixelJa, sans-serif' : 'QrmPixel, sans-serif'

    const title = doc.createElement('h2')
    title.id = 'qrm-leave-title'
    title.className = 'qrm-leave-title'
    title.textContent = t('leaveTitle')

    const body = doc.createElement('p')
    body.id = 'qrm-leave-body'
    body.className = 'qrm-leave-body'
    body.textContent = closeTabOnly ? t('leaveCloseTab') : t(mode ? BODY_KEY[mode] : 'leaveBodySaved')

    const actions = doc.createElement('div')
    actions.className = 'qrm-leave-actions'

    const stayButton = doc.createElement('button')
    stayButton.type = 'button'
    stayButton.className = 'qrm-leave-btn qrm-leave-primary'
    stayButton.dataset.leaveAction = 'stay'
    stayButton.textContent = t('leaveStay')
    stayButton.addEventListener('click', stay)

    const leaveButton = doc.createElement('button')
    leaveButton.type = 'button'
    leaveButton.className = 'qrm-leave-btn qrm-leave-secondary'
    leaveButton.dataset.leaveAction = 'leave'
    leaveButton.textContent = t('leaveGo')
    leaveButton.hidden = closeTabOnly
    leaveButton.addEventListener('click', leave)

    // Keep keyboard events from bubbling to Phaser's window listener while still letting buttons activate.
    layer.addEventListener('keydown', (event) => event.stopPropagation())
    layer.addEventListener('keyup', (event) => event.stopPropagation())
    actions.append(stayButton, leaveButton)
    box.append(title, body, actions)
    layer.append(box)
    doc.body.append(layer)

    backdrop = layer
    dialog = box
    bodyEl = body
    stayBtn = stayButton
    leaveBtn = leaveButton
    stayButton.focus()
  }

  const onPointerUp = (event: PointerEvent) => {
    if (event.pointerType === 'mouse' && event.button !== 0) return
    arm()
  }

  const onKeyDown = (event: KeyboardEvent) => {
    if (backdrop && dialog) {
      if (event.key === 'Escape') {
        event.preventDefault()
        event.stopPropagation()
        stay()
        return
      }
      if (event.key === 'Tab' || event.key === 'ArrowUp' || event.key === 'ArrowDown' || event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
        event.preventDefault()
        event.stopPropagation()
        const buttons = visibleButtons()
        if (buttons.length === 0) return
        const current = buttons.indexOf(doc.activeElement as HTMLButtonElement)
        const backward = (event.key === 'Tab' && event.shiftKey) || event.key === 'ArrowUp' || event.key === 'ArrowLeft'
        const next = current === -1 ? 0 : (current + (backward ? -1 : 1) + buttons.length) % buttons.length
        buttons[next]!.focus()
        return
      }
      if (!event.target || !dialog.contains(event.target as Node)) {
        event.preventDefault()
        event.stopPropagation()
        stayBtn?.focus()
      }
      return
    }
    if (event.altKey || event.ctrlKey || event.metaKey || IGNORED_KEYS.has(event.key)) return
    arm()
  }

  const onFocusIn = (event: FocusEvent) => {
    if (!backdrop || !dialog) return
    if (event.target && dialog.contains(event.target as Node)) return
    stayBtn?.focus()
  }

  const onPopState = (event: PopStateEvent) => {
    if (leaving) return
    if (backdrop) {
      if (isGuardState(event.state)) {
        // User pressed Forward back onto the sentinel: dismiss and resume guarding.
        closeDialog(true)
        armed = true
      } else {
        closeDialog(false)
      }
      return
    }
    if (armed && !isGuardState(event.state)) {
      armed = false
      openDialog(false)
      return
    }
    if (!armed && wasGuardOnLoad && !isGuardState(event.state)) {
      wasGuardOnLoad = false
      if (win.history.length > 2) {
        leaving = true
        win.history.back()
      }
    }
  }

  const onPageHide = () => {
    clearFallback()
    closeDialog(false)
    leaving = false
    armed = false
  }

  const onPageShow = (event: PageTransitionEvent) => {
    clearFallback()
    closeDialog(false)
    leaving = false
    if (event.persisted) {
      armed = false
      wasGuardOnLoad = isGuardState(win.history.state)
    }
  }

  // Arm on pointerup so touch gestures already have user activation; cancelled drags never fire it.
  win.addEventListener('pointerup', onPointerUp, { capture: true })
  win.addEventListener('keydown', onKeyDown, { capture: true })
  doc.addEventListener('focusin', onFocusIn)
  win.addEventListener('popstate', onPopState)
  win.addEventListener('pagehide', onPageHide)
  win.addEventListener('pageshow', onPageShow)

  return () => {
    clearFallback()
    closeDialog(false)
    win.removeEventListener('pointerup', onPointerUp, { capture: true })
    win.removeEventListener('keydown', onKeyDown, { capture: true })
    doc.removeEventListener('focusin', onFocusIn)
    win.removeEventListener('popstate', onPopState)
    win.removeEventListener('pagehide', onPageHide)
    win.removeEventListener('pageshow', onPageShow)
  }
}
