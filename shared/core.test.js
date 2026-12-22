/** shared/core.test.js —— 核心逻辑确定性单测（Node 直接跑，无依赖） */
const assert = require('assert')
const core = require('./core.js')

let pass = 0, fail = 0
function t(name, fn) {
  try { fn(); pass++; console.log('  ✓ ' + name) }
  catch (e) { fail++; console.log('  ✗ ' + name + ' → ' + e.message) }
}

console.log('=== 金额精度 ===')
t('0.1+0.2 用分计算得 0.3', () => assert.strictEqual(core.sumYuan([0.1, 0.2]), 0.3))
t('大额求和无误', () => assert.strictEqual(core.sumYuan([12800, 35.5, 0.01]), 12835.51))
t('fmt 千分位+两位', () => assert.strictEqual(core.fmt(12800.5, 2), '12,800.50'))
t('fmt 整数不带小数', () => assert.strictEqual(core.fmt(12800), '12,800'))

console.log('=== 日期与周期 ===')
t('monthKey 截取', () => assert.strictEqual(core.monthKey('2026-11-17'), '2026-11'))
t('yearKey 截取', () => assert.strictEqual(core.yearKey('2026-11-17'), '2026'))
t('month 范围判定', () => assert.strictEqual(core.inRange('2026-11-17', 'month', '2026-11-01'), true))
t('跨月不在本月', () => assert.strictEqual(core.inRange('2026-10-17', 'month', '2026-11-01'), false))
t('近3年边界含当年', () => assert.strictEqual(core.inRange('2024-03-01', 'last3y', '2026-11-01'), true))
t('近3年排除更早', () => assert.strictEqual(core.inRange('2023-12-01', 'last3y', '2026-11-01'), false))

const recs = [
  { id: 'r1', type: 'income', amount: 12800, cat: 'salary', note: '工资', date: '2026-11-15', deleted: false },
  { id: 'r2', type: 'expense', amount: 38.5, cat: 'food', note: '午饭', date: '2026-11-17', deleted: false },
  { id: 'r3', type: 'expense', amount: 12, cat: 'transport', note: '地铁', date: '2026-11-17', deleted: false },
  { id: 'r4', type: 'expense', amount: 3200, cat: 'rent', note: '房租', date: '2026-11-05', deleted: true }
]

console.log('=== 检索（Q11）===')
t('默认排除软删除', () => assert.strictEqual(core.filterRecords(recs, {}).length, 3))
t('含删除可见', () => assert.strictEqual(core.filterRecords(recs, { includeDeleted: true }).length, 4))
t('关键词匹配备注', () => assert.strictEqual(core.filterRecords(recs, { keyword: '午饭' }).length, 1))
t('按类型筛选支出', () => assert.strictEqual(core.filterRecords(recs, { type: 'expense' }).length, 2))
t('金额区间筛选', () => assert.strictEqual(core.filterRecords(recs, { amountMin: 30, amountMax: 100 }).length, 1))

console.log('=== 汇总（Q9/Q10）===')
const s = core.summarize(recs)
t('收入汇总', () => assert.strictEqual(s.income, 12800))
t('支出排除软删除', () => assert.strictEqual(s.expense, 50.5))
t('结余', () => assert.strictEqual(s.balance, 12749.5))
t('储蓄率', () => assert.strictEqual(s.savingsRate, 100))
t('分类按金额降序', () => assert.strictEqual(s.byCat[0].cat, 'food'))

console.log('=== 趋势与热力（Q10）===')
const tr = core.trendSeries(recs, 'date')
t('按日趋势分桶（软删除不计入）', () => assert.strictEqual(tr.length, 2))
t('热力图当日支出', () => assert.strictEqual(core.heatmap(recs)['2026-11-17'], 50.5))

console.log('=== 导出（Q12）===')
t('CSV 公式注入加前缀', () => assert.strictEqual(core.csvCell('=SUM(A1)'), "'=SUM(A1)"))
t('CSV 逗号转义', () => assert.strictEqual(core.csvCell('a,b'), '"a,b"'))
const cats = [{ id: 'food', name: '餐饮' }, { id: 'salary', name: '工资' }]
t('CSV 分类名映射', () => assert.ok(core.toCSV(recs, cats).indexOf('餐饮') > 0))
t('备份结构完整', () => {
  const b = core.makeBackup(recs, cats, [], {})
  assert.strictEqual(b.app, '简记'); assert.strictEqual(b.version, 1); assert.strictEqual(b.records.length, 4)
})

