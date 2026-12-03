/**
 * Quota and usage — Host half.
 *
 * One exact same-origin route (`GET /dsh-quota-usage/snapshot`) answers the
 * sidebar-foot entry: the remaining DeepSeek balance and the token usage plus
 * estimated cost of the most recent conversation that is not the one currently
 * open in the browser.
 *
 * Balance sources, in order:
 *   1. the profile's own account service (a signed-in DeepSeek account);
 *   2. the configured DeepSeek API key, through the platform balance endpoint.
 * Amounts never leave the machine: the route is fenced by the composition's
 * connection service (or a loopback fence when that service is absent), and
 * the usage is folded from the local session log only.
 */

export const name = 'quota-usage'
export const inject = ['webServer']

const ROUTE = '/dsh-quota-usage/snapshot'
const BALANCE_TTL_MS = 30_000
const BALANCE_FORCE_TTL_MS = 2_000
const SESSION_TTL_MS = 30_000
const PREVIOUS_SESSION_TTL_MS = 300_000
const BALANCE_TIMEOUT_MS = 8_000
const API_BALANCE_URL = 'https://api.deepseek.com/user/balance'
const API_KEY_REF = 'DEEPSEEK_API_KEY'
const MAX_CANDIDATES = 6
const MAX_CACHED_SESSIONS = 32

/**
 * Official DeepSeek list prices per 1M tokens, in the wallet's currency:
 * cache-hit input, cache-miss input (cache writes are billed as misses), output.
 * Off-peak is the listed rate; peak hours are double. Source:
 * https://api-docs.deepseek.com/quick_start/pricing (read 2026-12).
 */
const PRICES = {
  CNY: {
    'deepseek-flash': { hit: 0.02, miss: 1, out: 4 },
    'deepseek-v4-pro': { hit: 0.15, miss: 4.5, out: 13.5 },
  },
  USD: {
    'deepseek-flash': { hit: 0.003, miss: 0.15, out: 0.6 },
    'deepseek-v4-pro': { hit: 0.022, miss: 0.66, out: 1.98 },
  },
}
const PRICE_ALIASES = {
  'deepseek-v4-flash': 'deepseek-flash',
  'deepseek-v4-flash-vision-exp': 'deepseek-flash',
  'deepseek-v4.1-flash-expires-on-0910': 'deepseek-flash',
}
const PRICING_NOTE = 'DeepSeek 2026-12 list prices'

/** Start the route when the browser carrier mounts. */
export function apply(ctx) {
  const readSnapshot = createSnapshotReader(ctx)
  ctx.effect(() => ctx.webServer.register({
    kind: 'exact',
    path: ROUTE,
    handler: (req, res) => {
      handle(ctx, readSnapshot, req, res).catch((error) => {
        const message = error !== null && typeof error === 'object' && typeof error.message === 'string'
          ? error.message
          : String(error)
        if (!res.headersSent) sendJson(res, 500, { ok: false, error: message })
        else res.end()
      })
    },
  }), `quota-usage: GET ${ROUTE}`)
}

/**
 * Build the cached snapshot reader for one plugin life.
 * @param ctx - Host context.
 * @returns `(currentSessionId, previousSessionId, force) => Promise<snapshot>`.
 */
