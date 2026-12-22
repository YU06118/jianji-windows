/**
 * shared/core.js —— 简记核心逻辑（纯函数，双端共用）
 * 需求文档 Q26：核心记账/统计逻辑代码尽量一致；界面层两端各自原生。
 * 本文件不依赖 wx / DOM / Node 特有 API，可在小程序、WebView、Node 测试中直接运行。
 *
 * 口径与小程序模板 utils/money.js 完全一致：金额先转「分」整数再运算。
 */

// ---------- 金额精度（Q27 人民币两位小数）----------
function toCents(yuan) {
  const n = Number(yuan)
  if (!isFinite(n)) return 0
  return Math.round(n * 100)
}
function toYuan(cents) { return Math.round(cents) / 100 }
function sumYuan(list) {
  let c = 0
  for (let i = 0; i < list.length; i++) c += toCents(list[i])
  return toYuan(c)
}
function fmt(yuan, digits) {
  const n = Number(yuan) || 0
  const neg = n < 0
  const abs = Math.abs(n)
  const rounded = Math.round(abs * 100) / 100
  let intPart, decPart
  if (digits === 2) {
    intPart = String(Math.floor(rounded + 1e-9))
    decPart = String(Math.round((rounded - Math.floor(rounded + 1e-9)) * 100)).padStart(2, '0')
  } else {
    if (Math.abs(rounded - Math.round(rounded)) < 1e-9) { intPart = String(Math.round(rounded)); decPart = '' }
    else { intPart = String(Math.floor(rounded + 1e-9)); decPart = String(Math.round((rounded - Math.floor(rounded + 1e-9)) * 100)).padStart(2, '0') }
  }
  intPart = intPart.replace(/\B(?=(\d{3})+(?!\d))/g, ',')
  return (neg ? '-' : '') + intPart + (decPart ? '.' + decPart : '')
}

// ---------- 日期与周期（Q9 周/月/年/近3年/近5年）----------
function monthKey(date) { return String(date || '').slice(0, 7) }
function yearKey(date) { return String(date || '').slice(0, 4) }
function inRange(date, dim, anchorDate) {
  const a = anchorDate || new Date().toISOString().slice(0, 10)
  if (dim === 'all') return true
  if (dim === 'month') return monthKey(date) === monthKey(a)
  if (dim === 'year') return yearKey(date) === yearKey(a)
  if (dim === 'week') {
    const d = new Date(date), b = new Date(a)
    const day = (b.getDay() + 6) % 7 // 周一为一周起点
    b.setDate(b.getDate() - day); b.setHours(0, 0, 0, 0)
    const e = new Date(b); e.setDate(e.getDate() + 7)
    return d >= b && d < e
  }
  if (dim === 'last3y' || dim === 'last5y') {
    const n = dim === 'last3y' ? 3 : 5
    return Number(yearKey(date)) >= Number(yearKey(a)) - n + 1
  }
  return true
}

// ---------- 记录过滤：软删除 + 检索（Q11 四类检索）----------
// filters: { keyword, type:'expense'|'income'|null, cat, dateFrom, dateTo, amountMin, amountMax, includeDeleted }
function filterRecords(records, filters) {
  const f = filters || {}
  const kw = (f.keyword || '').trim().toLowerCase()
  return (records || []).filter(function (r) {
    if (!f.includeDeleted && r.deleted) return false
    if (f.type && r.type !== f.type) return false
    if (f.cat && r.cat !== f.cat) return false
    if (kw && String(r.note || '').toLowerCase().indexOf(kw) < 0) return false
    if (f.dateFrom && r.date < f.dateFrom) return false
    if (f.dateTo && r.date > f.dateTo) return false
    if (f.amountMin !== undefined && Number(r.amount) < Number(f.amountMin)) return false
    if (f.amountMax !== undefined && Number(r.amount) > Number(f.amountMax)) return false
    return true
  })
}

// ---------- 统计汇总（Q9/Q10）----------
function summarize(records) {
  let income = 0, expense = 0
  const byCat = {}
  const list = records || []
  for (let i = 0; i < list.length; i++) {
    const r = list[i]
    if (r.deleted) continue
    if (r.type === 'income') income += toCents(r.amount)
    else { expense += toCents(r.amount); byCat[r.cat] = (byCat[r.cat] || 0) + toCents(r.amount) }
  }
  const inc = toYuan(income), exp = toYuan(expense)
  const catArr = Object.keys(byCat).map(function (k) { return { cat: k, amount: toYuan(byCat[k]) } })
  catArr.sort(function (a, b) { return b.amount - a.amount })
  return {
    income: inc,
    expense: exp,
    balance: toYuan(income - expense),
    savingsRate: inc > 0 ? Math.round((income - expense) / income * 100) : 0,
    byCat: catArr
  }
}