console.log('=== v3 备份契约（附录 A 金样本）===')
const fs = require('fs')
const path = require('path')
const fixture = JSON.parse(fs.readFileSync(path.join(__dirname, 'fixtures', '简记-多端互通金样本-v3.json'), 'utf8'))

const parsed = core.parseBackup(JSON.stringify(fixture))
t('金样本解析成功', () => {
  assert.ok(parsed.ok, parsed.msg)
  assert.strictEqual(parsed.format, 'v3')
})

const visible = parsed.records.filter(r => !r.isDeleted)
t('可见记录 2 笔、含墓碑共 3 笔', () => {
  assert.strictEqual(visible.length, 2)
  assert.strictEqual(parsed.records.length, 3)
})

t('支出 28.00、收入 5000.00、结余 4972.00', () => {
  const exp = visible.filter(r => r.type === 'expense').reduce((s, r) => s + r.amountInCents, 0)
  const inc = visible.filter(r => r.type === 'income').reduce((s, r) => s + r.amountInCents, 0)
  assert.strictEqual(core.toYuan(exp), 28)
  assert.strictEqual(core.toYuan(inc), 5000)
  assert.strictEqual(core.toYuan(inc - exp), 4972)
})

t('记录标签与二级分类父子关系', () => {
  const coffee = parsed.records.find(r => r._id === 'rec-test-coffee-1')
  assert.deepStrictEqual(coffee.tags, ['咖啡', '工作日'])
  const coffeeCat = parsed.accounts.find(a => a._id === 'acc-test-coffee')
  assert.strictEqual(coffeeCat.parentId, 'preset-0')
})

t('预算 2 条、周期规则 1 条', () => {
  assert.strictEqual(parsed.budgets.length, 2)
  assert.strictEqual(parsed.recurring.length, 1)
  assert.strictEqual(parsed.recurring[0].startMonth, '2027-01')
})

t('周期规则开始月为未来，导入当天不触发记账', () => {
  const rule = parsed.recurring[0]
  assert.ok(rule.startMonth > core.monthKey(new Date().toISOString()))
})

t('导出 v3 再解析回读一致', () => {
  const backup = core.buildBackupV3(parsed)
  assert.strictEqual(backup.schemaVersion, 3)
  const back = core.parseBackup(JSON.stringify(backup))
  assert.ok(back.ok)
  assert.strictEqual(back.records.length, parsed.records.length)
  assert.strictEqual(back.accounts.length, parsed.accounts.length)
  assert.strictEqual(back.budgets.length, parsed.budgets.length)
  assert.strictEqual(back.recurring.length, parsed.recurring.length)
  const a = back.records.find(r => r._id === 'rec-test-coffee-1')
  assert.deepStrictEqual(a.tags, ['咖啡', '工作日'])
  assert.strictEqual(a.amountInCents, 2800)
})

t('旧 mama-ledger 备份仍可读入', () => {
  const legacy = {
    app: 'mama-ledger', version: 1,
    months: { '2026-11': [
      { id: 'r1', type: 'expense', amount: 12.5, cat: 'food', note: '午饭', date: '2026-11-17', ts: 1797580800000 },
      { id: 'r2', type: 'income', amount: 8000, cat: 'salary', note: '工资', date: '2026-11-15', ts: 1797321600000 }
    ]},
    goals: [], settings: {}
  }
  const r = core.parseBackup(JSON.stringify(legacy))
  assert.ok(r.ok, r.msg)
  assert.strictEqual(r.format, 'mama-ledger')
  assert.strictEqual(r.records.length, 2)
  const exp = r.records.filter(x => x.type === 'expense').reduce((s, x) => s + x.amountInCents, 0)
  assert.strictEqual(core.toYuan(exp), 12.5)
})

t('旧「简记」v1 备份（Rust 记录形态）仍可读入', () => {
  const old = {
    app: '简记', version: 1,
    records: [{ id: 'r1', kind: 'expense', amount: 3850, cat: 'food', note: '午餐', date: '2026-11-17', ts: 1797580800000, image: '', deleted: 0 }],
    categories: [{ id: 'food', name: '餐饮', kind: 'expense', icon: '🍜', color: '#E8836A', custom: 0 }],
    settings: {}
  }
  const r = core.parseBackup(JSON.stringify(old))
  assert.ok(r.ok, r.msg)
  assert.strictEqual(r.format, 'jianji-v1')
  assert.strictEqual(r.records[0].amountInCents, 3850)
  assert.strictEqual(r.accounts[0].builtIn, true)
})

