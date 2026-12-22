// mp-core.js 无头冒烟：假 window/invoke 加载 → 导入金样本 → 导出 v3 → 再解析回读一致。
// 运行：node shared/mp-core.smoke.test.js
const fs = require('fs')
const path = require('path')
const vm = require('vm')

const db = { records: [], accounts: [], budgets: [], recurring: [] }

async function fakeInvoke(cmd, payload) {
  payload = payload || {}
  switch (cmd) {
    case 'list_records':
      return db.records.slice()
    case 'list_accounts':
      return db.accounts.slice()
    case 'list_budgets':
      return db.budgets.slice()
    case 'list_recurring':
      return db.recurring.slice()
    case 'save_record':
      db.records = db.records.filter(function (r) { return r.id !== payload.record.id })
      db.records.push(payload.record)
      return null
    case 'save_account':
      db.accounts = db.accounts.filter(function (r) { return r.id !== payload.account.id })
      db.accounts.push(payload.account)
      return null
    case 'save_budget':
      db.budgets = db.budgets.filter(function (r) { return r.id !== payload.budget.id })
      db.budgets.push(payload.budget)
      return null
    case 'save_recurring':
      db.recurring = db.recurring.filter(function (r) { return r.id !== payload.rule.id })
      db.recurring.push(payload.rule)
      return null
    case 'trash_record': {
      const r = db.records.find(function (x) { return x.id === payload.id })
      if (r) r.deleted = payload.deleted
      return null
    }
    case 'purge_trash':
      db.records = db.records.filter(function (r) { return !r.deleted })
      return null
    case 'get_setting':
      return null
    case 'set_setting':
      return null
    default:
      throw new Error('未实现的 invoke 命令：' + cmd)
  }
}

const sandbox = {
  console: console,
  Date: Date,
  JSON: JSON,
  Math: Math,
  Number: Number,
  String: String,
  Array: Array,
  Object: Object,
  Promise: Promise,
  parseInt: parseInt,
  parseFloat: parseFloat,
  setTimeout: setTimeout,
  clearTimeout: clearTimeout,
  setInterval: setInterval,
  clearInterval: clearInterval,
  window: null
}
sandbox.window = { __TAURI_INTERNALS__: { invoke: fakeInvoke } }
sandbox.globalThis = sandbox
vm.createContext(sandbox)

const corePath = path.join(__dirname, '..', 'desktop', 'frontend', 'js', 'mp-core.js')
vm.runInContext(fs.readFileSync(corePath, 'utf8'), sandbox, { filename: 'mp-core.js' })

const JJ = sandbox.window.JJ
let pass = 0
let fail = 0
function t(name, fn) {
  try { fn(); pass++; console.log('  ✓ ' + name) }
  catch (e) { fail++; console.log('  ✗ ' + name + ' — ' + e.message) }
}

async function main() {
  await JJ.store.init()

  const fixture = JSON.parse(fs.readFileSync(
    path.join(__dirname, 'fixtures', '简记-多端互通金样本-v3.json'), 'utf8'))

  const imported = await JJ.store.importJSON(JSON.stringify(fixture))
  t('导入金样本成功', function () {
    if (!imported.ok) throw new Error(imported.msg)
  })

  const exported = JSON.parse(JJ.store.exportJSON())
  t('导出为 v3', function () {
    if (exported.schemaVersion !== 3) throw new Error('schemaVersion=' + exported.schemaVersion)
  })

  const visible = exported.records.filter(function (r) { return !r.isDeleted })
  t('可见记录 2 笔、含墓碑共 3 笔', function () {
    if (visible.length !== 2) throw new Error('可见 ' + visible.length)
    if (exported.records.length !== 3) throw new Error('总数 ' + exported.records.length)
  })

  t('支出 28.00、收入 5000.00、结余 4972.00', function () {
    const exp = visible.filter(function (r) { return r.type === 'expense' })
      .reduce(function (s, r) { return s + r.amountInCents }, 0)
    const inc = visible.filter(function (r) { return r.type === 'income' })
      .reduce(function (s, r) { return s + r.amountInCents }, 0)
    if (exp !== 2800) throw new Error('支出 ' + exp)
    if (inc !== 500000) throw new Error('收入 ' + inc)
    if (inc - exp !== 497200) throw new Error('结余 ' + (inc - exp))
  })

  t('标签与二级分类父子关系', function () {
    const coffee = exported.records.find(function (r) { return r._id === 'rec-test-coffee-1' })
    if (JSON.stringify(coffee.tags) !== JSON.stringify(['咖啡', '工作日'])) throw new Error('tags=' + JSON.stringify(coffee.tags))
    const coffeeCat = exported.accounts.find(function (a) { return a._id === 'acc-test-coffee' })
    if (coffeeCat.parentId !== 'preset-0') throw new Error('parentId=' + coffeeCat.parentId)
  })

  t('预算 2 条、周期规则 1 条', function () {
    if (exported.budgets.length !== 2) throw new Error('预算 ' + exported.budgets.length)
    if (exported.recurring.length !== 1) throw new Error('规则 ' + exported.recurring.length)
    if (exported.recurring[0].startMonth !== '2027-01') throw new Error('startMonth=' + exported.recurring[0].startMonth)
  })

  const back = JJ.parseBackupV3(JSON.stringify(exported))
  t('导出 v3 再解析回读一致', function () {
    if (!back.ok) throw new Error(back.msg)
    if (back.records.length !== exported.records.length) throw new Error('记录数不一致')
    if (back.accounts.length !== exported.accounts.length) throw new Error('分类数不一致')
    if (back.budgets.length !== exported.budgets.length) throw new Error('预算数不一致')
    if (back.recurring.length !== exported.recurring.length) throw new Error('规则数不一致')
  })

  console.log('\n==============================================')
  console.log('通过 ' + pass + ' 项，失败 ' + fail + ' 项')
  console.log('==============================================')
  process.exit(fail > 0 ? 1 : 0)
}

main().catch(function (e) {
  console.error(e)
  process.exit(1)
})