function createSnapshotReader(ctx) {
  const sessions = new Map()
  let balanceCache = null
  let balanceInFlight = null

  const readBalance = async (force) => {
    const now = Date.now()
    const ttl = force ? BALANCE_FORCE_TTL_MS : BALANCE_TTL_MS
    if (balanceCache !== null && now - balanceCache.at < ttl) return balanceCache.value
    if (balanceInFlight !== null) return balanceInFlight
    balanceInFlight = (async () => {
      const account = await readAccountBalance(ctx)
      if (account !== null && account.status === 'ready') return account
      const keyed = await readApiKeyBalance(ctx)
      if (keyed !== null) return keyed
      return account ?? {
        status: 'unavailable', source: null, reason: 'no-credentials', wallets: [],
      }
    })().then((value) => {
      balanceCache = { at: Date.now(), value: { ...value, checkedAt: Date.now() } }
      return balanceCache.value
    }).finally(() => {
      balanceInFlight = null
    })
    return balanceInFlight
  }

  const readSessionSummary = async (header, currency, ttlMs) => {
    const key = `${header.id}:${currency}`
    const cached = sessions.get(key)
    if (cached !== undefined && Date.now() - cached.at < cached.ttl) return cached.value
    const value = await summarizeSession(ctx, header, currency)
    if (value === null) return null
    if (sessions.size >= MAX_CACHED_SESSIONS) sessions.clear()
    sessions.set(key, { at: Date.now(), value, ttl: ttlMs })
    return value
  }

  const listCandidates = async () => {
    let query = null
    try { query = ctx.get('sessionQuery') } catch { query = null }
    if (query != null && typeof query.listSessions === 'function') {
      const records = await query.listSessions()
      return records
        .filter(record => record && record.header && record.header.id && record.header.origin !== 'subagent')
        .map(record => record.header)
        .sort((left, right) => (right.createdAt || 0) - (left.createdAt || 0))
    }
    let store = null
    try { store = ctx.get('sessions') } catch { store = null }
    const live = store != null && typeof store.list === 'function' ? store.list() : []
    return live
      .filter(session => session && session.header && session.header.origin !== 'subagent')
      .map(session => session.header)
      .reverse()
  }

  const readLastChat = async (currentId, previousId, currency) => {
    let candidates = []
    try { candidates = await listCandidates() } catch { candidates = [] }
    if (candidates.length === 0) return null
    const byId = new Map(candidates.map(header => [header.id, header]))
    if (previousId !== '' && previousId !== currentId && byId.has(previousId)) {
      const summary = await readSessionSummary(byId.get(previousId), currency, PREVIOUS_SESSION_TTL_MS)
      if (summary !== null && summary.requests > 0) return { ...summary, current: false }
    }
    for (const header of candidates.slice(0, MAX_CANDIDATES)) {
      if (header.id === currentId) continue
      const summary = await readSessionSummary(header, currency, PREVIOUS_SESSION_TTL_MS)
      if (summary !== null && summary.requests > 0) return { ...summary, current: false }
    }
    if (currentId !== '' && byId.has(currentId)) {
      const summary = await readSessionSummary(byId.get(currentId), currency, SESSION_TTL_MS)
      if (summary !== null && summary.requests > 0) return { ...summary, current: true }
    }
    return null
  }

  return async (currentId, previousId, force) => {
    const balance = await readBalance(force)
    const currency = primaryCurrency(balance)
    const chat = await readLastChat(currentId, previousId, currency)
    return {
      ok: true,
      now: Date.now(),
      pricing: { note: PRICING_NOTE, estimated: true },
      balance,
      chat,
    }
  }
}

/** Require the connection fence (or a loopback fence), and answer rejections. */
async function handle(ctx, readSnapshot, req, res) {
  if (!admit(ctx, req, res)) return
  if (req.method !== 'GET') {
    res.statusCode = 405
    res.setHeader('allow', 'GET')
    res.end()
    return
  }
  let url = null
  try { url = new URL(String(req.url), 'http://localhost') } catch { url = null }
  const current = url === null ? '' : (url.searchParams.get('current') || '')
  const previous = url === null ? '' : (url.searchParams.get('previous') || '')
  const force = url !== null && url.searchParams.get('fresh') === '1'
  const snapshot = await readSnapshot(current, previous, force)
  sendJson(res, 200, snapshot)
}

/** Apply the composition's trust fence, falling back to loopback-only. */
function admit(ctx, req, res) {
  let connection = null
  try { connection = ctx.get('connection') } catch { connection = null }
  if (connection != null && typeof connection.requestRejection === 'function') {
    let rejection
    try { rejection = connection.requestRejection(req) } catch { rejection = 403 }
    if (rejection) {
      sendJson(res, rejection, { ok: false, error: rejection === 401 ? 'unauthorized' : 'forbidden' })
      return false
    }
    return true
  }
  const remote = (req.socket && req.socket.remoteAddress) || ''
  const loopback = remote === '127.0.0.1' || remote === '::1' || remote === '::ffff:127.0.0.1'
  if (!loopback) {
    sendJson(res, 403, { ok: false, error: 'forbidden' })
    return false
  }
  const host = String(req.headers.host || '')
  const own = ownHost(ctx)
  if (!/^(?:127\.0\.0\.1|localhost|\[::1\])(?::\d+)?$/.test(host) && !(own !== '' && host === own)) {
    sendJson(res, 403, { ok: false, error: 'forbidden' })
    return false
  }
  if (req.headers['sec-fetch-site'] === 'cross-site') {
    sendJson(res, 403, { ok: false, error: 'forbidden' })
    return false
  }
  const origin = req.headers.origin
  if (origin !== undefined) {
    try {
      if (new URL(origin).host !== host) {
        sendJson(res, 403, { ok: false, error: 'forbidden' })
        return false
      }
    } catch {
      sendJson(res, 403, { ok: false, error: 'forbidden' })
      return false
    }
  }
  return true
}

function ownHost(ctx) {
  try { return new URL(ctx.webServer.getOrigin()).host } catch { return '' }
}

