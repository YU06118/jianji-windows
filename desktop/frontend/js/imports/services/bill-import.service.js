import { ErrorCode, FAILURE_COPY } from './wechat-import.service.js';
import { buildFlexibleWechatPreviewFromRows, buildPreview, buildWechatPreviewFromRows, buildWechatPreviewFromTable, } from './wechat-import.service.js';
import { buildAlipayPreview, buildAlipayPreviewFromRows } from './alipay-import.service.js';
import { parseWechatPdf } from './pdf-import.service.js';
import { parseXls } from './xls-parser.js';
import { parseXlsxSheets } from './xlsx-parser.js';
const MAX_RECORDS_BYTES = 10 * 1024 * 1024;
import { decodeGbkBytes } from '../utils/gbk.js';
import { decodeUtf8, utf8ByteLength } from '../utils/utf8.js';
export const MAX_BILL_FILE_BYTES = 8 * 1024 * 1024;
export const MAX_STORAGE_BYTES = MAX_RECORDS_BYTES;
export function getBillFileExtension(fileName) {
    const parts = fileName.toLowerCase().split('.');
    return parts.length > 1 ? (parts[parts.length - 1] ?? '') : '';
}
export function classifyBillExtension(fileName) {
    const ext = getBillFileExtension(fileName);
    if (ext === 'csv' || ext === 'xlsx' || ext === 'xls' || ext === 'pdf')
        return null;
    if (ext === 'zip')
        return ErrorCode.UNSUPPORTED_ZIP;
    return ErrorCode.UNSUPPORTED_FILE_TYPE;
}
export function isBillFileTooLarge(size) {
    return size > MAX_BILL_FILE_BYTES;
}
export function wouldExceedStorage(records) {
    return utf8ByteLength(JSON.stringify(records)) >= MAX_STORAGE_BYTES;
}
export function decodeGbk(bytes) {
    if (typeof globalThis !== 'undefined') {
        const globalScope = globalThis;
        const Decoder = globalScope.TextDecoder;
        if (Decoder) {
            for (const label of ['gbk', 'gb18030']) {
                try {
                    const text = new Decoder(label).decode(bytes);
                    if (text && !text.includes('\uFFFD'))
                        return text;
                }
                catch {
                    continue;
                }
            }
        }
    }
    return decodeGbkBytes(bytes);
}
export function decodeCsvBytes(bytes) {
    const offset = bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf ? 3 : 0;
    const body = bytes.subarray(offset);
    const utf8 = decodeUtf8(body);
    if (!utf8.includes('\uFFFD'))
        return utf8;
    const gbk = decodeGbk(body);
    if (gbk !== null)
        return gbk;
    throw new Error(FAILURE_COPY[ErrorCode.ENCODING_UNSUPPORTED]);
}
export function resolveEmptyPreviewMessage(preview) {
    if (preview.skippedByTxnId + preview.skippedByCount > 0) {
        return FAILURE_COPY[ErrorCode.NO_IMPORTABLE_ROW];
    }
    if (preview.errorRows > 0)
        return FAILURE_COPY[ErrorCode.NO_VALID_ROW];
    return FAILURE_COPY[ErrorCode.NO_ACCOUNTABLE_ROW];
}
function fail(code, sourceLabel) {
    return { ok: false, code, sourceLabel };
}
export function previewCsvText(text, ctx, fromPaste) {
    const input = {
        text,
        existingTxnIds: ctx.existingTxnIds,
        existingBuckets: ctx.existingBuckets,
        fromPaste,
    };
    const wechat = buildPreview(input);
    if (wechat.ok) {
        return { ok: true, preview: wechat, sourceLabel: fromPaste ? '粘贴文本' : '微信账单' };
    }
    if (wechat.code !== ErrorCode.HEADER_UNRECOGNIZED) {
        return fail(wechat.code ?? ErrorCode.PARSE_ABORTED, fromPaste ? '粘贴文本' : '账单');
    }
    const alipay = buildAlipayPreview(input);
    if (alipay.ok) {
        return { ok: true, preview: alipay, sourceLabel: fromPaste ? '粘贴文本' : '支付宝账单' };
    }
    return fail(alipay.code ?? ErrorCode.HEADER_UNRECOGNIZED, fromPaste ? '粘贴文本' : '账单');
}
function previewSpreadsheetRows(rawRows, ctx, extension) {
    const rows = rawRows.map((fields, index) => ({ fields, index }));
    const input = {
        text: '',
        existingTxnIds: ctx.existingTxnIds,
        existingBuckets: ctx.existingBuckets,
    };
    const source = extension === 'xls' ? 'xls' : 'xlsx';
    const wechat = buildWechatPreviewFromRows(rows, input, source);
    if (wechat.ok)
        return { ok: true, preview: wechat, sourceLabel: '微信账单' };
    if (wechat.code !== ErrorCode.HEADER_UNRECOGNIZED) {
        return fail(wechat.code ?? ErrorCode.PARSE_ABORTED, '账单');
    }
    const flexible = buildFlexibleWechatPreviewFromRows(rows, input, source);
    if (flexible.ok)
        return { ok: true, preview: flexible, sourceLabel: '微信账单' };
    if (flexible.code !== ErrorCode.HEADER_UNRECOGNIZED) {
        return fail(flexible.code ?? ErrorCode.PARSE_ABORTED, '账单');
    }
    const alipay = buildAlipayPreviewFromRows(rows, input);
    if (alipay.ok)
        return { ok: true, preview: alipay, sourceLabel: '支付宝账单' };
    return fail(alipay.code ?? ErrorCode.HEADER_UNRECOGNIZED, '账单');
}
function previewSpreadsheetWorkbooks(workbooks, ctx, extension) {
    let firstFail = null;
    let firstEmpty = null;
    for (const workbook of workbooks) {
        const outcome = previewSpreadsheetRows(workbook.rows, ctx, extension);
        if (outcome.ok) {
            if ((outcome.preview?.added ?? 0) > 0 || workbooks.length === 1)
                return outcome;
            if (!firstEmpty)
                firstEmpty = outcome;
            continue;
        }
        if (!firstFail)
            firstFail = outcome;
    }
    return firstEmpty ?? firstFail ?? fail(ErrorCode.HEADER_UNRECOGNIZED, '账单');
}
export function previewBillBytes(fileName, bytes, ctx) {
    const ext = getBillFileExtension(fileName);
    if (bytes.length === 0)
        return fail(ErrorCode.NO_FILE, '账单');
    if (bytes.length > MAX_BILL_FILE_BYTES)
        return fail(ErrorCode.FILE_TOO_LARGE, '账单');
    if (ext === 'xlsx' || ext === 'xls') {
        let workbooks;
        try {
            workbooks = ext === 'xlsx' ? parseXlsxSheets(bytes) : [parseXls(bytes)];
        }
        catch {
            return fail(ErrorCode.EXCEL_PARSE_FAILED, '账单');
        }
        if (workbooks.length === 0)
            return fail(ErrorCode.EXCEL_PARSE_FAILED, '账单');
        return previewSpreadsheetWorkbooks(workbooks, ctx, ext);
    }
    if (ext === 'pdf') {
        try {
            const parsed = parseWechatPdf(bytes);
            if (!parsed.ok)
                return fail(parsed.code, '微信交易明细证明');
            const preview = buildWechatPreviewFromTable(parsed.table, {
                text: '',
                existingTxnIds: ctx.existingTxnIds,
                existingBuckets: ctx.existingBuckets,
            });
            if (!preview.ok) {
                return fail(preview.code ?? ErrorCode.PDF_HEADER_UNRECOGNIZED, '微信交易明细证明');
            }
            return { ok: true, preview, sourceLabel: '微信交易明细证明' };
        }
        catch {
            return fail(ErrorCode.PDF_PARSE_FAILED, '微信交易明细证明');
        }
    }
    if (ext === 'zip')
        return fail(ErrorCode.UNSUPPORTED_ZIP, '账单');
    return fail(ErrorCode.UNSUPPORTED_FILE_TYPE, '账单');
}
