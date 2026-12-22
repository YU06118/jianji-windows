// 自动生成，请勿手改。由 scripts/build-imports.mjs 从小程序 1.4.0 转译。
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