function sendJson(res, status, payload) {
  res.statusCode = status
  res.setHeader('content-type', 'application/json; charset=utf-8')
  res.setHeader('cache-control', 'no-store')
  res.end(JSON.stringify(payload))
}

/** Wallet currency used for pricing and for the headline number. */
function primaryCurrency(balance) {
  const wallets = balance && Array.isArray(balance.wallets) ? balance.wallets : []
  const cny = wallets.find(wallet => wallet.currency === 'CNY')
  const chosen = cny ?? wallets[0]
  return chosen !== undefined && chosen.currency === 'USD' ? 'USD' : 'CNY'
}

/** Read the signed-in account's recharge and granted wallets. */
async function readAccountBalance(ctx) {
  let account = null
  try { account = ctx.get('deepseekAccount') } catch { account = null }
  if (account == null || typeof account.getBalance !== 'function') return null
  try {
    const result = await withTimeout(account.getBalance(clientMetadata()), BALANCE_TIMEOUT_MS)
    if (result === null || result === undefined) {
      return { status: 'unavailable', source: null, reason: 'signed-out', wallets: [] }
    }
    if (result.status !== 'ready') {
      return { status: 'unavailable', source: null, reason: 'failed', wallets: [] }
    }
    return {
      status: 'ready',
      source: 'account',
      reason: null,
      wallets: mergeWallets(result.value, result.bonusWallets),
    }
  } catch {
    return { status: 'unavailable', source: null, reason: 'failed', wallets: [] }
  }
}

/** Read the platform balance with the profile's configured API key. */
async function readApiKeyBalance(ctx) {
  let credentials = null
  try { credentials = ctx.get('credentials') } catch { credentials = null }
  if (credentials == null || typeof credentials.resolve !== 'function') return null
  let resolved
  try { resolved = await credentials.resolve(API_KEY_REF) } catch { return null }
  if (resolved === undefined || resolved === null || typeof resolved.value !== 'string' || resolved.value === '') {
    return null
  }
  const failed = { status: 'unavailable', source: null, reason: 'key-failed', wallets: [] }
  let response
  try {
    response = await fetch(API_BALANCE_URL, {
      headers: { authorization: `Bearer ${resolved.value}`, accept: 'application/json' },
      signal: AbortSignal.timeout(BALANCE_TIMEOUT_MS),
    })
  } catch {
    return failed
  }
  if (!response.ok) return failed
  let body
  try { body = await response.json() } catch { return failed }
  const infos = body !== null && typeof body === 'object' && Array.isArray(body.balance_infos)
    ? body.balance_infos
    : []
  const wallets = []
  for (const info of infos) {
    if (info === null || typeof info !== 'object') continue
    if (info.currency !== 'CNY' && info.currency !== 'USD') continue
    const recharge = numberOr(info.topped_up_balance, 0)
    const bonus = numberOr(info.granted_balance, 0)
    wallets.push({
      currency: info.currency,
      recharge,
      bonus,
      total: numberOr(info.total_balance, recharge + bonus),
    })
  }
  if (wallets.length === 0) return failed
  return { status: 'ready', source: 'api-key', reason: null, wallets }
}

/** Fold the recharge and granted wallet lists into one row per currency. */
function mergeWallets(normal, bonus) {
  const byCurrency = new Map()
  const row = (currency) => {
    let entry = byCurrency.get(currency)
    if (entry === undefined) {
      entry = { currency, recharge: 0, bonus: 0 }
      byCurrency.set(currency, entry)
    }
    return entry
  }
  for (const wallet of Array.isArray(normal) ? normal : []) {
    if (wallet === null || typeof wallet !== 'object') continue
    if (wallet.currency !== 'CNY' && wallet.currency !== 'USD') continue
    row(wallet.currency).recharge += numberOr(wallet.balance, 0)
  }
  for (const wallet of Array.isArray(bonus) ? bonus : []) {
    if (wallet === null || typeof wallet !== 'object') continue
    if (wallet.currency !== 'CNY' && wallet.currency !== 'USD') continue
    row(wallet.currency).bonus += numberOr(wallet.balance, 0)
  }
  return [...byCurrency.values()].map(entry => ({
    ...entry,
    total: round2(entry.recharge + entry.bonus),
  }))
}

