import { beforeEach, describe, expect, it } from 'vitest'
import { setLanguage } from '../src/i18n.ts'
import { installLeaveGuard, type LeaveBattleMode } from '../src/leave.ts'

type Listener = (event: any) => void

class FakeNode {
  tagName: string
  id = ''
  className = ''
  textContent = ''
  type = ''
  hidden = false
  dataset: Record<string, string> = {}
  style: Record<string, string> = {}
  attrs = new Map<string, string>()
  children: FakeNode[] = []
  parent: FakeNode | null = null
  listeners = new Map<string, Listener[]>()
  private readonly doc: FakeDocument

  constructor(tagName: string, doc: FakeDocument) {
    this.tagName = tagName.toUpperCase()
    this.doc = doc
  }

  get isConnected() {
    let cur: FakeNode | null = this
    while (cur) {
      if (cur === this.doc.body) return true
      cur = cur.parent
    }
    return false
  }

  setAttribute(name: string, value: string) {
    this.attrs.set(name, value)
  }

  getAttribute(name: string) {
    return this.attrs.get(name) ?? null
  }

  append(...nodes: FakeNode[]) {
    for (const node of nodes) {
      node.parent = this
      this.children.push(node)
    }
  }

  remove() {
    if (!this.parent) return
    const idx = this.parent.children.indexOf(this)
    if (idx >= 0) this.parent.children.splice(idx, 1)
    this.parent = null
  }

  contains(target: FakeNode | null): boolean {
    let cur: FakeNode | null = target
    while (cur) {
      if (cur === this) return true
      cur = cur.parent
    }
    return false
  }

  addEventListener(type: string, fn: Listener) {
    const list = this.listeners.get(type) ?? []
    list.push(fn)
    this.listeners.set(type, list)
  }

  dispatch(type: string, event: Record<string, any> = {}) {
    let stopped = false
    const ev = {
      type,
      target: this,
      preventDefault() {
        ev.defaultPrevented = true
      },
      stopPropagation() {
        stopped = true
      },
      defaultPrevented: false,
      ...event,
    }
    for (const fn of this.listeners.get(type) ?? []) fn(ev)
    return { ev, stopped }
  }

  click() {
    this.dispatch('click')
  }

  focus() {
    this.doc.activeElement = this
  }

  find(pred: (node: FakeNode) => boolean): FakeNode | null {
    if (pred(this)) return this
    for (const child of this.children) {
      const hit = child.find(pred)
      if (hit) return hit
    }
    return null
  }
}

class FakeDocument {
  documentElement = { lang: 'zh-TW' }
  body: FakeNode
  activeElement: FakeNode | null = null
  hidden = false
  private listeners = new Map<string, Listener[]>()

  constructor() {
    this.body = new FakeNode('body', this)
  }

  createElement(tag: string) {
    return new FakeNode(tag, this)
  }

  addEventListener(type: string, fn: Listener) {
    const list = this.listeners.get(type) ?? []
    list.push(fn)
    this.listeners.set(type, list)
  }

  removeEventListener(type: string, fn: Listener) {
    const list = this.listeners.get(type)
    if (!list) return
    const idx = list.indexOf(fn)
    if (idx >= 0) list.splice(idx, 1)
  }

  emit(type: string, event: Record<string, any> = {}) {
    for (const fn of [...(this.listeners.get(type) ?? [])]) fn(event)
  }
}

