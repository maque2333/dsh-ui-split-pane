/**
 * dsh-ui-split-pane — client half.
 *
 * Adds a per-Session split view: the left half is a read-only mirror of the
 * active Conversation, and the right half keeps the official Conversation with
 * its Composer. The two halves are separate scroll containers, so reading old
 * context on the left never moves the live transcript on the right.
 *
 * The mirror is a DOM copy of the active View (Chat or Trajectory), kept in
 * sync by a MutationObserver and throttled replacement. It contains no
 * Composer and no React handlers, so buttons inside it are inert: the pane can
 * scroll, select text and open links, but cannot send, retry or branch. The
 * official right half is untouched apart from sharing the row width.
 *
 * Stable anchors only:
 *   - `[data-slot="main.conversation"]` and
 *     `[data-conversation-content][data-conversation-session]` (surface);
 *   - `[data-conversation-scroll]` and `[data-slot="conversation.session"]`
 *     (the official scroller and the View area);
 *   - `[data-slot="conversation.session.header.utilities"]` (toggle seat).
 * No CSS-module hash class is referenced.
 *
 * @module dsh-ui-split-pane/client
 */

window.__ModuleLoader__.load({
  id: 'dsh-ui-split-pane',
  factory: (require) => {
    const React = require('react')
    const h = React.createElement

    const VERSION = '0.1.2'
    const STORAGE_KEY = 'dsh-ui-split-pane:enabled'
    const BODY_ATTR = 'data-dsh-sp-body'
    const PANE_ATTR = 'data-dsh-sp-pane'
    const SCROLL_ATTR = 'data-dsh-sp-scroll'
    const CONTENT_ATTR = 'data-dsh-sp-content'
    const CLONE_ATTR = 'data-dsh-sp-clone'
    const TOGGLE_ATTR = 'data-dsh-sp-toggle'
    const STYLE_ATTR = 'data-plugin'
    const SYNC_DELAY = 140
    const SYNC_RETRY_WHILE_SELECTING = 400
    const NEAR_BOTTOM = 80
    /** The exact load-earlier labels in the two shipped locales; a tool payload that merely contains the words is not a button control. */
    const LOAD_EARLIER_RE = /^(?:加载更早(?:的历史)?|Load earlier(?: history)?)$/i

    /* ------------------------------------------------------------------ */
    /* Preference store: one global switch, persisted in this browser.     */
    /* ------------------------------------------------------------------ */

    let loaded = false
    let enabled = false
    const listeners = new Set()

    function readEnabled() {
      if (loaded) return enabled
      loaded = true
      try {
        enabled = window.localStorage.getItem(STORAGE_KEY) === '1'
      } catch {
        enabled = false
      }
      return enabled
    }

    function subscribe(listener) {
      listeners.add(listener)
      return () => listeners.delete(listener)
    }

    function emit() {
      for (const listener of [...listeners]) {
        try {
          listener()
        } catch {
          /* one listener must not break the others */
        }
      }
    }

    function writeEnabled(value) {
      readEnabled()
      const next = Boolean(value)
      if (next === enabled) return
      enabled = next
      try {
        window.localStorage.setItem(STORAGE_KEY, next ? '1' : '0')
      } catch {
        /* storage is optional; the current page keeps the in-memory value */
      }
      emit()
    }

    /* ------------------------------------------------------------------ */
    /* Toggle in the Session header utilities.                            */
    /* ------------------------------------------------------------------ */

    const CSS = `
      .dsh-sp-toggle {
        box-sizing: border-box;
        display: inline-flex;
        flex: none;
        align-items: center;
        justify-content: center;
        width: 28px;
        height: 28px;
        padding: 0;
        border: 0;
        border-radius: var(--dsw-radius-sm, 8px);
        background: transparent;
        color: var(--dsw-alias-label-secondary);
        cursor: pointer;
        transition: background 0.15s ease, color 0.15s ease;
      }

      @media (hover: hover) {
        .dsh-sp-toggle:hover {
          background: var(--dsw-alias-interactive-bg-hover);
          color: var(--dsw-alias-label-primary);
        }
      }

      .dsh-sp-toggle:focus-visible {
        outline: 2px solid var(--dsw-focus-ring-color, var(--dsw-alias-state-business-primary));
        outline-offset: 1px;
      }

      .dsh-sp-toggle[aria-pressed='true'] {
        background: color-mix(in srgb, var(--dsw-alias-state-business-primary) 14%, transparent);
        color: var(--dsw-alias-state-business-primary);
      }

      @media (hover: hover) {
        .dsh-sp-toggle[aria-pressed='true']:hover {
          background: color-mix(in srgb, var(--dsw-alias-state-business-primary) 22%, transparent);
        }
      }

      .dsh-sp-toggle svg {
        display: block;
        width: 16px;
        height: 16px;
      }

      /* The split row: the left pane joins the official scroller as a peer. */
      [${BODY_ATTR}] {
        flex-direction: row !important;
      }

      /* The official content-width handles are positioned for a single pane. */
      [${BODY_ATTR}] > div:not([data-slot]):not([${PANE_ATTR}]) {
        display: none !important;
      }

      [${BODY_ATTR}] > [data-slot='conversation.hero.frame'] [data-conversation-scroll] {
        flex: 1 1 0 !important;
        min-width: 0 !important;
      }

      [${PANE_ATTR}] {
        position: relative;
        box-sizing: border-box;
        display: flex;
        flex: 1 1 0;
        flex-direction: column;
        min-width: 0;
        overflow: hidden;
        order: -1;
        border-right: 1px solid color-mix(in srgb, var(--dsw-alias-border-l2, #888) 70%, transparent);
      }

      [${PANE_ATTR}] > [${SCROLL_ATTR}] {
        box-sizing: border-box;
        flex: 1 1 0;
        min-height: 0;
        overflow: auto;
        overscroll-behavior: contain;
        scrollbar-gutter: stable;
      }

      [${PANE_ATTR}] > [${SCROLL_ATTR}]:focus-visible {
        outline: 2px solid var(--dsw-focus-ring-color, var(--dsw-alias-state-business-primary));
        outline-offset: -2px;
      }

      [${CONTENT_ATTR}] {
        display: flex;
        flex-direction: column;
        min-height: 0;
      }

      /* A mirror is for reading: native inputs must not become a second editor. */
      [${PANE_ATTR}] input,
      [${PANE_ATTR}] textarea,
      [${PANE_ATTR}] select,
      [${PANE_ATTR}] [contenteditable='true'] {
        pointer-events: none;
      }
    `

    function SplitToggle() {
      const [on, setOn] = React.useState(readEnabled)

      React.useEffect(() => {
        setOn(readEnabled())
        return subscribe(() => setOn(readEnabled()))
      }, [])

      const label = on ? '关闭只读分屏' : '开启只读分屏'
      return h(
        'button',
        {
          type: 'button',
          className: 'dsh-sp-toggle',
          [TOGGLE_ATTR]: '',
          'aria-label': label,
          'aria-pressed': on ? 'true' : 'false',
          title: '分屏浏览：左侧只读上下文，右侧正常对话',
          onClick: () => writeEnabled(!readEnabled()),
        },
        h(
          'svg',
          { viewBox: '0 0 16 16', fill: 'none', 'aria-hidden': 'true' },
          h('rect', {
            x: '1.75',
            y: '2.75',
            width: '12.5',
            height: '10.5',
            rx: '2',
            stroke: 'currentColor',
            strokeWidth: '1.3',
          }),
          h('path', { d: 'M8 3v10', stroke: 'currentColor', strokeWidth: '1.3' }),
          h('path', {
            d: 'M8 3H3.75A1 1 0 0 0 2.75 4v8a1 1 0 0 0 1 1H8V3Z',
            fill: 'currentColor',
            opacity: on ? '0.22' : '0.1',
          }),
        ),
      )
    }

    /* ------------------------------------------------------------------ */
    /* DOM mirror controller.                                             */
    /* ------------------------------------------------------------------ */

    /** Find the main Conversation surface, ignoring embedded/preview ones. */
    function findContent() {
      const main = document.querySelector('[data-slot="main.conversation"]')
      const scope = main ?? document
      return scope.querySelector('[data-conversation-content][data-conversation-session]')
    }

    /** True while the person is selecting text inside the pane. */
    function selectionInside(node) {
      const selection = window.getSelection()
      if (selection === null || selection === undefined || selection.isCollapsed) return false
      if (selection.rangeCount === 0) return false
      const anchor = selection.anchorNode
      if (anchor === null) return false
      return node.contains(anchor.nodeType === 1 ? anchor : anchor.parentNode)
    }

    /** True only for the load-earlier control; tool output that merely contains these words is not a button. */
    function isLoadEarlierButton(button) {
      if (!(button instanceof HTMLElement)) return false
      const text = (button.textContent ?? '').replace(/\s+/g, ' ').trim()
      const aria = (button.getAttribute('aria-label') ?? '').trim()
      return LOAD_EARLIER_RE.test(text) || LOAD_EARLIER_RE.test(aria)
    }

    /** Normalized visible text/accessible label used to pair a clone control with its official twin. */
    function loadEarlierLabel(button) {
      return {
        text: (button.textContent ?? '').replace(/\s+/g, ' ').trim(),
        aria: (button.getAttribute('aria-label') ?? '').replace(/\s+/g, ' ').trim(),
      }
    }

    /**
     * The official control matching the clicked clone. The Trajectory View exposes two controls with the same
     * `aria-label` but different visible text (`…` on the timeline and `加载更早的历史` in the table), so the
     * visible text is matched first and the label only breaks a tie or covers a loading-state change.
     */
    function findLoadEarlierButton(scope, source) {
      if (scope === null || scope === undefined) return undefined
      const wanted = loadEarlierLabel(source)
      const candidates = [...scope.querySelectorAll('button')].filter(button => !button.disabled && isLoadEarlierButton(button))
      return candidates.find(button => loadEarlierLabel(button).text === wanted.text)
        ?? candidates.find(button => wanted.aria !== '' && loadEarlierLabel(button).aria === wanted.aria)
        ?? undefined
    }

    /** Keep the copy inert but visually faithful. */
    function sanitizeClone(root) {
      for (const node of root.querySelectorAll('[id]')) node.removeAttribute('id')
      for (const node of root.querySelectorAll('[contenteditable]')) node.removeAttribute('contenteditable')
      for (const node of root.querySelectorAll('form')) {
        node.addEventListener('submit', (event) => event.preventDefault(), true)
      }
      // The left pane must never contain an input box. The active Trajectory View has a search input in its
      // toolbar; remove every form control from the copy instead of leaving an editable second surface.
      for (const node of root.querySelectorAll('input, textarea, select')) node.remove()
      for (const node of root.querySelectorAll('button, [role="button"]')) {
        if (!isLoadEarlierButton(node)) node.setAttribute('tabindex', '-1')
      }
    }

    class SplitController {
      constructor() {
        this.content = null
        this.officialScroll = null
        this.viewArea = null
        this.sessionId = null
        this.pane = null
        this.paneScroll = null
        this.paneContent = null
        this.viewObserver = null
        this.bodyObserver = null
        this.enhanceTimer = undefined
        this.syncTimer = undefined
        this.alignFrame = 0
        this.loadEarlierAt = 0
        this.unsubscribe = null
        this.onStorage = null
        this.stopped = false
      }

      start() {
        this.unsubscribe = subscribe(() => this.scheduleEnhance())
        this.onStorage = (event) => {
          if (event.key !== STORAGE_KEY) return
          loaded = false
          readEnabled()
          emit()
        }
        window.addEventListener('storage', this.onStorage)
        this.bodyObserver = new MutationObserver(() => this.scheduleEnhance())
        this.bodyObserver.observe(document.body, {
          childList: true,
          subtree: true,
          attributes: true,
          attributeFilter: ['data-conversation-session', 'data-content-phase'],
        })
        this.scheduleEnhance()
        return () => this.stop()
      }

      stop() {
        this.stopped = true
        this.unsubscribe?.()
        this.unsubscribe = null
        if (this.onStorage !== null) window.removeEventListener('storage', this.onStorage)
        this.onStorage = null
        this.bodyObserver?.disconnect()
        this.bodyObserver = null
        if (this.enhanceTimer !== undefined) clearTimeout(this.enhanceTimer)
        if (this.alignFrame !== 0) cancelAnimationFrame(this.alignFrame)
        this.enhanceTimer = undefined
        this.alignFrame = 0
        this.teardown()
      }

      scheduleEnhance() {
        if (this.stopped || this.enhanceTimer !== undefined) return
        this.enhanceTimer = setTimeout(() => {
          this.enhanceTimer = undefined
          if (!this.stopped) this.enhance()
        }, 30)
      }

      enhance() {
        const content = findContent()
        if (content === null || content === undefined) {
          if (this.pane !== null) this.teardown()
          return
        }
        if (!readEnabled()) {
          if (this.pane !== null) this.teardown()
          return
        }
        if (content.getAttribute('data-content-phase') !== 'active') {
          if (this.pane !== null) this.teardown()
          return
        }

        const sessionId = content.getAttribute('data-conversation-session')
        if (sessionId === null || sessionId === '') {
          if (this.pane !== null) this.teardown()
          return
        }

        const scroll = content.querySelector('[data-conversation-scroll]')
        const sessionSlot = scroll?.querySelector('[data-slot="conversation.session"]')
        const viewArea = sessionSlot?.firstElementChild
        if (scroll === null || scroll === undefined || sessionSlot === null || sessionSlot === undefined || viewArea === null || viewArea === undefined) {
          if (this.pane !== null) this.teardown()
          return
        }

        const healthy =
          this.pane !== null &&
          this.pane.isConnected &&
          this.content === content &&
          this.viewArea?.isConnected === true
        if (healthy) {
          if (!content.hasAttribute(BODY_ATTR)) content.setAttribute(BODY_ATTR, '')
          return
        }

        this.teardown()
        this.mount(content, scroll, viewArea, sessionId)
      }

      mount(content, scroll, viewArea, sessionId) {
        this.content = content
        this.officialScroll = scroll
        this.viewArea = viewArea
        this.sessionId = sessionId

        const pane = document.createElement('div')
        pane.setAttribute(PANE_ATTR, '')
        pane.setAttribute('role', 'region')
        pane.setAttribute('aria-label', '只读上下文')

        const paneScroll = document.createElement('div')
        paneScroll.setAttribute(SCROLL_ATTR, '')
        paneScroll.setAttribute('data-conversation-scroll', '')
        paneScroll.setAttribute('tabindex', '0')
        paneScroll.setAttribute('aria-label', '只读上下文，可独立滚动')

        const paneContent = document.createElement('div')
        paneContent.setAttribute(CONTENT_ATTR, '')
        paneScroll.append(paneContent)
        pane.append(paneScroll)

        content.setAttribute(BODY_ATTR, '')
        content.append(pane)

        this.pane = pane
        this.paneScroll = paneScroll
        this.paneContent = paneContent
        pane.addEventListener('click', (event) => this.handlePaneClick(event))

        this.syncNow()
        this.alignFrame = requestAnimationFrame(() => {
          this.alignFrame = requestAnimationFrame(() => {
            this.alignFrame = 0
            this.alignInitial()
          })
        })

        this.viewObserver = new MutationObserver(() => this.scheduleSync())
        this.viewObserver.observe(viewArea, {
          childList: true,
          subtree: true,
          characterData: true,
          attributes: true,
        })
      }

      /** Forward only the load-earlier control to its official twin; every other cloned button stays inert. */
      handlePaneClick(event) {
        const target = event.target
        if (!(target instanceof Element)) return
        const button = target.closest('button')
        if (button === null || this.pane === null || !this.pane.contains(button)) return
        if (button.disabled || !isLoadEarlierButton(button)) return
        event.preventDefault()
        event.stopPropagation()
        const now = Date.now()
        if (now - this.loadEarlierAt < 600) return
        const official = findLoadEarlierButton(this.viewArea, button)
        if (official === undefined) return
        this.loadEarlierAt = now
        official.click()
      }

      teardown() {
        this.viewObserver?.disconnect()
        this.viewObserver = null
        if (this.syncTimer !== undefined) clearTimeout(this.syncTimer)
        this.syncTimer = undefined
        if (this.alignFrame !== 0) cancelAnimationFrame(this.alignFrame)
        this.alignFrame = 0
        this.pane?.remove()
        if (this.content !== null && this.content !== undefined) this.content.removeAttribute(BODY_ATTR)
        this.pane = null
        this.paneScroll = null
        this.paneContent = null
        this.content = null
        this.officialScroll = null
        this.viewArea = null
        this.sessionId = null
      }

      scheduleSync(delay = SYNC_DELAY) {
        if (this.stopped || this.pane === null || this.syncTimer !== undefined) return
        this.syncTimer = setTimeout(() => {
          this.syncTimer = undefined
          if (!this.stopped) this.sync()
        }, delay)
      }

      syncNow() {
        if (this.syncTimer !== undefined) clearTimeout(this.syncTimer)
        this.syncTimer = undefined
        this.sync()
      }

      sync() {
        if (this.pane === null || this.paneScroll === null || this.paneContent === null) return
        if (this.viewArea === null || !this.viewArea.isConnected || !this.pane.isConnected) return
        if (selectionInside(this.pane)) {
          this.scheduleSync(SYNC_RETRY_WHILE_SELECTING)
          return
        }

        const scroller = this.paneScroll
        const nearBottom = scroller.scrollHeight - scroller.scrollTop - scroller.clientHeight < NEAR_BOTTOM
        const previousTop = scroller.scrollTop

        const clone = this.viewArea.cloneNode(true)
        clone.setAttribute(CLONE_ATTR, '')
        clone.style.flex = '0 0 auto'
        clone.style.minWidth = '0'
        sanitizeClone(clone)

        this.paneContent.replaceChildren(clone)

        if (nearBottom) scroller.scrollTop = scroller.scrollHeight
        else scroller.scrollTop = Math.min(previousTop, Math.max(0, scroller.scrollHeight - scroller.clientHeight))
      }

      /** Start both halves at the same relative reading position. */
      alignInitial() {
        if (this.paneScroll === null || this.officialScroll === null) return
        const leftMax = this.paneScroll.scrollHeight - this.paneScroll.clientHeight
        const rightMax = this.officialScroll.scrollHeight - this.officialScroll.clientHeight
        if (leftMax <= 0) {
          this.paneScroll.scrollTop = 0
          return
        }
        if (rightMax <= 0) {
          this.paneScroll.scrollTop = leftMax
          return
        }
        const ratio = Math.min(1, Math.max(0, this.officialScroll.scrollTop / rightMax))
        this.paneScroll.scrollTop = Math.round(ratio * leftMax)
      }
    }

    /* ------------------------------------------------------------------ */
    /* Plugin entry.                                                      */
    /* ------------------------------------------------------------------ */

    function apply(ctx) {
      ctx.effect(() => {
        const style = document.createElement('style')
        style.setAttribute(STYLE_ATTR, 'dsh-ui-split-pane')
        style.dataset.version = VERSION
        style.textContent = CSS
        document.head.append(style)
        return () => style.remove()
      }, 'dsh-ui-split-pane: styles')

      const controller = new SplitController()
      ctx.effect(() => controller.start(), 'dsh-ui-split-pane: mirror')

      let global
      try {
        global = {
          version: VERSION,
          get enabled() {
            return readEnabled()
          },
          setEnabled(value) {
            writeEnabled(value)
          },
          toggle() {
            writeEnabled(!readEnabled())
          },
          get sessionId() {
            return controller.sessionId
          },
          sync() {
            controller.syncNow()
          },
        }
        window.__DSH_SPLIT_PANE__ = global
      } catch {
        global = undefined
      }
      ctx.effect(() => () => {
        if (global !== undefined && window.__DSH_SPLIT_PANE__ === global) delete window.__DSH_SPLIT_PANE__
      }, 'dsh-ui-split-pane: global')

      ctx.slots.inject('conversation.session.header.utilities', () =>
        ctx.slots.register(
          {
            name: 'conversation.session.header.utilities',
            id: 'split-pane',
            order: 10,
          },
          SplitToggle,
        ),
      )
    }

    return { apply, inject: ['slots'] }
  },
})