/** 按周/月分组的趋势序列（Q10 折线/面积图） */
function trendSeries(records, dim, anchorDate) {
  const buckets = {}
  const list = records || []
  for (let i = 0; i < list.length; i++) {
    const r = list[i]
    if (r.deleted) continue
    const key = dim === 'month' ? monthKey(r.date) : dim === 'year' ? yearKey(r.date) : r.date
    if (!buckets[key]) buckets[key] = { key: key, income: 0, expense: 0 }
    if (r.type === 'income') buckets[key].income += toCents(r.amount)
    else buckets[key].expense += toCents(r.amount)
  }
  return Object.keys(buckets).sort().map(function (k) {
    return { key: k, income: toYuan(buckets[k].income), expense: toYuan(buckets[k].expense) }
  })
}

/** 日历热力图数据（Q10）：YYYY-MM-DD -> 当日支出 */
function heatmap(records) {
  const m = {}
  const list = records || []
  for (let i = 0; i < list.length; i++) {
    const r = list[i]
    if (r.deleted || r.type !== 'expense') continue
    m[r.date] = (m[r.date] || 0) + toCents(r.amount)
  }
  const out = {}
  Object.keys(m).forEach(function (k) { out[k] = toYuan(m[k]) })
  return out
}

// ---------- 导出汇总口径（Q12 PDF/CSV/JSON）----------
/** CSV 行转义：逗号、引号、换行、公式注入前缀（与安全层一致） */
function csvCell(v) {
  let s = String(v === null || v === undefined ? '' : v)
  if (/^[=+\-@]/.test(s)) s = "'" + s // 防表格公式注入
  if (/[",\n\r]/.test(s)) s = '"' + s.replace(/"/g, '""') + '"'
  return s
}
function toCSV(records, categories) {
  const catName = {}
  ;(categories || []).forEach(function (c) { catName[c.id] = c.name })
  const head = ['日期', '类型', '分类', '金额', '备注'].join(',')
  const rows = (records || []).filter(function (r) { return !r.deleted }).map(function (r) {
    return [r.date, r.type === 'income' ? '收入' : '支出', catName[r.cat] || r.cat,
      fmt(r.amount, 2), r.note || ''].map(csvCell).join(',')
  })
  return [head].concat(rows).join('\r\n')
}

/** 生成 JSON 备份文件对象（旧 v1，仅保留读入兼容；新导出走 v3） */
function makeBackup(records, categories, recurring, settings) {
  return {
    app: '简记',
    version: 1,
    exportedAt: new Date().toISOString(),
    records: records || [],
    categories: categories || [],
    recurring: recurring || [],
    settings: settings || {}
  }
}

// ============================================================================
// 简记备份 v3 契约（与小程序 types/index.d.ts、import.service.ts、migration.ts 同口径）
// 金额整数「分」；日期 YYYY-MM-DD；删除用 isDeleted 墓碑；未知顶层字段忽略。
// ============================================================================

var V3_SCHEMA_VERSION = 3

function isRecord(value) { return typeof value === 'object' && value !== null && !Array.isArray(value) }
function isDateStr(v) {
  var s = String(v || '')
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return false
  var y = Number(s.slice(0, 4)), m = Number(s.slice(5, 7)), d = Number(s.slice(8, 10))
  if (y < 2000 || y > 2100) return false
  if (m < 1 || m > 12) return false
  return d >= 1 && d <= new Date(y, m, 0).getDate()
}
function isMonthKey(v) {
  var s = String(v || '')
  if (!/^\d{4}-\d{2}$/.test(s)) return false
  var y = Number(s.slice(0, 4)), m = Number(s.slice(5, 7))
  return y >= 2000 && y <= 2100 && m >= 1 && m <= 12
}
function safeInt(v) { return Number.isSafeInteger(v) ? v : 0 }

/** 标签清洗：trim、去空、去重、单标签 ≤8 字、最多 5 个（utils/tags.ts 同口径） */
function normalizeTags(input) {
  var source = Array.isArray(input)
    ? input
    : (typeof input === 'string' ? input.split(/[,，\s]+/) : [])
  var result = []
  for (var i = 0; i < source.length; i++) {
    var item = source[i]
    if (typeof item !== 'string') continue
    var tag = item.trim().slice(0, 8)
    if (!tag || result.indexOf(tag) >= 0) continue
    result.push(tag)
    if (result.length >= 5) break
  }
  return result
}

/** 历史标签按使用频次排序供选择（utils/tags.ts 同口径） */
function collectHistoryTags(records, limit) {
  var max = limit === undefined ? 20 : limit
  var counts = {}
  ;(records || []).forEach(function (r) {
    if (r && r.isDeleted) return
    normalizeTags(r && r.tags).forEach(function (tag) {
      counts[tag] = (counts[tag] || 0) + 1
    })
  })
  return Object.keys(counts).sort(function (a, b) {
    return counts[b] - counts[a] || a.localeCompare(b)
  }).slice(0, Math.max(0, max))
}

function stampFromMs(ms) { return new Date(ms || Date.now()).toISOString() }

function normalizeAccount(input) {
  var p = input || {}
  var now = new Date().toISOString()
  return {
    _id: typeof p._id === 'string' ? p._id : '',
    name: typeof p.name === 'string' ? p.name : '未分类',
    type: p.type === 'income' ? 'income' : 'expense',
    icon: typeof p.icon === 'string' ? p.icon : 'circle',
    color: typeof p.color === 'string' ? p.color : '#6B4EFF',
    sortOrder: typeof p.sortOrder === 'number' ? p.sortOrder : 0,
    builtIn: p.builtIn === true,
    isDeleted: p.isDeleted === true,
    createdAt: p.createdAt || now,
    updatedAt: p.updatedAt || now,
    parentId: (typeof p.parentId === 'string' && p.parentId.length > 0) ? p.parentId : null
  }
}

function normalizeRecord(input) {
  var p = input || {}
  var now = Date.now()
  var updatedMs = typeof p.updatedAtMs === 'number' ? p.updatedAtMs : (p.updatedAt ? (Date.parse(p.updatedAt) || now) : now)
  var createdMs = typeof p.createdAtMs === 'number' ? p.createdAtMs : (p.createdAt ? (Date.parse(p.createdAt) || now) : now)
  return {
    _id: typeof p._id === 'string' ? p._id : '',
    accountId: typeof p.accountId === 'string' ? p.accountId : '',
    type: p.type === 'income' ? 'income' : 'expense',
    amountInCents: safeInt(p.amountInCents),
    note: typeof p.note === 'string' ? p.note : '',
    date: typeof p.date === 'string' ? p.date : '',
    images: Array.isArray(p.images) ? p.images.filter(function (x) { return typeof x === 'string' }) : [],
    tags: normalizeTags(p.tags),
    isDeleted: p.isDeleted === true,
    createdAt: p.createdAt || stampFromMs(createdMs),
    updatedAt: p.updatedAt || stampFromMs(updatedMs),
    createdAtMs: createdMs,
    updatedAtMs: updatedMs
  }
}

function normalizeBudget(input) {
  var p = input || {}
  var now = Date.now()
  var updatedMs = typeof p.updatedAtMs === 'number' ? p.updatedAtMs : (p.updatedAt ? (Date.parse(p.updatedAt) || now) : now)
  var createdMs = typeof p.createdAtMs === 'number' ? p.createdAtMs : (p.createdAt ? (Date.parse(p.createdAt) || now) : now)
  return {
    _id: typeof p._id === 'string' ? p._id : '',
    month: typeof p.month === 'string' ? p.month : '',
    accountId: typeof p.accountId === 'string' ? p.accountId : null,
    amountInCents: safeInt(p.amountInCents),
    isDeleted: p.isDeleted === true,
    createdAt: p.createdAt || stampFromMs(createdMs),
    updatedAt: p.updatedAt || stampFromMs(updatedMs),
    createdAtMs: createdMs,
    updatedAtMs: updatedMs
  }
}

function normalizeRecurringRule(input) {
  var p = input || {}
  var now = Date.now()
  var updatedMs = typeof p.updatedAtMs === 'number' ? p.updatedAtMs : (p.updatedAt ? (Date.parse(p.updatedAt) || now) : now)
  var createdMs = typeof p.createdAtMs === 'number' ? p.createdAtMs : (p.createdAt ? (Date.parse(p.createdAt) || now) : now)
  var rawDay = Number(p.dayOfMonth)
  var day = Number.isFinite(rawDay) ? Math.min(31, Math.max(1, Math.round(rawDay))) : 1
  return {
    _id: typeof p._id === 'string' ? p._id : '',
    type: p.type === 'income' ? 'income' : 'expense',
    accountId: typeof p.accountId === 'string' ? p.accountId : '',
    amountInCents: safeInt(p.amountInCents),
    note: typeof p.note === 'string' ? p.note : '',
    dayOfMonth: day,
    startMonth: typeof p.startMonth === 'string' ? p.startMonth : '',
    endMonth: (typeof p.endMonth === 'string' && /^\d{4}-\d{2}$/.test(p.endMonth)) ? p.endMonth : null,
    enabled: p.enabled !== false,
    isDeleted: p.isDeleted === true,
    createdAt: p.createdAt || stampFromMs(createdMs),
    updatedAt: p.updatedAt || stampFromMs(updatedMs),
    createdAtMs: createdMs,
    updatedAtMs: updatedMs
  }
}

/** v3 备份校验（import.service.ts 同口径）：返回 valid/errors 与归一化后的四集合 */
function validateBackupV3(payload) {
  var errors = []
  var empty = { valid: false, errors: errors, accounts: [], records: [], budgets: [], recurring: [] }
  if (!isRecord(payload)) { errors.push('根节点必须是对象'); return empty }
  var accounts = Array.isArray(payload.accounts) ? payload.accounts : []
  var records = Array.isArray(payload.records) ? payload.records : []
  var budgets = Array.isArray(payload.budgets) ? payload.budgets : []
  var recurring = Array.isArray(payload.recurring) ? payload.recurring : []
  if (!Array.isArray(payload.accounts)) errors.push('accounts 必须是数组')
  if (!Array.isArray(payload.records)) errors.push('records 必须是数组')
  if (!Array.isArray(payload.budgets)) errors.push('budgets 必须是数组')
  if (payload.recurring !== undefined && !Array.isArray(payload.recurring)) errors.push('recurring 必须是数组')

  var seenIds = {}
  accounts.forEach(function (a, i) {
    if (!a || typeof a._id !== 'string' || a._id === '') errors.push('accounts[' + i + '] 缺少 _id')
    if (a && typeof a.name !== 'string') errors.push('accounts[' + i + '].name 非法')
    if (a && a.type !== 'income' && a.type !== 'expense') errors.push('accounts[' + i + '].type 非法')
    if (a) {
      if (seenIds[a._id]) errors.push('accounts[' + i + '] 存在重复 _id')
      seenIds[a._id] = true
    }
  })

  var recordIds = {}
  records.forEach(function (r, i) {
    if (!r || typeof r._id !== 'string' || r._id === '') errors.push('records[' + i + '] 缺少 _id')
    if (r && r.type !== 'income' && r.type !== 'expense') errors.push('records[' + i + '].type 非法')
    if (r && !Number.isSafeInteger(r.amountInCents)) errors.push('records[' + i + '].amountInCents 非法')
    if (r && typeof r.date !== 'string') errors.push('records[' + i + '].date 非法')
    else if (r && !isDateStr(r.date)) errors.push('records[' + i + '].date 不是合法日期')
    if (r && !Array.isArray(r.images)) errors.push('records[' + i + '].images 非法')
    if (r && r.tags !== undefined && !Array.isArray(r.tags)) errors.push('records[' + i + '].tags 非法')
    if (r) {
      if (recordIds[r._id]) errors.push('records[' + i + '] 存在重复 _id')
      recordIds[r._id] = true
    }
  })

  budgets.forEach(function (b, i) {
    if (!b || typeof b.month !== 'string' || !/^\d{4}-\d{2}$/.test(b.month)) errors.push('budgets[' + i + '].month 非法')
    if (b && !Number.isSafeInteger(b.amountInCents)) errors.push('budgets[' + i + '].amountInCents 非法')
  })

  var recurringIds = {}
  recurring.forEach(function (rule, i) {
    if (!rule || typeof rule._id !== 'string' || rule._id === '') errors.push('recurring[' + i + '] 缺少 _id')
    if (rule && rule.type !== 'income' && rule.type !== 'expense') errors.push('recurring[' + i + '].type 非法')
    if (rule && !Number.isSafeInteger(rule.amountInCents)) errors.push('recurring[' + i + '].amountInCents 非法')
    if (rule && (!Number.isInteger(rule.dayOfMonth) || rule.dayOfMonth < 1 || rule.dayOfMonth > 31)) errors.push('recurring[' + i + '].dayOfMonth 非法')
    if (rule && typeof rule.startMonth !== 'string') errors.push('recurring[' + i + '].startMonth 非法')
    if (rule) {
      if (recurringIds[rule._id]) errors.push('recurring[' + i + '] 存在重复 _id')
      recurringIds[rule._id] = true
    }
  })

  return {
    valid: errors.length === 0,
    errors: errors,
    accounts: accounts.map(normalizeAccount),
    records: records.map(normalizeRecord),
    budgets: budgets.map(normalizeBudget),
    recurring: recurring.map(normalizeRecurringRule)
  }
}

/** 构造 v3 备份对象（settings/goals 为桌面端扩展字段，小程序侧忽略） */
function buildBackupV3(data) {
  var d = data || {}
  return {
    schemaVersion: V3_SCHEMA_VERSION,
    exportedAt: new Date().toISOString(),
    accounts: (d.accounts || []).map(normalizeAccount),
    records: (d.records || []).map(normalizeRecord),
    budgets: (d.budgets || []).map(normalizeBudget),
    recurring: (d.recurring || []).map(normalizeRecurringRule),
    settings: d.settings && typeof d.settings === 'object' ? d.settings : {},
    goals: Array.isArray(d.goals) ? d.goals : []
  }
}

// ---------- 旧格式 → v3 记录/分类 转换 ----------

/** 旧 mama-ledger 记录（元）→ v3 记录（分） */
function legacyRecordToV3(r) {
  var p = r || {}
  var ts = Number(p.ts) || Date.now()
  var amount = Number(p.amount) > 0 ? toCents(p.amount) : 0
  return {
    _id: String(p.id || ''),
    accountId: String(p.cat || ''),
    type: p.type === 'income' ? 'income' : 'expense',
    amountInCents: amount,
    note: String(p.note || ''),
    date: String(p.date || ''),
    images: p.image ? [String(p.image)] : [],
    tags: [],
    isDeleted: p.deleted === 1 || p.deleted === true,
    createdAt: stampFromMs(ts),
    updatedAt: stampFromMs(ts),
    createdAtMs: ts,
    updatedAtMs: ts
  }
}

/** 旧 Rust 备份记录（Rust Record 形态，分）→ v3 记录 */
function rustRecordToV3(r) {
  var p = r || {}
  var ts = Number(p.ts) || Date.now()
  return {
    _id: String(p.id || ''),
    accountId: String(p.cat || ''),
    type: p.kind === 'income' ? 'income' : 'expense',
    amountInCents: safeInt(p.amount),
    note: String(p.note || ''),
    date: String(p.date || ''),
    images: p.image ? [String(p.image)] : [],
    tags: [],
    isDeleted: p.deleted === 1 || p.deleted === true,
    createdAt: stampFromMs(ts),
    updatedAt: stampFromMs(ts),
    createdAtMs: ts,
    updatedAtMs: ts
  }
}

/** 旧分类 → v3 Account */
function legacyCategoryToV3(c) {
  var p = c || {}
  return normalizeAccount({
    _id: p.id, name: p.name, type: p.kind || p.type,
    icon: p.icon, color: p.color,
    builtIn: p.custom === 0 || p.custom === false,
    parentId: null
  })
}

/**
 * 解析备份文本：先判 v3，再回落旧 mama-ledger / 旧「简记」v1。
 * 返回 { ok, format, accounts, records, budgets, recurring, settings, goals, msg, dropped }
 */
function parseBackup(text) {
  var raw = String(text === null || text === undefined ? '' : text)
  if (!raw.trim()) return { ok: false, msg: '没读到内容，请先选择备份文件' }
  var data
  try { data = JSON.parse(raw) } catch (e) { return { ok: false, msg: '文本格式不对，请检查备份是否完整' } }
  if (!isRecord(data)) return { ok: false, msg: '这不是简记的备份内容' }

  // v3：schemaVersion === 3
  if (data.schemaVersion === V3_SCHEMA_VERSION) {
    var v = validateBackupV3(data)
    if (!v.valid) return { ok: false, msg: v.errors.join('；') }
    return {
      ok: true, format: 'v3',
      accounts: v.accounts, records: v.records, budgets: v.budgets, recurring: v.recurring,
      settings: data.settings && typeof data.settings === 'object' ? data.settings : {},
      goals: Array.isArray(data.goals) ? data.goals : [],
      msg: '已恢复 ' + v.records.length + ' 笔记录', dropped: 0
    }
  }

  // 旧 mama-ledger：{ app:'mama-ledger', months: { 'YYYY-MM': [记录...] }, goals, settings }
  if (data.app === 'mama-ledger') {
    if (!data.months || typeof data.months !== 'object' || Array.isArray(data.months)) {
      return { ok: false, msg: '备份里没有找到账目数据' }
    }
    var records = []
    var dropped = 0
    Object.keys(data.months).forEach(function (ym) {
      if (!isMonthKey(ym)) return
      var list = Array.isArray(data.months[ym]) ? data.months[ym] : []
      list.forEach(function (r) {
        var rec = legacyRecordToV3(r)
        if (rec._id && rec.date && rec.amountInCents > 0) records.push(rec)
        else dropped++
      })
    })
    return {
      ok: true, format: 'mama-ledger',
      accounts: [], records: records, budgets: [], recurring: [],
      settings: data.settings && typeof data.settings === 'object' ? data.settings : {},
      goals: Array.isArray(data.goals) ? data.goals : [],
      msg: '已恢复 ' + records.length + ' 笔记录' + (dropped ? '（跳过 ' + dropped + ' 条异常数据）' : ''),
      dropped: dropped
    }
  }

  // 旧「简记」v1：{ app:'简记', records: Rust Record[], categories: Category[], settings }
  if (data.app === '简记' && Array.isArray(data.records)) {
    var recs = []
    var drop = 0
    data.records.forEach(function (r) {
      var rec = rustRecordToV3(r)
      if (rec._id && rec.date && rec.amountInCents >= 0) recs.push(rec)
      else drop++
    })
    var cats = Array.isArray(data.categories) ? data.categories.map(legacyCategoryToV3) : []
    return {
      ok: true, format: 'jianji-v1',
      accounts: cats, records: recs, budgets: [], recurring: [],
      settings: data.settings && typeof data.settings === 'object' ? data.settings : {},
      goals: [],
      msg: '已恢复 ' + recs.length + ' 笔记录' + (drop ? '（跳过 ' + drop + ' 条异常数据）' : ''),
      dropped: drop
    }
  }

  return { ok: false, msg: '这不是简记的备份内容（不支持的备份格式）' }
}

// ---------- 周期记账物化（recurring.service.ts 同口径，纯函数版） ----------

function daysInMonth(y, m) { return new Date(y, m, 0).getDate() }

function shiftMonth(month, delta) {
  var y = Number(month.slice(0, 4)), m = Number(month.slice(5, 7))
  var d = new Date(y, m - 1 + delta, 1)
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0')
}

/**
 * 算出截止 todayISO 还缺哪些周期记录。
 * rules: v3 RecurringRule[]；existingIds: 已有记录 _id 集合。
 * 返回待建记录数组（id = rec-rc-<ruleId>-<month>）；开始月在未来、规则停用/删除的不产生。
 */
function materializeDueRecurring(rules, existingIds, todayISO) {
  var todayMonth = String(todayISO || '').slice(0, 7)
  var out = []
  ;(rules || []).forEach(function (rule) {
    if (!rule.enabled || rule.isDeleted) return
    if (!/^\d{4}-\d{2}$/.test(rule.startMonth) || rule.startMonth > todayMonth) return
    if (rule.endMonth && rule.endMonth < rule.startMonth) return
    var month = rule.startMonth
    var seen = new Set(existingIds || [])
    while (month <= todayMonth) {
      if (rule.endMonth && month > rule.endMonth) break
      var recordId = 'rec-rc-' + rule._id + '-' + month
      if (seen.has(recordId)) { month = shiftMonth(month, 1); continue }
      var y = Number(month.slice(0, 4)), m = Number(month.slice(5, 7))
      var day = Math.min(rule.dayOfMonth, daysInMonth(y, m))
      var date = month + '-' + String(day).padStart(2, '0')
      if (date > todayISO) break
      var now = Date.now()
      seen.add(recordId)
      out.push({
        _id: recordId, accountId: rule.accountId, type: rule.type,
        amountInCents: rule.amountInCents, note: rule.note, date: date, images: [],
        tags: [], isDeleted: false, createdAt: new Date(now).toISOString(),
        updatedAt: new Date(now).toISOString(), createdAtMs: now, updatedAtMs: now
      })
      month = shiftMonth(month, 1)
    }
  })
  return out
}

// ---------- 统计补全：环比 / 日均 / 日历热力（stats.service.ts 同口径，v3 记录） ----------

function todayDate() { return new Date().toISOString().slice(0, 10) }

function monthRecordsV3(records, month) {
  return (records || []).filter(function (r) { return !r.isDeleted && monthKey(r.date) === month })
}
function monthExpenseCents(records, month) {
  return monthRecordsV3(records, month).reduce(function (s, r) { return s + r.amountInCents }, 0)
}

/** 支出环比：上月为 0 时 percent = null */
function compareMonth(records, month, todayISO) {
  var previousMonth = shiftMonth(month, -1)
  var currentExpenseInCents = monthExpenseCents(records, month)
  var previousExpenseInCents = monthExpenseCents(records, previousMonth)
  var deltaInCents = currentExpenseInCents - previousExpenseInCents
  return {
    month: month,
    previousMonth: previousMonth,
    currentExpenseInCents: currentExpenseInCents,
    previousExpenseInCents: previousExpenseInCents,
    deltaInCents: deltaInCents,
    percent: previousExpenseInCents > 0 ? deltaInCents / previousExpenseInCents : null
  }
}

/** 日均支出：当月按已过天数、历史月按整月、未来月 0 */
function dailyAverageExpense(records, month, todayISO) {
  var today = todayISO || todayDate()
  var todayMonth = today.slice(0, 7)
  var divisor = 0
  if (month === todayMonth) divisor = Number(today.slice(8, 10))
  else if (month < todayMonth) divisor = daysInMonth(Number(month.slice(0, 4)), Number(month.slice(5, 7)))
  var total = monthExpenseCents(records, month)
  if (divisor <= 0 || total <= 0) return 0
  return Math.round(total / divisor)
}

/** 当月每日收支汇总 */
function monthDailyTotals(records, month) {
  var y = Number(month.slice(0, 4)), m = Number(month.slice(5, 7))
  var totalDays = daysInMonth(y, m)
  var totals = []
  for (var day = 1; day <= totalDays; day++) {
    var date = month + '-' + String(day).padStart(2, '0')
    totals.push({ date: date, day: day, expenseInCents: 0, incomeInCents: 0, count: 0 })
  }
  var index = new Map(totals.map(function (t) { return [t.date, t] }))
  monthRecordsV3(records, month).forEach(function (r) {
    var bucket = index.get(r.date)
    if (!bucket) return
    bucket.count += 1
    if (r.type === 'expense') bucket.expenseInCents += r.amountInCents
    else bucket.incomeInCents += r.amountInCents
  })
  return totals
}

/** 日历单元格：周一为首列，按当月最大支出分 0–4 级，空白补齐到 7 列 */
function buildCalendarCells(month, totals) {
  var y = Number(month.slice(0, 4)), m = Number(month.slice(5, 7))
  var totalDays = daysInMonth(y, m)
  var firstWeekday = new Date(y, m - 1, 1).getDay()
  var offset = (firstWeekday + 6) % 7
  var totalMap = new Map(totals.map(function (t) { return [t.date, t] }))
  var maxExpense = totals.reduce(function (max, t) { return Math.max(max, t.expenseInCents) }, 0)
  var cells = []
  var i
  for (i = 0; i < offset; i++) cells.push({ date: '', day: 0, expenseInCents: 0, level: 0 })
  for (var day = 1; day <= totalDays; day++) {
    var date = month + '-' + String(day).padStart(2, '0')
    var amount = totalMap.get(date) ? totalMap.get(date).expenseInCents : 0
    var level = 0
    if (amount > 0 && maxExpense > 0) level = Math.min(4, Math.max(1, Math.ceil(amount / maxExpense * 4)))
    cells.push({ date: date, day: day, expenseInCents: amount, level: level })
  }
  while (cells.length % 7 !== 0) cells.push({ date: '', day: 0, expenseInCents: 0, level: 0 })
  return cells
}

// ---------- 预算助手：沿用上月预算（budget.service.ts 同口径） ----------

/**
 * 从上月预算复制到目标月：跳过本月已有的分类与失效（删除/非支出根分类）分类。
 * 返回 { copied: [{month, accountId, amountInCents}], skipped }。
 */
function copyBudgetsFromPreviousMonth(prevBudgets, targetBudgets, accounts, targetMonth) {
  var activeAccountIds = new Set(
    (accounts || []).filter(function (a) { return a.type === 'expense' && !a.parentId && !a.isDeleted }).map(function (a) { return a._id })
  )
  var occupied = new Set()
  ;(targetBudgets || []).forEach(function (b) {
    if (b.month === targetMonth && !b.isDeleted) occupied.add(b.accountId || '__total__')
  })
  var copied = []
  var skipped = 0
  ;(prevBudgets || []).forEach(function (b) {
    if (b.month !== shiftMonth(targetMonth, -1)) return
    var key = b.accountId || '__total__'
    var accountOk = b.accountId === null || b.accountId === '' || activeAccountIds.has(b.accountId)
    if (b.isDeleted || !accountOk || occupied.has(key)) { skipped += 1; return }
    copied.push({ month: targetMonth, accountId: b.accountId || null, amountInCents: safeInt(b.amountInCents) })
    occupied.add(key)
  })
  return { copied: copied, skipped: skipped }
}

/** 周期记录确定性 id：rec-rc-<ruleId>-<YYYY-MM> */
function recurringRecordId(ruleId, month) { return 'rec-rc-' + ruleId + '-' + month }

/** 周期规则校验（recurring.service.ts 同口径）：返回 { valid, errors } */
function validateRecurringRule(rule) {
  var p = rule || {}
  var errors = []
  if (p.type !== 'income' && p.type !== 'expense') errors.push('类型非法')
  if (!Number.isSafeInteger(p.amountInCents) || p.amountInCents < 0) errors.push('金额必须为非负整数分')
  if (!Number.isInteger(p.dayOfMonth) || p.dayOfMonth < 1 || p.dayOfMonth > 31) errors.push('记账日必须为 1–31')
  if (!isMonthKey(p.startMonth)) errors.push('开始月非法')
  if (p.endMonth && (!isMonthKey(p.endMonth) || p.endMonth < p.startMonth)) errors.push('结束月不能早于开始月')
  return { valid: errors.length === 0, errors: errors }
}

/** 复制一笔为新记录的预填数据（不带原 id，保存时由前端生成新 _id） */
function copyRecordBase(record) {
  var r = record || {}
  return {
    type: r.type === 'income' ? 'income' : 'expense',
    amountInCents: safeInt(r.amountInCents),
    accountId: r.accountId || '',
    note: r.note || '',
    date: r.date || '',
    tags: normalizeTags(r.tags)
  }
}

/** 年度报表：收支、结余、储蓄率、月度序列、分类排行、活跃月数/天数、月均、单日最高、大额 TOP5 */
function annualReport(records, year, todayISO) {
  var list = (records || []).filter(function (r) { return !r.isDeleted && String(r.date || '').slice(0, 4) === String(year) })
  var expenseList = list.filter(function (r) { return r.type === 'expense' })
  var incomeList = list.filter(function (r) { return r.type === 'income' })
  var expense = expenseList.reduce(function (s, r) { return s + r.amountInCents }, 0)
  var income = incomeList.reduce(function (s, r) { return s + r.amountInCents }, 0)

  var months = []
  for (var m = 1; m <= 12; m++) {
    var key = year + '-' + String(m).padStart(2, '0')
    var inM = list.filter(function (r) { return r.date.slice(0, 7) === key })
    var exp = inM.filter(function (r) { return r.type === 'expense' }).reduce(function (s, r) { return s + r.amountInCents }, 0)
    var inc = inM.filter(function (r) { return r.type === 'income' }).reduce(function (s, r) { return s + r.amountInCents }, 0)
    months.push({ month: key, expense: exp, income: inc, expenseInCents: exp, incomeInCents: inc })
  }
  var activeMonths = months.filter(function (mo) { return mo.expenseInCents > 0 || mo.incomeInCents > 0 }).length
  var activeDays = new Set(list.map(function (r) { return r.date })).size

  var today = todayISO || todayDate()
  var todayYear = Number(today.slice(0, 4))
  var todayMonth = todayISO ? Number(today.slice(5, 7)) : 12
  var divisor = todayYear === Number(year) && todayMonth > 0 ? todayMonth : 12
  var monthlyAverageExpenseInCents = activeMonths > 0 && divisor > 0 ? Math.round(expense / divisor) : 0

  var dayMap = new Map()
  expenseList.forEach(function (r) {
    var item = dayMap.get(r.date) || { date: r.date, expenseInCents: 0, count: 0 }
    item.expenseInCents += r.amountInCents
    item.count += 1
    dayMap.set(r.date, item)
  })
  var dayArr = Array.from(dayMap.values()).sort(function (a, b) {
    return b.expenseInCents - a.expenseInCents || (a.date < b.date ? -1 : 1)
  })
  var maxExpenseDay = dayArr.length ? dayArr[0] : null

  var byCat = {}
  var catCount = {}
  expenseList.forEach(function (r) {
    byCat[r.accountId] = (byCat[r.accountId] || 0) + r.amountInCents
    catCount[r.accountId] = (catCount[r.accountId] || 0) + 1
  })
  var topCats = Object.keys(byCat).map(function (id) { return { accountId: id, amountInCents: byCat[id] } })
    .sort(function (a, b) { return b.amountInCents - a.amountInCents })
  var topCategories = topCats.map(function (c) {
    return {
      accountId: c.accountId,
      amountInCents: c.amountInCents,
      ratio: expense > 0 ? Math.round(c.amountInCents / expense * 10000) / 10000 : 0,
      count: catCount[c.accountId] || 0
    }
  })
  var topRecords = expenseList.slice().sort(function (a, b) {
    return b.amountInCents - a.amountInCents || (a.date > b.date ? -1 : 1)
  }).slice(0, 5).map(function (r) {
    return { _id: r._id, accountId: r.accountId, amountInCents: r.amountInCents, date: r.date, note: r.note || '' }
  })

  var savingsRate = income > 0 ? Math.round((income - expense) / income * 100) : 0
  return {
    year: String(year),
    recordCount: list.length,
    income: income, expense: expense, balance: income - expense, savingsRate: savingsRate,
    activeMonths: activeMonths, activeDays: activeDays,
    monthlyAverageExpenseInCents: monthlyAverageExpenseInCents,
    maxExpenseDay: maxExpenseDay,
    months: months, topCats: topCats, topCategories: topCategories, topRecords: topRecords
  }
}

const CORE_API = {
  toCents, toYuan, sumYuan, fmt,
  monthKey, yearKey, inRange,
  filterRecords, summarize, trendSeries, heatmap,
  csvCell, toCSV, makeBackup,
  // v3
  V3_SCHEMA_VERSION,
  normalizeTags, collectHistoryTags,
  daysInMonth, shiftMonth, materializeDueRecurring, annualReport,
  compareMonth, dailyAverageExpense, monthDailyTotals, buildCalendarCells,
  copyBudgetsFromPreviousMonth, recurringRecordId, validateRecurringRule, copyRecordBase,
  normalizeAccount, normalizeRecord, normalizeBudget, normalizeRecurringRule,
  validateBackupV3, buildBackupV3, parseBackup,
  legacyRecordToV3, rustRecordToV3, legacyCategoryToV3
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = CORE_API
}
if (typeof window !== 'undefined') {
  window.Core = CORE_API
}
