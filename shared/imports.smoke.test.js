// 账单解析器无头冒烟：动态加载转译后的 ESM，跑微信标准 CSV 预览 / 去重 / 非法文本。
// 运行：node shared/imports.smoke.test.js
const path = require('path')
const { pathToFileURL } = require('url')

const entryPath = path.join(__dirname, '..', 'desktop', 'frontend', 'js', 'imports', 'entry.js')

let pass = 0
let fail = 0
function t(name, fn) {
  try { fn(); pass++; console.log('  ✓ ' + name) }
  catch (e) { fail++; console.log('  ✗ ' + name + ' — ' + e.message) }
}

async function main() {
await import(pathToFileURL(entryPath).href)
const JJImport = globalThis.JJImport

function makeCtx() {
  return { existingTxnIds: new Set(), existingBuckets: new Map() }
}

const WECHAT_CSV = [
  '交易时间,交易类型,交易对方,商品,收/支,金额(元),支付方式,当前状态,交易单号,商户单号,备注',
  '2026-12-20 12:00:00,扫码付款,星巴克,拿铁,支出,28.00,零钱,支付成功,wx-txn-001,mer-001,',
  '2026-12-21 08:30:00,商户消费,菜市场,青菜,支出,15.50,零钱,支付成功,wx-txn-002,mer-002,'
].join('\r\n')

if (!JJImport) {
  console.error('JJImport 未挂载')
  process.exit(1)
}

t('微信标准 CSV 预览识别 2 笔支出', () => {
  const out = JJImport.previewCsvText(WECHAT_CSV, makeCtx(), false)
  if (!out.ok) throw new Error(out.code || '预览未通过')
  if (out.preview.added !== 2) throw new Error('added=' + out.preview.added)
  const first = out.preview.rows[0]
  if (first.amountInCents !== 2800) throw new Error('金额=' + first.amountInCents)
  if (first.direction !== 'expense') throw new Error('方向=' + first.direction)
  if (first.merchant !== '星巴克') throw new Error('对方=' + first.merchant)
})

t('重复导入按交易单号 + 计数去重', () => {
  const ctx = makeCtx()
  const first = JJImport.previewCsvText(WECHAT_CSV, ctx, false)
  if (!first.ok) throw new Error('首次预览失败')
  first.preview.rows.forEach(function (c) {
    if (c.txnId) ctx.existingTxnIds.add(c.txnId)
    const key = JJImport.bucketKey ? JJImport.bucketKey(c) : [c.date, c.amountCentsOriginal, c.merchant, c.categoryId].join('|')
    ctx.existingBuckets.set(key, (ctx.existingBuckets.get(key) || 0) + 1)
  })
  const second = JJImport.previewCsvText(WECHAT_CSV, ctx, false)
  if (!second.ok) throw new Error('二次预览失败')
  if (second.preview.added !== 0) throw new Error('二次 added=' + second.preview.added)
  const skipped = second.preview.skippedByTxnId + second.preview.skippedByCount
  if (skipped < 2) throw new Error('跳过数=' + skipped)
})

t('非法文本不产出记录', () => {
  const out = JJImport.previewCsvText('这不是账单', makeCtx(), false)
  if (out.ok) throw new Error('非法文本竟通过')
})

t('文件扩展名识别：csv/xlsx/xls/pdf 合法，其余拒绝', () => {
  if (JJImport.classifyBillExtension('a.csv') !== null) throw new Error('csv 应合法')
  if (JJImport.classifyBillExtension('b.xlsx') !== null) throw new Error('xlsx 应合法')
  if (JJImport.classifyBillExtension('c.xls') !== null) throw new Error('xls 应合法')
  if (JJImport.classifyBillExtension('d.pdf') !== null) throw new Error('pdf 应合法')
  if (JJImport.classifyBillExtension('e.zip') === null) throw new Error('zip 应拒绝')
  if (JJImport.classifyBillExtension('e.exe') === null) throw new Error('exe 应拒绝')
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