/** Fold one session log into usage totals and an estimated cost. */
async function summarizeSession(ctx, header, currency) {
  let events = []
  try {
    let query = null
    try { query = ctx.get('sessionQuery') } catch { query = null }
    if (query != null && typeof query.readSession === 'function') {
      const snapshot = await query.readSession(header.id)
      events = snapshot !== null && Array.isArray(snapshot.events) ? snapshot.events : []
    } else {
      let store = null
      try { store = ctx.get('sessions') } catch { store = null }
      const session = store != null && typeof store.get === 'function' ? store.get(header.id) : undefined
      if (session === undefined) return null
      events = typeof session.snapshotEvents === 'function' ? session.snapshotEvents() : []
    }
  } catch {
    return null
  }
  let input = 0
  let output = 0
  let cacheRead = 0
  let cacheWrite = 0
  let total = 0
  let cost = 0
  let requests = 0
  let turns = 0
  let updatedAt = numberOr(header.createdAt, 0)
  const models = []
  for (const event of events) {
    if (event === null || typeof event !== 'object') continue
    if (typeof event.time === 'number' && event.time > updatedAt) updatedAt = event.time
    if (event.type === 'turn/end') turns += 1
    if (event.type !== 'assistant/message') continue
    const data = event.data !== null && typeof event.data === 'object' ? event.data : {}
    const usage = data.usage
    if (usage === null || typeof usage !== 'object') continue
    requests += 1
    const model = data.message !== null && typeof data.message === 'object'
      && data.message.source !== null && typeof data.message.source === 'object'
      ? String(data.message.source.model || '')
      : ''
    const messageInput = numberOr(usage.inputTokens, 0)
    const messageOutput = numberOr(usage.outputTokens, 0)
    const messageRead = numberOr(usage.cacheReadTokens, 0)
    const messageWrite = numberOr(usage.cacheWriteTokens, 0)
    const messageTotal = numberOr(usage.totalTokens, messageInput + messageOutput + messageRead + messageWrite)
    input += messageInput
    output += messageOutput
    cacheRead += messageRead
    cacheWrite += messageWrite
    total += messageTotal
    cost += priceUsage(
      { input: messageInput, output: messageOutput, cacheRead: messageRead, cacheWrite: messageWrite },
      model,
      currency,
      typeof event.time === 'number' ? event.time : Date.now(),
    )
    if (model !== '' && !models.includes(model)) models.push(model)
  }
  if (requests === 0) {
    return {
      id: header.id,
      title: fallbackTitle(header),
      createdAt: numberOr(header.createdAt, 0),
      updatedAt,
      turns,
      requests: 0,
      models,
      currency,
      tokens: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 0 },
      cost: 0,
    }
  }
  return {
    id: header.id,
    title: fallbackTitle(header),
    createdAt: numberOr(header.createdAt, 0),
    updatedAt,
    turns,
    requests,
    models,
    currency,
    tokens: { input, output, cacheRead, cacheWrite, total },
    cost: round6(cost),
  }
}

/** Price one assistant message from its disjoint usage counters. */
function priceUsage(usage, model, currency, time) {
  const table = PRICES[currency] ?? PRICES.CNY
  const canonical = PRICE_ALIASES[model] ?? model
  const price = table[canonical] ?? table['deepseek-flash']
  const tier = isPeak(time) ? 2 : 1
  return tier * (
    usage.input * price.miss
    + usage.cacheRead * price.hit
    + usage.cacheWrite * price.miss
    + usage.output * price.out
  ) / 1e6
}

/**
 * Peak hours are 01:00–04:00 and 06:00–10:00 UTC on weekdays; Chinese public
 * holidays are ignored, so those days are priced as peak when they fall on a
 * weekday.
 */
function isPeak(time) {
  const date = new Date(time)
  const day = date.getUTCDay()
  if (day === 0 || day === 6) return false
  const hour = date.getUTCHours() + date.getUTCMinutes() / 60
  return (hour >= 1 && hour < 4) || (hour >= 6 && hour < 10)
}

/** Base name of the session's working directory, used only as a neutral fallback. */
function fallbackTitle(header) {
  const cwd = typeof header.cwd === 'string' ? header.cwd : ''
  const base = cwd.split(/[\\/]/u).filter(Boolean).pop()
  return base ?? ''
}

function clientMetadata() {
  let locale = 'en'
  try { locale = Intl.DateTimeFormat().resolvedOptions().locale || 'en' } catch { locale = 'en' }
  return {
    version: '1.0.0',
    locale,
    timezoneOffsetSeconds: -new Date().getTimezoneOffset() * 60,
  }
}

function withTimeout(promise, ms) {
  let timer
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new Error('timeout')), ms)
  })
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer))
}

function numberOr(value, fallback) {
  const number = typeof value === 'number' ? value : Number(value)
  return Number.isFinite(number) ? number : fallback
}

function round2(value) {
  return Math.round(value * 100) / 100
}

function round6(value) {
  return Math.round(value * 1e6) / 1e6
}