t('非法格式被拒绝', () => {
  const r = core.parseBackup('{"foo":1}')
  assert.strictEqual(r.ok, false)
})

t('标签清洗：去空去重截断到 8 字、最多 5 个', () => {
  assert.deepStrictEqual(core.normalizeTags([' 咖啡 ', '咖啡', '工作日', '一二三四五六七八九十', 'a', 'b', 'c', 'd', 'e', 'f']),
    ['咖啡', '工作日', '一二三四五六七八', 'a', 'b'])
})

console.log('=== 周期记账物化与年度报表 ===')
const todayIso = new Date().toISOString().slice(0, 10)
const thisMonth = todayIso.slice(0, 7)
const rules = [{
  _id: 'rule-1', type: 'expense', accountId: 'food', amountInCents: 150000,
  note: '房租', dayOfMonth: 5, startMonth: thisMonth, endMonth: null,
  enabled: true, isDeleted: false
}]

t('本月开始的规则：今天已过记账日则物化一条', () => {
  const created = core.materializeDueRecurring(rules, [], todayIso)
  const day = Math.min(5, core.daysInMonth(Number(thisMonth.slice(0, 4)), Number(thisMonth.slice(5, 7))))
  const expectDate = thisMonth + '-' + String(day).padStart(2, '0')
  if (expectDate <= todayIso) {
    assert.strictEqual(created.length, 1)
    assert.strictEqual(created[0].date, expectDate)
    assert.strictEqual(created[0].amountInCents, 150000)
  } else {
    assert.strictEqual(created.length, 0)
  }
})

t('未来开始的规则不产生记录', () => {
  const future = [{ ...rules[0], startMonth: '2027-01' }]
  assert.strictEqual(core.materializeDueRecurring(future, [], todayIso).length, 0)
})

t('已有记录 id 被跳过，不重复物化', () => {
  const created = core.materializeDueRecurring(rules, ['rec-rc-rule-1-' + thisMonth], todayIso)
  assert.strictEqual(created.length, 0)
})

t('年度报表：收支、结余、储蓄率与分类排行', () => {
  const rep = core.annualReport(parsed.records, Number(thisMonth.slice(0, 4)))
  assert.strictEqual(rep.expense, 2800)
  assert.strictEqual(rep.income, 500000)
  assert.strictEqual(rep.balance, 497200)
  assert.strictEqual(rep.savingsRate, 99)
  assert.ok(rep.topCats.length >= 1)
  assert.strictEqual(rep.topCats[0].accountId, 'acc-test-coffee')
})

// ---------- 统计补全：环比 / 日均 / 日历 ----------

function v3(over) {
  return Object.assign({
    _id: 'x', accountId: 'food', type: 'expense', amountInCents: 1000,
    note: '', date: '2026-11-10', images: [], tags: [], isDeleted: false,
    createdAt: '', updatedAt: '', createdAtMs: 1, updatedAtMs: 1
  }, over)
}

const statsRecords = [
  v3({ _id: 'a', date: '2026-11-10', amountInCents: 3000 }),
  v3({ _id: 'b', date: '2026-11-15', amountInCents: 1000 }),
  v3({ _id: 'c', date: '2026-10-20', amountInCents: 2000 }),
  v3({ _id: 'd', date: '2026-10-22', amountInCents: 1000 }),
  v3({ _id: 'e', date: '2026-09-12', amountInCents: 5000, isDeleted: true })
]

t('环比：上月有支出时按比例计算', () => {
  const cmp = core.compareMonth(statsRecords, '2026-11', '2026-11-17')
  assert.strictEqual(cmp.currentExpenseInCents, 4000)
  assert.strictEqual(cmp.previousExpenseInCents, 3000)
  assert.strictEqual(cmp.deltaInCents, 1000)
  assert.strictEqual(cmp.percent, 1 / 3)
})

t('环比：上月为 0 时 percent 为 null', () => {
  const cmp = core.compareMonth([v3({ _id: 'z', date: '2026-11-05', amountInCents: 800 })], '2026-11', '2026-11-17')
  assert.strictEqual(cmp.previousExpenseInCents, 0)
  assert.strictEqual(cmp.percent, null)
})

t('日均：当月按已过天数、历史月按整月、未来月为 0', () => {
  assert.strictEqual(core.dailyAverageExpense(statsRecords, '2026-11', '2026-11-17'), Math.round(4000 / 17))
  assert.strictEqual(core.dailyAverageExpense(statsRecords, '2026-10', '2026-11-17'), Math.round(3000 / 31))
  assert.strictEqual(core.dailyAverageExpense(statsRecords, '2026-12', '2026-11-17'), 0)
})