function createHarness(initialEntries: Array<{ url: string; state?: unknown }>, startIndex = initialEntries.length - 1) {
  const doc = new FakeDocument()
  const entries: Array<{ url: string; state: unknown }> = initialEntries.map((entry) => ({ url: entry.url, state: entry.state ?? null }))
  let index = startIndex
  let leftPageTo: string | null = null
  const winListeners = new Map<string, Listener[]>()
  const timers = new Map<number, () => void>()
  let nextTimer = 1

  const emitWin = (type: string, event: Record<string, any> = {}) => {
    const ev = {
      type,
      defaultPrevented: false,
      propagationStopped: false,
      preventDefault() {
        ev.defaultPrevented = true
      },
      stopPropagation() {
        ev.propagationStopped = true
      },
      ...event,
    }
    for (const fn of [...(winListeners.get(type) ?? [])]) fn(ev)
    return ev
  }

  const history = {
    get length() {
      return entries.length
    },
    get state() {
      return entries[index]?.state ?? null
    },
    pushState(state: unknown, _title: string, url?: string | URL | null) {
      entries.splice(index + 1)
      entries.push({ url: String(url ?? entries[index]!.url), state })
      index = entries.length - 1
    },
    replaceState(state: unknown, _title: string, url?: string | URL | null) {
      entries[index] = { url: String(url ?? entries[index]!.url), state }
    },
    back() {
      if (index === 0) return
      const prev = entries[index]!
      index -= 1
      const next = entries[index]!
      if (prev.url !== next.url) {
        leftPageTo = next.url
        emitWin('pagehide', { persisted: true })
        return
      }
      emitWin('popstate', { state: next.state })
    },
    forward() {
      if (index >= entries.length - 1) return
      const prev = entries[index]!
      index += 1
      const next = entries[index]!
      if (prev.url !== next.url) {
        leftPageTo = null
        emitWin('pageshow', { persisted: true })
        return
      }
      emitWin('popstate', { state: next.state })
    },
  }

  const win = {
    history,
    get location() {
      return { href: entries[index]!.url }
    },
    addEventListener(type: string, fn: Listener) {
      const list = winListeners.get(type) ?? []
      list.push(fn)
      winListeners.set(type, list)
    },
    removeEventListener(type: string, fn: Listener) {
      const list = winListeners.get(type)
      if (!list) return
      const idx = list.indexOf(fn)
      if (idx >= 0) list.splice(idx, 1)
    },
    setTimeout(fn: () => void) {
      const id = nextTimer++
      timers.set(id, fn)
      return id
    },
    clearTimeout(id: number) {
      timers.delete(id)
    },
  }

  const dialog = () => doc.body.find((node) => node.getAttribute('role') === 'dialog')
  const stayButton = () => doc.body.find((node) => node.dataset.leaveAction === 'stay')
  const leaveButton = () => doc.body.find((node) => node.dataset.leaveAction === 'leave')
  const bodyText = () => doc.body.find((node) => node.id === 'qrm-leave-body')?.textContent ?? ''

  return {
    doc,
    win,
    entries,
    getIndex: () => index,
    getLeftPageTo: () => leftPageTo,
    emitWin,
    dialog,
    stayButton,
    leaveButton,
    bodyText,
    flushTimers: () => {
      for (const [id, fn] of [...timers]) {
        timers.delete(id)
        fn()
      }
    },
  }
}

beforeEach(() => {
  // Minimal global document for setLanguage().
  Object.assign(globalThis, { document: { documentElement: { lang: 'zh-TW' } } })
  setLanguage('zh-TW')
})

