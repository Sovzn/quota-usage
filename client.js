/**
 * Quota and usage — Client half.
 *
 * The sidebar-foot entry shows the remaining DeepSeek balance. It opens a
 * small frame-wide panel (the `shell.overlay` slot, so a narrow drawer sidebar
 * cannot clip or offset it) with the balance breakdown and the previous
 * conversation's token usage and estimated cost.
 *
 * Data comes from the package's Host route (`GET /dsh-quota-usage/snapshot`),
 * refreshed on a timer, on window focus and whenever the panel opens.
 */

window.__ModuleLoader__.load({
  id: '@local/quota-usage',
  factory(require) {
    let React = null
    try { React = require('react') } catch (_error) { React = null }
    const INJECT = ['slots', 'locale']
    if (!React) return { inject: INJECT, apply() {} }

    const h = React.createElement
    const NS = 'quota-usage'
    const ROUTE = '/dsh-quota-usage/snapshot'
    const POLL_MS = 30000
    const PANEL_WIDTH = 316

    const zh = {
      'label': '剩余额度',
      'panel.title': '额度与用量',
      'panel.refresh': '刷新',
      'panel.balance': '剩余额度',
      'panel.recharge': '充值余额',
      'panel.bonus': '赠送余额',
      'panel.loading': '读取中…',
      'panel.signedOut': '未登录账号，也未找到可用的 API Key（可在 设置 → 模型 中配置）',
      'panel.keyFailed': 'API Key 余额读取失败，稍后会自动重试',
      'panel.balanceFailed': '余额读取失败，稍后会自动重试',
      'panel.noCredentials': '没有可用的账号或 API Key',
      'panel.retry': '重试',
      'panel.reload': '刷新页面',
      'panel.lastChat': '上次对话',
      'panel.currentChat': '本次对话',
      'panel.noChat': '还没有可用的对话记录',
      'panel.untitled': '未命名对话',
      'panel.input': '输入',
      'panel.cacheHit': '缓存命中',
      'panel.cacheWrite': '缓存写入',
      'panel.output': '输出',
      'panel.estimated': '预估',
      'panel.note': '金额按 DeepSeek 官方 2026-12 刊例估算（高峰时段按 2 倍计），不含搜索、文件解析等附加费用。',
      'panel.updatedAt': '更新于 {time}',
      'panel.error': '读取失败：{message}',
      'panel.turns': '{n} 轮',
      'error.offline': '连不上 DSH，稍后会自动重试',
      'error.unauthorized': '连接鉴权已过期，请刷新页面',
      'error.server': '服务暂时不可用，稍后会自动重试',
      'error.generic': '读取失败，稍后会自动重试',
      'time.justNow': '刚刚',
      'time.minutes': '{n} 分钟前',
      'time.hours': '{n} 小时前',
      'time.yesterday': '昨天',
      'time.days': '{n} 天前',
    }

    const en = {
      'label': 'Balance',
      'panel.title': 'Balance & usage',
      'panel.refresh': 'Refresh',
      'panel.balance': 'Remaining balance',
      'panel.recharge': 'Topped up',
      'panel.bonus': 'Granted',
      'panel.loading': 'Loading…',
      'panel.signedOut': 'Not signed in and no API key found (configure one in Settings → Models)',
      'panel.keyFailed': 'The API key balance could not be read; retrying automatically',
      'panel.balanceFailed': 'Balance unavailable; retrying automatically',
      'panel.noCredentials': 'No account or API key available',
      'panel.retry': 'Retry',
      'panel.reload': 'Reload',
      'panel.lastChat': 'Last conversation',
      'panel.currentChat': 'This conversation',
      'panel.noChat': 'No conversations yet',
      'panel.untitled': 'Untitled conversation',
      'panel.input': 'input',
      'panel.cacheHit': 'cache hit',
      'panel.cacheWrite': 'cache write',
      'panel.output': 'output',
      'panel.estimated': 'est.',
      'panel.note': 'Estimated from DeepSeek list prices as of 2026-12 (peak hours billed at 2×); search and file parsing fees are excluded.',
      'panel.updatedAt': 'Updated {time}',
      'panel.error': 'Failed to load: {message}',
      'panel.turns': '{n} turns',
      'error.offline': 'Cannot reach DSH; retrying automatically',
      'error.unauthorized': 'Connection authorization expired; reload the page',
      'error.server': 'Service unavailable; retrying automatically',
      'error.generic': 'Failed to load; retrying automatically',
      'time.justNow': 'just now',
      'time.minutes': '{n} min ago',
      'time.hours': '{n} h ago',
      'time.yesterday': 'yesterday',
      'time.days': '{n} days ago',
    }

    const CSS = `
.quota-root {
  position: relative;
  flex: none;
  display: flex;
  align-items: center;
  width: 100%;
  height: 42px;
  margin: 4px 0;
}
.quota-root.is-rail { width: 36px; height: 36px; margin: 0; }
.quota-trigger {
  display: inline-flex;
  align-items: center;
  gap: var(--dsh-sidebar-label-gap, 6px);
  width: 100%;
  height: 42px;
  box-sizing: border-box;
  margin: 0;
  padding: 0 calc(var(--dsh-sidebar-row-padding, 12px) - var(--dsh-sidebar-paint-inset, 3px));
  border: none;
  border-inline: var(--dsh-sidebar-paint-inset, 3px) solid transparent;
  border-radius: var(--dsw-radius-md, 12px);
  background: transparent;
  background-clip: padding-box;
  color: var(--dsw-alias-label-primary, #1f2329);
  font-family: inherit;
  font-size: 14px;
  text-align: left;
  cursor: pointer;
  overflow: hidden;
}
.quota-trigger:focus-visible {
  outline: 2px solid var(--dsw-focus-ring-color, #4176e6);
  outline-offset: 1px;
}
@media (hover: hover) {
  .quota-trigger:hover { background-color: var(--dsw-alias-interactive-bg-hover, rgba(127, 127, 127, 0.1)); }
}
.quota-trigger[aria-expanded="true"] { background-color: var(--dsw-alias-interactive-bg-hover, rgba(127, 127, 127, 0.1)); }
.quota-trigger-icon { flex: none; display: inline-flex; }
.quota-trigger-label {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.quota-trigger-value {
  flex: none;
  margin-left: auto;
  color: var(--dsw-alias-label-secondary, #4b5563);
  font-size: 12px;
  line-height: 16px;
  font-variant-numeric: tabular-nums;
}
.is-rail .quota-trigger {
  justify-content: center;
  width: 36px;
  height: 36px;
  margin: 0;
  padding: 0;
  gap: 0;
  border-inline: 0;
  border-radius: var(--dsw-radius-md, 12px);
  background-clip: border-box;
}
.quota-panel {
  position: fixed;
  z-index: 1;
  isolation: isolate;
  pointer-events: auto;
  display: flex;
  flex-direction: column;
  max-width: calc(100vw - 24px);
  max-height: min(72vh, 560px);
  border-radius: 12px;
  overflow: hidden;
  --dsw-elevation-stroke-color: var(--dsw-alias-border-l1, rgba(127, 127, 127, 0.2));
  box-shadow: var(--dsw-elevation-prominent, 0 12px 32px rgba(0, 0, 0, 0.18));
}
.quota-panel::before {
  position: absolute;
  z-index: -1;
  inset: 0;
  border-radius: inherit;
  background: var(--dsw-specific-menu, var(--dsw-alias-bg-overlay, #ffffff));
  backdrop-filter: var(--dsw-menu-backdrop-filter, none);
  content: '';
  pointer-events: none;
}
.quota-panel:focus-visible { outline: none; }
.quota-head {
  flex: none;
  display: flex;
  align-items: center;
  gap: 8px;
  min-height: 44px;
  padding: 10px 10px 10px 14px;
  box-sizing: border-box;
}
.quota-title {
  flex: 1;
  min-width: 0;
  color: var(--dsw-alias-label-primary, #1f2329);
  font-size: 14px;
  font-weight: 500;
  line-height: 20px;
}
.quota-icon-btn {
  flex: none;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 28px;
  height: 28px;
  padding: 0;
  border: 0;
  border-radius: 999px;
  background: transparent;
  color: var(--dsw-alias-label-secondary, #4b5563);
  cursor: pointer;
}
.quota-icon-btn:focus-visible {
  outline: 2px solid var(--dsw-focus-ring-color, #4176e6);
  outline-offset: 1px;
}
@media (hover: hover) {
  .quota-icon-btn:hover {
    background: var(--dsw-alias-interactive-bg-hover, rgba(127, 127, 127, 0.1));
    color: var(--dsw-alias-label-primary, #1f2329);
  }
}
.quota-icon-btn[data-spin="true"] svg { animation: quota-spin 900ms linear infinite; }
@keyframes quota-spin { to { transform: rotate(360deg); } }
.quota-body {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  overscroll-behavior: contain;
  padding: 0 14px 12px;
  --dsh-scrollbar-thumb: var(--dsw-alias-scrollbar-bg-l2, transparent);
  --dsh-scrollbar-thumb-hover: var(--dsw-alias-scrollbar-hover-l2, transparent);
}
.quota-body:focus-visible {
  outline: 2px solid var(--dsw-focus-ring-color, #4176e6);
  outline-offset: -2px;
  border-radius: 8px;
}
.quota-caption {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  color: var(--dsw-alias-label-secondary, #4b5563);
  font-size: 11px;
  line-height: 16px;
}
.quota-amount {
  display: block;
  margin-top: 2px;
  color: var(--dsw-alias-label-primary, #1f2329);
  font-size: 24px;
  font-weight: 600;
  line-height: 30px;
  letter-spacing: -0.01em;
  font-variant-numeric: tabular-nums;
}
.quota-amount .quota-cur {
  margin-right: 1px;
  color: var(--dsw-alias-label-secondary, #4b5563);
  font-size: 17px;
  font-weight: 500;
}
.quota-amount.is-muted { color: var(--dsw-alias-label-tertiary, #6b7280); }
.quota-sub {
  margin-top: 2px;
  color: var(--dsw-alias-label-secondary, #4b5563);
  font-size: 11px;
  line-height: 16px;
  font-variant-numeric: tabular-nums;
}
.quota-divider {
  height: 1px;
  margin: 12px 0;
  background: var(--dsw-alias-border-l1, rgba(127, 127, 127, 0.2));
}
.quota-chat-title {
  display: block;
  margin-top: 2px;
  min-width: 0;
  overflow: hidden;
  color: var(--dsw-alias-label-primary, #1f2329);
  font-size: 13px;
  font-weight: 500;
  line-height: 19px;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.quota-chat-time {
  flex: none;
  color: var(--dsw-alias-label-secondary, #4b5563);
  font-size: 11px;
  line-height: 16px;
}
.quota-token-line {
  display: flex;
  align-items: baseline;
  gap: 6px;
  margin-top: 10px;
}
.quota-token-total {
  color: var(--dsw-alias-label-primary, #1f2329);
  font-size: 18px;
  font-weight: 600;
  line-height: 24px;
  font-variant-numeric: tabular-nums;
}
.quota-token-unit {
  color: var(--dsw-alias-label-secondary, #4b5563);
  font-size: 11px;
  line-height: 16px;
}
.quota-token-parts {
  margin-top: 2px;
  color: var(--dsw-alias-label-secondary, #4b5563);
  font-size: 11px;
  line-height: 16px;
  font-variant-numeric: tabular-nums;
}
.quota-cost-line {
  display: flex;
  align-items: center;
  gap: 6px;
  margin-top: 10px;
}
.quota-cost {
  color: var(--dsw-alias-label-primary, #1f2329);
  font-size: 15px;
  font-weight: 600;
  line-height: 22px;
  font-variant-numeric: tabular-nums;
}
.quota-tag {
  flex: none;
  display: inline-flex;
  align-items: center;
  height: 18px;
  padding: 0 6px;
  border-radius: 999px;
  background: var(--dsw-alias-interactive-bg-hover, rgba(127, 127, 127, 0.12));
  color: var(--dsw-alias-label-secondary, #4b5563);
  font-size: 11px;
  line-height: 18px;
}
.quota-meta {
  margin-top: 4px;
  color: var(--dsw-alias-label-secondary, #4b5563);
  font-size: 11px;
  line-height: 16px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.quota-empty {
  margin: 4px 0 0;
  color: var(--dsw-alias-label-secondary, #4b5563);
  font-size: 12px;
  line-height: 18px;
}
.quota-note {
  margin: 12px 0 0;
  color: var(--dsw-alias-label-secondary, #4b5563);
  font-size: 11px;
  line-height: 16px;
}
.quota-updated {
  margin: 2px 0 0;
  color: var(--dsw-alias-label-secondary, #4b5563);
  font-size: 11px;
  line-height: 16px;
  font-variant-numeric: tabular-nums;
}
.quota-error {
  margin: 8px 0 0;
  color: var(--dsw-alias-state-error-primary, #d92d20);
  font-size: 11px;
  line-height: 16px;
}
.quota-actions {
  display: flex;
  align-items: center;
  gap: 10px;
  margin-top: 10px;
}
.quota-retry {
  display: inline-flex;
  align-items: center;
  min-height: 32px;
  padding: 0 12px;
  border: 0.5px solid var(--dsw-alias-border-l3, rgba(127, 127, 127, 0.28));
  border-radius: 8px;
  background: transparent;
  color: var(--dsw-alias-state-business-primary, #4176e6);
  font: inherit;
  font-size: 12px;
  line-height: 18px;
  cursor: pointer;
}
.quota-retry:focus-visible {
  outline: 2px solid var(--dsw-focus-ring-color, #4176e6);
  outline-offset: 1px;
}
@media (hover: hover) {
  .quota-retry:hover { background: var(--dsw-alias-interactive-bg-hover, rgba(127, 127, 127, 0.1)); }
}
@media (prefers-reduced-motion: reduce) {
  .quota-icon-btn[data-spin="true"] svg { animation: none; }
}
`

    function IconWallet({ size }) {
      return h('svg', {
        width: size,
        height: size,
        viewBox: '0 0 24 24',
        fill: 'none',
        stroke: 'currentColor',
        strokeWidth: 1.75,
        strokeLinecap: 'round',
        strokeLinejoin: 'round',
        'aria-hidden': 'true',
      },
      h('rect', { x: 3.5, y: 6.5, width: 17, height: 13, rx: 3.25 }),
      h('path', { d: 'M3.5 10.75h17' }),
      h('circle', { cx: 16.75, cy: 14.75, r: 1.25, fill: 'currentColor', stroke: 'none' }))
    }

    function IconRefresh({ size }) {
      return h('svg', {
        width: size,
        height: size,
        viewBox: '0 0 24 24',
        fill: 'none',
        stroke: 'currentColor',
        strokeWidth: 1.75,
        strokeLinecap: 'round',
        strokeLinejoin: 'round',
        'aria-hidden': 'true',
      },
      h('path', { d: 'M20 11.5a8 8 0 1 1-2.3-5.2' }),
      h('path', { d: 'M20 4.5v6h-6' }))
    }

    function currencySymbol(currency) {
      return currency === 'USD' ? '$' : '¥'
    }

    function formatNumber(value) {
      const number = Number(value)
      if (!Number.isFinite(number) || number < 0) return '0'
      return Math.round(number).toLocaleString()
    }

    function formatMoney(value, currency, digits) {
      const symbol = currencySymbol(currency)
      const amount = Number(value)
      if (!Number.isFinite(amount)) return symbol + '—'
      if (amount > 0 && amount < 0.01) return '<' + symbol + '0.01'
      const places = digits === undefined ? 2 : digits
      return symbol + amount.toLocaleString(undefined, {
        minimumFractionDigits: places,
        maximumFractionDigits: places,
      })
    }

    function formatCost(value, currency) {
      const symbol = currencySymbol(currency)
      const amount = Number(value)
      if (!Number.isFinite(amount) || amount <= 0) return symbol + '0.0000'
      if (amount < 0.00005) return '<' + symbol + '0.0001'
      const places = amount < 0.1 ? 4 : amount < 1 ? 3 : 2
      return symbol + amount.toLocaleString(undefined, {
        minimumFractionDigits: places,
        maximumFractionDigits: places,
      })
    }

    function relativeTime(t, timestamp, now) {
      const time = Number(timestamp)
      if (!Number.isFinite(time) || time <= 0) return ''
      const diff = Math.max(0, now - time)
      const minute = 60000
      const hour = 60 * minute
      const day = 24 * hour
      if (diff < minute) return t('time.justNow')
      if (diff < hour) return t('time.minutes', { n: Math.floor(diff / minute) })
      if (diff < day) return t('time.hours', { n: Math.floor(diff / hour) })
      const days = Math.floor(diff / day)
      if (days === 1) return t('time.yesterday')
      if (days < 7) return t('time.days', { n: days })
      return new Date(time).toLocaleDateString(undefined, { year: 'numeric', month: '2-digit', day: '2-digit' })
    }

    function primaryWallet(data) {
      const wallets = data !== null && data !== undefined && data.balance !== null
        && data.balance !== undefined && Array.isArray(data.balance.wallets)
        ? data.balance.wallets
        : []
      return wallets.find(wallet => wallet.currency === 'CNY') ?? wallets[0] ?? null
    }

    function BalanceAmount({ total, currency }) {
      const amount = Number(total)
      const symbol = currencySymbol(currency)
      if (!Number.isFinite(amount)) return h('span', { className: 'quota-amount is-muted' }, '—')
      if (amount > 0 && amount < 0.01) return h('span', { className: 'quota-amount' }, '<' + symbol + '0.01')
      return h('span', { className: 'quota-amount' },
        h('span', { className: 'quota-cur' }, symbol),
        amount.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 }))
    }

    function triggerValue(snapshot) {
      if (snapshot.data === null) return snapshot.error !== null ? '—' : '…'
      const wallet = primaryWallet(snapshot.data)
      return wallet === null ? '—' : formatMoney(wallet.total, wallet.currency)
    }

    function messageOf(error) {
      if (error !== null && typeof error === 'object' && typeof error.message === 'string') return error.message
      return String(error)
    }

    function classifyError(error) {
      const message = messageOf(error)
      if (/HTTP 401|unauthorized/iu.test(message)) return 'unauthorized'
      if (/Failed to fetch|NetworkError|network|load failed/iu.test(message)) return 'offline'
      if (/HTTP 5\d\d/u.test(message)) return 'server'
      return 'generic'
    }

    function errorText(t, snapshot) {
      if (snapshot.errorCode === 'unauthorized') return t('error.unauthorized')
      if (snapshot.errorCode === 'offline') return t('error.offline')
      if (snapshot.errorCode === 'server') return t('error.server')
      return t('error.generic')
    }

    function createStore() {
      let state = { phase: 'idle', data: null, error: null, errorCode: null, updatedAt: 0 }
      let current = ''
      let previous = ''
      let timer = null
      let busy = false
      let queued = false
      let queuedForce = false
      let queuedManual = false
      let generation = 0
      const listeners = new Set()

      const emit = () => {
        for (const listener of [...listeners]) listener()
      }
      const set = (next) => {
        state = { ...state, ...next }
        emit()
      }

      const fetchOnce = async (force) => {
        const search = new URLSearchParams()
        if (current !== '') search.set('current', current)
        if (previous !== '') search.set('previous', previous)
        if (force) search.set('fresh', '1')
        const query = search.toString()
        const response = await fetch(ROUTE + (query === '' ? '' : '?' + query), {
          credentials: 'same-origin',
          cache: 'no-store',
        })
        if (!response.ok) throw new Error('HTTP ' + response.status)
        const data = await response.json()
        if (data === null || typeof data !== 'object' || data.ok !== true) {
          throw new Error(data !== null && typeof data === 'object' && data.error ? String(data.error) : 'bad snapshot')
        }
        return data
      }

      const refresh = async (force, manual) => {
        if (busy) {
          queued = true
          queuedForce = queuedForce || force === true
          queuedManual = queuedManual || manual === true
          return
        }
        busy = true
        const generationBefore = generation
        set({ phase: state.data === null ? 'loading' : (manual === true ? 'refreshing' : 'ready') })
        try {
          const data = await fetchOnce(force === true)
          if (generation === generationBefore) {
            set({ phase: 'ready', data, error: null, errorCode: null, updatedAt: Date.now() })
          }
        } catch (error) {
          if (generation === generationBefore) {
            set({
              phase: state.data === null ? 'error' : 'ready',
              error: messageOf(error),
              errorCode: classifyError(error),
            })
          }
        } finally {
          busy = false
        }
        if (queued) {
          const nextForce = queuedForce
          const nextManual = queuedManual
          queued = false
          queuedForce = false
          queuedManual = false
          void refresh(nextForce, nextManual)
        }
      }

      const onFocus = () => { void refresh(false, false) }
      const onVisibility = () => {
        if (document.visibilityState === 'visible') void refresh(false, false)
      }

      return {
        getSnapshot: () => state,
        subscribe(listener) {
          listeners.add(listener)
          return () => { listeners.delete(listener) }
        },
        setContext(nextCurrent, nextPrevious) {
          const nextCurrentId = typeof nextCurrent === 'string' ? nextCurrent : ''
          const nextPreviousId = typeof nextPrevious === 'string' ? nextPrevious : ''
          if (nextCurrentId === current && nextPreviousId === previous) return
          current = nextCurrentId
          previous = nextPreviousId
          generation += 1
          void refresh(false, false)
        },
        refresh,
        start() {
          if (timer !== null) return
          void refresh(false, false)
          timer = setInterval(() => {
            if (document.visibilityState !== 'hidden') void refresh(false, false)
          }, POLL_MS)
          window.addEventListener('focus', onFocus)
          document.addEventListener('visibilitychange', onVisibility)
        },
        stop() {
          if (timer !== null) clearInterval(timer)
          timer = null
          window.removeEventListener('focus', onFocus)
          document.removeEventListener('visibilitychange', onVisibility)
        },
      }
    }

    function createPanelStore() {
      let state = { open: false, anchor: null, trigger: null }
      const listeners = new Set()
      const emit = () => {
        for (const listener of [...listeners]) listener()
      }
      const set = (next) => {
        state = { ...state, ...next }
        emit()
      }
      const place = (trigger) => {
        const rect = trigger.getBoundingClientRect()
        const width = Math.min(PANEL_WIDTH, window.innerWidth - 24)
        return {
          left: Math.max(8, Math.min(rect.left, window.innerWidth - width - 8)),
          bottom: Math.max(8, window.innerHeight - rect.top + 8),
          width,
        }
      }
      const close = () => {
        if (state.open) set({ open: false, anchor: null })
      }
      const open = (trigger) => {
        if (trigger === null || trigger === undefined) return
        set({ open: true, trigger, anchor: place(trigger) })
      }
      return {
        getSnapshot: () => state,
        subscribe(listener) {
          listeners.add(listener)
          return () => { listeners.delete(listener) }
        },
        open,
        close,
        toggle(trigger) {
          if (state.open) close()
          else open(trigger)
        },
        reposition() {
          if (!state.open) return
          if (state.trigger === null || !state.trigger.isConnected) {
            close()
            return
          }
          set({ anchor: place(state.trigger) })
        },
      }
    }

    function useSnapshot(store) {
      const [snapshot, setSnapshot] = React.useState(store.getSnapshot)
      React.useEffect(() => store.subscribe(() => setSnapshot(store.getSnapshot())), [store])
      return snapshot
    }

    const fallbackSessionsHook = (selector) => selector === undefined ? undefined : selector({
      ids: [], byId: {}, phase: 'ready', projectionsBySession: {},
    })

    function currentSessionId(state) {
      if (state === null || state === undefined || state.byId === undefined) return undefined
      for (const session of Object.values(state.byId)) {
        if (session !== null && session !== undefined && (session.retainedBy?.mainView ?? 0) > 0) return session.id
      }
      return undefined
    }

    function BalanceSection({ t, snapshot }) {
      const balance = snapshot.data === null ? null : snapshot.data.balance
      if (balance === null || balance === undefined) {
        return h('div', null,
          h('div', { className: 'quota-caption' }, h('span', null, t('panel.balance'))),
          h('span', { className: 'quota-amount is-muted' }, '…'),
          h('div', { className: 'quota-sub' }, t('panel.loading')))
      }
      if (balance.status !== 'ready' || !Array.isArray(balance.wallets) || balance.wallets.length === 0) {
        const reason = balance.reason
        const text = reason === 'signed-out'
          ? t('panel.signedOut')
          : reason === 'key-failed'
            ? t('panel.keyFailed')
            : reason === 'failed' ? t('panel.balanceFailed') : t('panel.noCredentials')
        return h('div', null,
          h('div', { className: 'quota-caption' }, h('span', null, t('panel.balance'))),
          h('span', { className: 'quota-amount is-muted' }, '—'),
          h('div', { className: 'quota-sub' }, text))
      }
      const wallet = primaryWallet(snapshot.data)
      const extras = balance.wallets.filter(entry => entry !== wallet)
      return h('div', null,
        h('div', { className: 'quota-caption' }, h('span', null, t('panel.balance'))),
        h(BalanceAmount, { total: wallet.total, currency: wallet.currency }),
        h('div', { className: 'quota-sub' },
          t('panel.recharge') + ' ' + formatMoney(wallet.recharge, wallet.currency)
          + (wallet.bonus > 0 ? ' · ' + t('panel.bonus') + ' ' + formatMoney(wallet.bonus, wallet.currency) : '')),
        extras.map(entry => h('div', { className: 'quota-sub', key: entry.currency },
          formatMoney(entry.total, entry.currency) + ' · ' + entry.currency)))
    }

    function ChatSection({ t, snapshot, displayTitle }) {
      const chat = snapshot.data === null ? null : snapshot.data.chat
      if (chat === null || chat === undefined) {
        const loading = snapshot.data === null && snapshot.error === null
        return h('div', null,
          h('div', { className: 'quota-caption' }, h('span', null, t('panel.lastChat'))),
          h('p', { className: 'quota-empty' }, loading ? t('panel.loading') : t('panel.noChat')))
      }
      const title = displayTitle !== undefined && displayTitle !== '' ? displayTitle
        : chat.title !== '' ? chat.title : t('panel.untitled')
      const parts = [t('panel.input') + ' ' + formatNumber(chat.tokens.input)]
      if (chat.tokens.cacheRead > 0) parts.push(t('panel.cacheHit') + ' ' + formatNumber(chat.tokens.cacheRead))
      if (chat.tokens.cacheWrite > 0) parts.push(t('panel.cacheWrite') + ' ' + formatNumber(chat.tokens.cacheWrite))
      parts.push(t('panel.output') + ' ' + formatNumber(chat.tokens.output))
      const meta = []
      if (Array.isArray(chat.models) && chat.models.length > 0) meta.push(chat.models.join(' · '))
      if (chat.turns > 0) meta.push(t('panel.turns', { n: chat.turns }))
      return h('div', null,
        h('div', { className: 'quota-caption' },
          h('span', null, chat.current ? t('panel.currentChat') : t('panel.lastChat')),
          h('span', { className: 'quota-chat-time' }, relativeTime(t, chat.updatedAt, snapshot.data.now))),
        h('div', { className: 'quota-chat-title', title }, title),
        h('div', { className: 'quota-token-line' },
          h('span', { className: 'quota-token-total' }, formatNumber(chat.tokens.total)),
          h('span', { className: 'quota-token-unit' }, 'tokens')),
        h('div', { className: 'quota-token-parts' }, parts.join(' · ')),
        h('div', { className: 'quota-cost-line' },
          h('span', { className: 'quota-cost' }, '≈ ' + formatCost(chat.cost, chat.currency)),
          h('span', { className: 'quota-tag' }, t('panel.estimated'))),
        meta.length > 0 ? h('div', { className: 'quota-meta' }, meta.join(' · ')) : null)
    }

    function ErrorActions({ t, snapshot, onRetry }) {
      return h('div', { className: 'quota-actions' },
        h('button', { type: 'button', className: 'quota-retry', onClick: onRetry }, t('panel.retry')),
        snapshot.errorCode === 'unauthorized'
          ? h('button', {
            type: 'button',
            className: 'quota-retry',
            onClick: () => { window.location.reload() },
          }, t('panel.reload'))
          : null)
    }

    function PanelBody({ t, snapshot, displayTitle, onRetry }) {
      if (snapshot.error !== null && snapshot.data === null) {
        return h('div', null,
          h('p', { className: 'quota-error', role: 'alert', title: snapshot.error },
            t('panel.error', { message: errorText(t, snapshot) })),
          h(ErrorActions, { t, snapshot, onRetry }))
      }
      const time = snapshot.data === null
        ? ''
        : new Date(snapshot.data.now).toLocaleTimeString(undefined, {
          hour: '2-digit', minute: '2-digit', second: '2-digit',
        })
      return h('div', null,
        h(BalanceSection, { t, snapshot }),
        h('div', { className: 'quota-divider' }),
        h(ChatSection, { t, snapshot, displayTitle }),
        h('p', { className: 'quota-note' }, t('panel.note')),
        time === '' ? null : h('p', { className: 'quota-updated' }, t('panel.updatedAt', { time })),
        snapshot.error !== null && snapshot.data !== null
          ? h('p', { className: 'quota-error', role: 'alert', title: snapshot.error },
            t('panel.error', { message: errorText(t, snapshot) }))
          : null)
    }

    function QuotaEntry({ wide, t, store, panelStore, useSessions }) {
      const sessionsHook = useSessions === undefined ? fallbackSessionsHook : useSessions
      const current = sessionsHook(state => currentSessionId(state))
      const previous = sessionsHook(state => {
        if (state === null || state === undefined || state.byId === undefined) return undefined
        const currentId = currentSessionId(state)
        let bestId
        let bestAt = -1
        for (const session of Object.values(state.byId)) {
          if (session === null || session === undefined) continue
          if (session.id === currentId || session.blank === true || session.origin === 'subagent') continue
          if (typeof session.updatedAt === 'number' && session.updatedAt > bestAt) {
            bestAt = session.updatedAt
            bestId = session.id
          }
        }
        return bestId
      })
      React.useEffect(() => { store.setContext(current, previous) }, [current, previous, store])
      const snapshot = useSnapshot(store)
      const panel = useSnapshot(panelStore)
      const triggerRef = React.useRef(null)
      React.useEffect(() => {
        if (panel.open) panelStore.reposition()
      }, [wide, panel.open, panelStore])
      React.useEffect(() => () => panelStore.close(), [panelStore])
      const value = triggerValue(snapshot)
      return h('div', { className: `quota-root${wide ? '' : ' is-rail'}` },
        h('button', {
          ref: triggerRef,
          type: 'button',
          className: 'quota-trigger',
          title: wide ? undefined : t('label') + ' · ' + value,
          'aria-label': t('label') + ' · ' + value,
          'aria-haspopup': 'dialog',
          'aria-expanded': panel.open,
          onClick: () => { panelStore.toggle(triggerRef.current) },
        },
        h('span', { className: 'quota-trigger-icon' }, h(IconWallet, { size: wide ? 16 : 18 })),
        wide ? h('span', { className: 'quota-trigger-label' }, t('label')) : null,
        wide ? h('span', { className: 'quota-trigger-value' }, value) : null))
    }

    function QuotaPanel({ t, store, panelStore, useSessions }) {
      const panel = useSnapshot(panelStore)
      const snapshot = useSnapshot(store)
      const panelRef = React.useRef(null)
      const sessionsHook = useSessions === undefined ? fallbackSessionsHook : useSessions
      const chatId = snapshot.data !== null && snapshot.data.chat !== null ? snapshot.data.chat.id : undefined
      const displayTitle = sessionsHook(state => {
        if (chatId === undefined || state === null || state === undefined || state.byId === undefined) return undefined
        const session = state.byId[chatId]
        return session === undefined || session === null ? undefined : session.displayTitle
      })

      React.useEffect(() => {
        if (!panel.open) return undefined
        panelStore.reposition()
        void store.refresh(true, false)
        const onPointer = (event) => {
          if (panelRef.current !== null && panelRef.current.contains(event.target)) return
          const trigger = panelStore.getSnapshot().trigger
          if (trigger !== null && trigger !== undefined && trigger.contains(event.target)) return
          panelStore.close()
        }
        const onKey = (event) => {
          if (event.key === 'Escape') {
            panelStore.close()
            const trigger = panelStore.getSnapshot().trigger
            if (trigger !== null && trigger !== undefined) trigger.focus()
            return
          }
          if (event.key !== 'Tab') return
          const panelElement = panelRef.current
          if (panelElement === null) return
          const focusables = [...panelElement.querySelectorAll(
            'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
          )]
          if (focusables.length === 0) {
            event.preventDefault()
            panelElement.focus()
            return
          }
          const first = focusables[0]
          const last = focusables[focusables.length - 1]
          const active = document.activeElement
          if (event.shiftKey && (active === first || active === panelElement)) {
            event.preventDefault()
            last.focus()
          } else if (!event.shiftKey && active === last) {
            event.preventDefault()
            first.focus()
          }
        }
        const onResize = () => panelStore.reposition()
        let observer = null
        const trigger = panelStore.getSnapshot().trigger
        if (trigger !== null && trigger !== undefined && typeof ResizeObserver !== 'undefined') {
          observer = new ResizeObserver(() => panelStore.reposition())
          observer.observe(trigger)
        }
        document.addEventListener('pointerdown', onPointer, true)
        document.addEventListener('keydown', onKey)
        window.addEventListener('resize', onResize)
        const panelElement = panelRef.current
        if (panelElement !== null) panelElement.focus({ preventScroll: true })
        return () => {
          document.removeEventListener('pointerdown', onPointer, true)
          document.removeEventListener('keydown', onKey)
          window.removeEventListener('resize', onResize)
          if (observer !== null) observer.disconnect()
        }
      }, [panel.open, store, panelStore])

      if (!panel.open || panel.anchor === null) return null
      return h('section', {
        ref: panelRef,
        className: 'quota-panel',
        style: panel.anchor,
        role: 'dialog',
        'aria-label': t('panel.title'),
        tabIndex: -1,
      },
      h('header', { className: 'quota-head' },
        h('span', { className: 'quota-title' }, t('panel.title')),
        h('button', {
          type: 'button',
          className: 'quota-icon-btn',
          'aria-label': t('panel.refresh'),
          title: t('panel.refresh'),
          'data-spin': snapshot.phase === 'refreshing' ? 'true' : undefined,
          onClick: () => { void store.refresh(true, true) },
        }, h(IconRefresh, { size: 15 }))),
      h('div', {
        className: 'quota-body',
        tabIndex: 0,
        role: 'group',
        'aria-label': t('panel.title'),
      },
      // The body renders the snapshot; the updated line lives here so the
      // scroll region keeps one owner.
      h(PanelBody, {
        t,
        snapshot,
        displayTitle,
        onRetry: () => { void store.refresh(true, true) },
      })))
    }

    function apply(ctx) {
      ctx.effect(() => ctx.locale.register(NS, { zh, en }), 'quota-usage: dictionaries')
      ctx.effect(() => {
        const style = document.createElement('style')
        style.setAttribute('data-dsh-plugin', '@local/quota-usage')
        style.textContent = CSS
        document.head.appendChild(style)
        return () => { style.remove() }
      }, 'quota-usage: styles')
      const store = createStore()
      const panelStore = createPanelStore()
      ctx.effect(() => {
        store.start()
        return () => { store.stop() }
      }, 'quota-usage: polling')
      ctx.slots.inject('sidebar.footer.action', () => ctx.slots.register({
        name: 'sidebar.footer.action',
        id: 'quota-usage',
        order: 10,
        locale: NS,
        inject: () => ({ store, panelStore }),
      }, QuotaEntry))
      ctx.slots.inject('shell.overlay', () => ctx.slots.register({
        name: 'shell.overlay',
        id: 'quota-usage-panel',
        order: 20,
        locale: NS,
        inject: () => ({ store, panelStore }),
      }, QuotaPanel))
    }

    return { inject: INJECT, apply }
  },
})