t('日历：周一首列补齐 7 列，按最大支出分 0–4 级', () => {
  const totals = core.monthDailyTotals(statsRecords, '2026-11')
  const cells = core.buildCalendarCells('2026-11', totals)
  assert.strictEqual(cells.length % 7, 0)
  // 2026-11-01 为周日，首列（周一）前空 6 格
  assert.strictEqual(cells[0].date, '')
  assert.strictEqual(cells[6].day, 1)
  const top = cells.find(c => c.expenseInCents === 3000)
  const low = cells.find(c => c.expenseInCents === 1000)
  assert.strictEqual(top.level, 4)
  assert.strictEqual(low.level, 2)
  assert.ok(cells.every(c => c.level >= 0 && c.level <= 4))
})

// ---------- 预算助手：沿用上月 ----------

const budgetAccounts = [
  { _id: 'food', type: 'expense', parentId: null, isDeleted: false },
  { _id: 'dead', type: 'expense', parentId: null, isDeleted: true },
  { _id: 'salary', type: 'income', parentId: null, isDeleted: false }
]
const prevBudgets = [
  { month: '2026-10', accountId: null, amountInCents: 50000, isDeleted: false },
  { month: '2026-10', accountId: 'food', amountInCents: 20000, isDeleted: false },
  { month: '2026-10', accountId: 'dead', amountInCents: 10000, isDeleted: false },
  { month: '2026-10', accountId: 'salary', amountInCents: 10000, isDeleted: false },
  { month: '2026-10', accountId: 'gone', amountInCents: 5000, isDeleted: true }
]
const targetBudgets = [
  { month: '2026-11', accountId: 'food', amountInCents: 18000, isDeleted: false }
]

t('沿用上月：跳过本月已有、失效分类与删除预算', () => {
  const res = core.copyBudgetsFromPreviousMonth(prevBudgets, targetBudgets, budgetAccounts, '2026-11')
  assert.strictEqual(res.copied.length, 1)
  assert.strictEqual(res.copied[0].accountId, null)
  assert.strictEqual(res.copied[0].amountInCents, 50000)
  assert.strictEqual(res.skipped, 4)
})

// ---------- 周期记账：物化幂等 / 墓碑不复活 / 复制一笔 ----------

t('周期：墓碑记录 id 参与判重，不被复活', () => {
  const rule = [{ ...rules[0], startMonth: '2026-10' }]
  const tombstoneId = 'rec-rc-rule-1-2026-10'
  const created = core.materializeDueRecurring(rule, [tombstoneId], todayIso)
  assert.ok(created.every(r => r._id !== tombstoneId))
})

t('周期：规则校验拦截非法字段', () => {
  assert.strictEqual(core.validateRecurringRule({ type: 'expense', amountInCents: -1, dayOfMonth: 32, startMonth: 'bad', endMonth: '2026-01' }).valid, false)
  assert.strictEqual(core.validateRecurringRule({ type: 'income', amountInCents: 100, dayOfMonth: 15, startMonth: '2026-11', endMonth: null }).valid, true)
})

t('复制一笔：预填数据不带原 id，标签清洗后保留', () => {
  const base = core.copyRecordBase(v3({ _id: 'orig', accountId: 'food', amountInCents: 2800, note: '美式', date: '2026-12-20', tags: ['咖啡', ' 咖啡 ', '工作日'] }))
  assert.strictEqual(base._id, undefined)
  assert.deepStrictEqual(base.tags, ['咖啡', '工作日'])
  assert.strictEqual(base.amountInCents, 2800)
})

t('年报：活跃天数、单日最高与大额 TOP5 口径', () => {
  const rep = core.annualReport(parsed.records, 2026, '2026-12-22')
  assert.strictEqual(rep.activeDays, 2)
  assert.strictEqual(rep.maxExpenseDay.date, '2026-12-20')
  assert.strictEqual(rep.maxExpenseDay.expenseInCents, 2800)
  assert.ok(rep.topRecords.length <= 5)
  assert.strictEqual(rep.topRecords[0].amountInCents, 2800)
  assert.strictEqual(rep.monthlyAverageExpenseInCents, Math.round(2800 / 12))
})

console.log('\n==============================================')
console.log('通过 ' + pass + ' 项，失败 ' + fail + ' 项')
console.log('==============================================')
process.exit(fail > 0 ? 1 : 0)