describe('leave confirmation guard', () => {
  it('does not intercept back navigation before the player interacts on the title screen', () => {
    const h = createHarness([{ url: 'https://qrm.example/about/' }, { url: 'https://qrm.example/' }])
    const dispose = installLeaveGuard({ win: h.win as any, doc: h.doc as any, playSfx: () => {} })

    expect(h.win.history.length).toBe(2)
    h.win.history.back()

    expect(h.dialog()).toBeNull()
    expect(h.getLeftPageTo()).toBe('https://qrm.example/about/')
    dispose()
  })

  it('arms once on first interaction, never stacks history entries, and re-arms after keeping playing', () => {
    const h = createHarness([{ url: 'https://qrm.example/about/' }, { url: 'https://qrm.example/?e2e' }])
    const dispose = installLeaveGuard({ win: h.win as any, doc: h.doc as any, playSfx: () => {} })

    // pointerdown, pointercancel, right-click, or Alt+ArrowLeft must not arm.
    h.emitWin('pointerdown', { pointerType: 'touch', button: 0 })
    h.emitWin('pointercancel', { pointerType: 'touch', button: 0 })
    h.emitWin('pointerup', { pointerType: 'mouse', button: 2 })
    h.emitWin('keydown', { key: 'ArrowLeft', altKey: true })
    expect(h.win.history.length).toBe(2)

    // First real tap (pointerup) arms exactly one sentinel.
    h.emitWin('pointerup', { pointerType: 'touch', button: 0 })
    h.emitWin('pointerup', { pointerType: 'touch', button: 0 })
    expect(h.win.history.length).toBe(3)

    // Repeated back -> keep playing cycles must keep history.length constant.
    for (let i = 0; i < 5; i++) {
      h.win.history.back()
      expect(h.dialog()).not.toBeNull()
      expect(h.doc.activeElement).toBe(h.stayButton())
      expect(h.bodyText()).toContain('進度已經存好')
      h.stayButton()!.click()
      expect(h.dialog()).toBeNull()
      expect(h.win.history.length).toBe(3)
    }

    // Pressing Escape also keeps playing and re-arms.
    h.win.history.back()
    expect(h.dialog()).not.toBeNull()
    const esc = h.emitWin('keydown', { key: 'Escape' })
    expect(esc.defaultPrevented).toBe(true)
    expect(h.dialog()).toBeNull()
    expect(h.win.history.length).toBe(3)
    dispose()
  })

  it('shows accurate battle-mode disconnect messages for PvE, PvP, clone, and raid', () => {
    let mode: LeaveBattleMode | null = 'pve'
    const h = createHarness([{ url: 'https://qrm.example/about/' }, { url: 'https://qrm.example/' }])
    const dispose = installLeaveGuard({ win: h.win as any, doc: h.doc as any, getBattleMode: () => mode, playSfx: () => {} })

    h.emitWin('pointerup', { pointerType: 'mouse', button: 0 })

    h.win.history.back()
    expect(h.bodyText()).toContain('5 分鐘')
    expect(h.bodyText()).toContain('取消')
    h.stayButton()!.click()

    mode = 'pvp'
    h.win.history.back()
    expect(h.bodyText()).toContain('30 秒')
    expect(h.bodyText()).toContain('算輸')
    h.stayButton()!.click()

    mode = 'clone'
    h.win.history.back()
    expect(h.bodyText()).toContain('5 分鐘')
    expect(h.bodyText()).toContain('算輸')
    h.stayButton()!.click()

    mode = 'raid'
    h.win.history.back()
    expect(h.bodyText()).toContain('5 分鐘')
    expect(h.bodyText()).toContain('結算')
    h.stayButton()!.click()
    dispose()
  })

  it('leaves on clicking Leave or pressing Back a second time while open, and ignores pointerup while open', () => {
    const h1 = createHarness([{ url: 'https://qrm.example/about/' }, { url: 'https://qrm.example/' }])
    const d1 = installLeaveGuard({ win: h1.win as any, doc: h1.doc as any, playSfx: () => {} })
    h1.emitWin('pointerup', { pointerType: 'mouse', button: 0 })
    h1.win.history.back()
    expect(h1.dialog()).not.toBeNull()
    expect(h1.getIndex()).toBe(1)
    // pointerup on the open dialog (e.g. tapping Leave or backdrop) must not arm early.
    h1.emitWin('pointerup', { pointerType: 'touch', button: 0 })
    expect(h1.getIndex()).toBe(1)
    expect(h1.win.history.length).toBe(3)
    h1.leaveButton()!.click()
    expect(h1.dialog()).toBeNull()
    expect(h1.getLeftPageTo()).toBe('https://qrm.example/about/')
    d1()

    const h2 = createHarness([{ url: 'https://qrm.example/about/' }, { url: 'https://qrm.example/' }])
    const d2 = installLeaveGuard({ win: h2.win as any, doc: h2.doc as any, playSfx: () => {} })
    h2.emitWin('pointerup', { pointerType: 'mouse', button: 0 })
    h2.win.history.back()
    expect(h2.dialog()).not.toBeNull()
    h2.win.history.back()
    expect(h2.dialog()).toBeNull()
    expect(h2.getLeftPageTo()).toBe('https://qrm.example/about/')
    d2()
  })

  it('shows the close-tab guidance when opened directly with no previous page', () => {
    const h = createHarness([{ url: 'https://qrm.example/' }])
    const dispose = installLeaveGuard({ win: h.win as any, doc: h.doc as any, playSfx: () => {} })

    h.emitWin('pointerup', { pointerType: 'touch', button: 0 })
    expect(h.win.history.length).toBe(2)

    h.win.history.back()
    expect(h.dialog()).not.toBeNull()
    h.emitWin('pointerup', { pointerType: 'touch', button: 0 })
    h.leaveButton()!.click()

    expect(h.dialog()).not.toBeNull()
    expect(h.bodyText()).toContain('可以直接關閉這個分頁')
    expect(h.leaveButton()!.hidden).toBe(true)
    expect(h.stayButton()!.hidden).toBe(false)
    expect(h.doc.activeElement).toBe(h.stayButton())

    h.stayButton()!.click()
    expect(h.dialog()).toBeNull()
    expect(h.win.history.length).toBe(2)
    dispose()
  })

  it('clears the dialog on bfcache hide/show and re-arms cleanly on the next interaction', () => {
    const h = createHarness([{ url: 'https://qrm.example/about/' }, { url: 'https://qrm.example/' }])
    const dispose = installLeaveGuard({ win: h.win as any, doc: h.doc as any, playSfx: () => {} })

    h.emitWin('pointerup', { pointerType: 'mouse', button: 0 })
    h.win.history.back()
    expect(h.dialog()).not.toBeNull()
    // Second back leaves to /about/ (fires pagehide).
    h.win.history.back()
    expect(h.dialog()).toBeNull()
    expect(h.getLeftPageTo()).toBe('https://qrm.example/about/')

    // Forward restores from bfcache (fires pageshow with persisted=true).
    h.win.history.forward()
    expect(h.dialog()).toBeNull()

    // Interacting again re-arms the guard without growing history.
    h.emitWin('pointerup', { pointerType: 'mouse', button: 0 })
    expect(h.win.history.length).toBe(3)
    h.win.history.back()
    expect(h.dialog()).not.toBeNull()
    dispose()
  })

  it('reuses an existing guard sentinel after reload without stacking or trapping untouched title', () => {
    const h = createHarness([
      { url: 'https://qrm.example/about/' },
      { url: 'https://qrm.example/' },
      { url: 'https://qrm.example/', state: { __qrmLeaveGuard: true } },
    ])
    const dispose = installLeaveGuard({ win: h.win as any, doc: h.doc as any, playSfx: () => {} })

    // Untouched after reload: pressing Back passes straight through to /about/.
    h.win.history.back()
    expect(h.dialog()).toBeNull()
    expect(h.getLeftPageTo()).toBe('https://qrm.example/about/')
    dispose()

    const h2 = createHarness([
      { url: 'https://qrm.example/about/' },
      { url: 'https://qrm.example/' },
      { url: 'https://qrm.example/', state: { __qrmLeaveGuard: true } },
    ])
    const dispose2 = installLeaveGuard({ win: h2.win as any, doc: h2.doc as any, playSfx: () => {} })
    h2.emitWin('pointerup', { pointerType: 'mouse', button: 0 })
    expect(h2.win.history.length).toBe(3)
    h2.win.history.back()
    expect(h2.dialog()).not.toBeNull()
    dispose2()
  })

  it('traps Tab focus inside the dialog and restores previous focus on keep playing', () => {
    const h = createHarness([{ url: 'https://qrm.example/about/' }, { url: 'https://qrm.example/' }])
    const input = h.doc.createElement('input')
    h.doc.body.append(input)
    input.focus()

    const dispose = installLeaveGuard({ win: h.win as any, doc: h.doc as any, playSfx: () => {} })
    h.emitWin('pointerup', { pointerType: 'mouse', button: 0 })
    h.win.history.back()

    expect(h.doc.activeElement).toBe(h.stayButton())
    h.emitWin('keydown', { key: 'Tab', shiftKey: false })
    expect(h.doc.activeElement).toBe(h.leaveButton())
    h.emitWin('keydown', { key: 'Tab', shiftKey: false })
    expect(h.doc.activeElement).toBe(h.stayButton())

    h.stayButton()!.click()
    expect(h.doc.activeElement).toBe(input)
    dispose()
  })
})
