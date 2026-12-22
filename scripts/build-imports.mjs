// 把小程序 1.4.0 的账单解析器转译到桌面端 js/imports/，零运行时第三方依赖。
// 用法：node scripts/build-imports.mjs
// 输入：小程序源码目录（默认 D:\文档\小程序文件\miniprogram，可用 MP_ROOT 覆盖）
// 输出：desktop/frontend/js/imports/（services/、utils/ 布局 + entry.js）
import { mkdirSync, readFileSync, writeFileSync, rmSync, existsSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const repoRoot = path.resolve(__dirname, '..')
const mpRoot = process.env.MP_ROOT || 'D:\\文档\\小程序文件\\miniprogram'
const outDir = path.join(repoRoot, 'desktop', 'frontend', 'js', 'imports')

const FILES = [
  'services/wechat-import.service.ts',
  'services/alipay-import.service.ts',
  'services/bill-import.service.ts',
  'services/pdf-import.service.ts',
  'services/xlsx-parser.ts',
  'services/xls-parser.ts',
  'services/bill-table.types.ts',
  'services/spreadsheet.types.ts',
  'utils/utf8.ts',
  'utils/xml-lite.ts',
  'utils/zip-reader.ts',
  'utils/inflate.ts',
  'utils/gbk.ts',
  'utils/gbk-table.ts',
  'utils/pdf-text.ts',
  'utils/excel-format.ts'
]

const tsPath = path.join(mpRoot, '..', 'node_modules', 'typescript', 'lib', 'typescript.js')
if (!existsSync(tsPath)) {
  console.error('找不到 typescript：' + tsPath)
  process.exit(1)
}
const ts = await import(pathToFileURL(tsPath).href)

function patchImports(code) {
  // 相对 import 补 .js 后缀（WebView ESM 需要显式后缀）
  code = code.replace(/from\s+['"](\.[^'"]+)['"]/g, (m, spec) => {
    const fixed = spec.endsWith('.js') ? spec : spec + '.js'
    return "from '" + fixed + "'"
  })
  // storage.ts 依赖 wx 环境，只取其常量，内联本地值
  code = code.replace(/import\s*\{\s*MAX_RECORDS_BYTES\s*\}\s*from\s*['"][^'"]+storage(?:\.js)?['"];?/g,
    'const MAX_RECORDS_BYTES = 10 * 1024 * 1024;')
  return code
}

rmSync(outDir, { recursive: true, force: true })
mkdirSync(outDir, { recursive: true })

const compilerOptions = {
  target: ts.ScriptTarget.ES2020,
  module: ts.ModuleKind.ES2020,
  moduleResolution: ts.ModuleResolutionKind.Bundler,
  skipLibCheck: true,
  strict: false,
  isolatedModules: true,
  declaration: false,
  sourceMap: false
}

FILES.forEach(function (relTs) {
  const sourcePath = path.join(mpRoot, relTs)
  const source = readFileSync(sourcePath, 'utf8')
  const out = ts.transpileModule(source, { compilerOptions: compilerOptions, fileName: relTs })
  const relJs = relTs.replace(/\.ts$/, '.js')
  const target = path.join(outDir, relJs)
  mkdirSync(path.dirname(target), { recursive: true })
  writeFileSync(target, patchImports(out.outputText), 'utf8')
})

// 统一入口：挂到 window.JJImport 供前端调用
const entry = `// 自动生成，请勿手改。由 scripts/build-imports.mjs 从小程序 1.4.0 转译。
import {
  previewBillBytes,
  previewCsvText,
  decodeCsvBytes,
  classifyBillExtension,
  getBillFileExtension
} from './services/bill-import.service.js'
import {
  applyWechatImport,
  bucketKey,
  classify,
  dedupe,
  normalizeHeader,
  normalizeMerchant,
  parseAmountToCents,
  splitCsvLine
} from './services/wechat-import.service.js'

const __w = (typeof window !== 'undefined' ? window : globalThis)
__w.JJImport = {
  previewBillBytes,
  previewCsvText,
  decodeCsvBytes,
  applyWechatImport,
  bucketKey,
  classifyBillExtension,
  getBillFileExtension,
  classify,
  dedupe,
  normalizeHeader,
  normalizeMerchant,
  parseAmountToCents,
  splitCsvLine
}
`
writeFileSync(path.join(outDir, 'entry.js'), entry, 'utf8')
console.log('已生成解析器到 ' + path.relative(repoRoot, outDir))
