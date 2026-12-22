import { classify, dedupe, ErrorCode, normalizeHeader, normalizeMerchant, parseAmountToCents, isLossyNumericTxnId, splitCsvLine, } from './wechat-import.service.js';
export const ALIPAY_PROFILES = [
    {
        id: 'alipay-classic',
        label: '支付宝账单（标准版）',
        headerHints: ['交易号', '交易创建时间', '交易对方', '金额(元)', '收/支', '交易状态'],
        fields: {
            time: ['交易创建时间', '付款时间', '交易时间'],
            type: ['类型', '交易分类'],
            party: ['交易对方'],
            product: ['商品名称', '商品说明'],
            direction: ['收/支'],
            amount: ['金额(元)', '金额'],
            status: ['交易状态', '当前状态'],
            txnId: ['交易号', '交易订单号', '交易单号'],
            refund: ['成功退款(元)', '成功退款'],
        },
    },
    {
        id: 'alipay-compact',
        label: '支付宝账单（精简版）',
        headerHints: ['交易时间', '交易分类', '交易对方', '商品说明', '金额', '交易订单号'],
        fields: {
            time: ['交易时间', '交易创建时间'],
            type: ['交易分类', '类型'],
            party: ['交易对方'],
            product: ['商品说明', '商品名称'],
            direction: ['收/支'],
            amount: ['金额(元)', '金额'],
            status: ['交易状态', '当前状态'],
            txnId: ['交易订单号', '交易号', '交易单号'],
            refund: ['成功退款(元)', '成功退款'],
        },
    },
];
const HEADER_MATCH_MIN = 3;
function normalizeToken(raw) {
    return normalizeHeader(raw).replace(/[(（]元[)）]/g, '');
}
function indexOfAny(header, candidates) {
    const normalized = header.map(normalizeToken);
    for (const candidate of candidates) {
        const idx = normalized.indexOf(normalizeToken(candidate));
        if (idx >= 0)
            return idx;
    }
    return -1;
}
function matchProfile(header) {
    const tokens = new Set(header.map(normalizeToken));
    let best = null;
    for (const profile of ALIPAY_PROFILES) {
        const hits = profile.headerHints.filter((hint) => tokens.has(normalizeToken(hint))).length;
        if (hits >= HEADER_MATCH_MIN && (!best || hits > best.hits)) {
            best = { profile, hits };
        }
    }
    return best ? best.profile : null;
}
export function locateAlipayHeader(rows) {
    for (let i = 0; i < rows.length; i += 1) {
        const row = rows[i];
        if (row.error)
            continue;
        const line = row.fields.join(',');
        if (line.includes(':') || line.includes('：'))
            continue;
        const profile = matchProfile(row.fields);
        if (profile)
            return { index: i, profile };
    }
    return null;
}
export function normalizeAlipayDate(raw) {
    const text = raw.trim();
    const match = /^(\d{4})[-/年](\d{1,2})[-/月](\d{1,2})/.exec(text);
    if (!match)
        return null;
    const year = match[1];
    const month = match[2].padStart(2, '0');
    const day = match[3].padStart(2, '0');
    const dayNum = Number(day);
    const monthNum = Number(month);
    if (monthNum < 1 || monthNum > 12 || dayNum < 1 || dayNum > 31)
        return null;
    return `${year}-${month}-${day}`;
}
function emptyPreview(code, fromPaste) {
    return {
        ok: false,
        code,
        rows: [],
        added: 0,
        skippedByTxnId: 0,
        skippedByCount: 0,
        neutral: 0,
        refundFull: 0,
        errorRows: 0,
        declared: {},
        selfChecked: false,
        differences: [],
        fromPaste,
    };
}
function isClosedStatus(status) {
    return /关闭|取消|等待付款|未付款|失败/.test(status);
}
function isSuccessStatus(status) {
    return /成功|已收款|已到账|已完成|已存入/.test(status);
}
export function buildAlipayPreviewFromRows(rows, input) {
    const fromPaste = input.fromPaste === true;
    try {
        const located = locateAlipayHeader(rows);
        if (!located)
            return emptyPreview(ErrorCode.HEADER_UNRECOGNIZED, fromPaste);
        const header = rows[located.index].fields;
        const fields = located.profile.fields;
        const indexes = {
            time: indexOfAny(header, fields.time),
            type: indexOfAny(header, fields.type),
            party: indexOfAny(header, fields.party),
            product: indexOfAny(header, fields.product),
            direction: indexOfAny(header, fields.direction),
            amount: indexOfAny(header, fields.amount),
            status: indexOfAny(header, fields.status),
            txnId: indexOfAny(header, fields.txnId),
            refund: indexOfAny(header, fields.refund),
        };
        if (indexes.time < 0 || indexes.amount < 0 || indexes.status < 0) {
            return emptyPreview(ErrorCode.HEADER_UNRECOGNIZED, fromPaste);
        }
        const candidates = [];
        const dates = [];
        let neutral = 0;
        let refundFull = 0;
        let errorRows = 0;
        for (let i = located.index + 1; i < rows.length; i += 1) {
            const row = rows[i];
            if (row.error) {
                errorRows += 1;
                continue;
            }
            if (row.fields.every((field) => field.trim() === ''))
                continue;
            if (row.fields.length !== header.length) {
                errorRows += 1;
                continue;
            }
            const get = (index) => (index >= 0 ? (row.fields[index] ?? '').trim() : '');
            const date = normalizeAlipayDate(get(indexes.time));
            if (!date) {
                errorRows += 1;
                continue;
            }
            const original = parseAmountToCents(get(indexes.amount));
            if (original === null) {
                errorRows += 1;
                continue;
            }
            const directionRaw = get(indexes.direction);
            const direction = directionRaw === '收入' ? 'income' : directionRaw === '支出' ? 'expense' : 'neutral';
            const status = get(indexes.status);
            if (isClosedStatus(status)) {
                neutral += 1;
                continue;
            }
            if (status.includes('退款成功')) {
                refundFull += 1;
                continue;
            }
            if (direction === 'neutral') {
                neutral += 1;
                continue;
            }
            if (!isSuccessStatus(status)) {
                errorRows += 1;
                continue;
            }
            let writeAmount = original;
            const refundRaw = get(indexes.refund);
            if (refundRaw && refundRaw !== '0' && refundRaw !== '0.00') {
                const refundCents = parseAmountToCents(refundRaw);
                if (refundCents !== null && refundCents > 0) {
                    writeAmount = original - refundCents;
                    if (writeAmount <= 0) {
                        refundFull += 1;
                        continue;
                    }
                }
            }
            const rawTxnId = get(indexes.txnId);
            const txnId = rawTxnId && rawTxnId !== '/' && !isLossyNumericTxnId(rawTxnId) ? rawTxnId : undefined;
            const party = get(indexes.party);
            const product = get(indexes.product);
            const merchant = normalizeMerchant(party && party !== '/' ? party : product);
            dates.push(date);
            candidates.push({
                ...(txnId ? { txnId } : {}),
                date,
                amountCentsOriginal: original,
                amountInCents: writeAmount,
                merchant,
                categoryId: classify(get(indexes.type), product, merchant, direction),
                direction,
                rawIndex: row.index,
            });
        }
        const deduped = dedupe({
            candidates,
            existingTxnIds: input.existingTxnIds,
            existingBuckets: input.existingBuckets,
        });
        const range = dates.length > 0 ? `${dates[0]} → ${dates[dates.length - 1]}` : undefined;
        return {
            ok: true,
            rows: deduped.accepted,
            added: deduped.accepted.length,
            skippedByTxnId: deduped.skippedByTxnId,
            skippedByCount: deduped.skippedByCount,
            neutral,
            refundFull,
            errorRows,
            declared: {},
            ...(range ? { monthRange: range } : {}),
            selfChecked: true,
            differences: [],
            fromPaste,
        };
    }
    catch {
        return emptyPreview(ErrorCode.PARSE_ABORTED, fromPaste);
    }
}
export function buildAlipayPreview(input) {
    return buildAlipayPreviewFromRows(splitCsvLine(input.text), input);
}
