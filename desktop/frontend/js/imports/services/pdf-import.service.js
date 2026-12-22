import { extractPdfPages, normalizePdfText } from '../utils/pdf-text.js';
import { ErrorCode, normalizeHeader } from './wechat-import.service.js';
const KNOWN_HEADER_TOKENS = [
    '交易单号',
    '交易时间',
    '交易类型',
    '收/支',
    '交易方式',
    '金额(元)',
    '交易对方',
    '商户单号',
];
const REQUIRED_HEADER_TOKENS = [
    '交易单号',
    '交易时间',
    '交易类型',
    '收/支',
    '金额(元)',
    '交易对方',
];
const PDF_TITLE = '微信支付交易明细证明';
function groupLines(fragments) {
    const sorted = fragments
        .slice()
        .sort((a, b) => b.y - a.y || a.x - b.x || a.pageIndex - b.pageIndex);
    const lines = [];
    for (const fragment of sorted) {
        const last = lines[lines.length - 1];
        if (last && Math.abs(last.y - fragment.y) <= 3) {
            last.fragments.push(fragment);
        }
        else {
            lines.push({ y: fragment.y, fragments: [fragment] });
        }
    }
    for (const line of lines) {
        line.fragments.sort((a, b) => a.x - b.x);
    }
    return lines;
}
function normalizePdfHeaderToken(raw) {
    const normalized = normalizeHeader(normalizePdfText(raw)).replace(/[／]/g, '/');
    if (normalized === '收/支/其他' || normalized === '收/支/其它' || normalized === '收/支') {
        return '收/支';
    }
    return KNOWN_HEADER_TOKENS.includes(normalized) ? normalized : null;
}
function buildLayout(line) {
    const columns = [];
    for (const fragment of line.fragments) {
        const raw = normalizePdfText(fragment.text).trim();
        if (!raw)
            continue;
        const token = normalizePdfHeaderToken(fragment.text);
        if (!token)
            return null;
        if (!columns.some((column) => column.token === token)) {
            columns.push({ token, x: fragment.x });
        }
    }
    if (columns.length < REQUIRED_HEADER_TOKENS.length)
        return null;
    if (REQUIRED_HEADER_TOKENS.some((required) => !columns.some((c) => c.token === required))) {
        return null;
    }
    columns.sort((a, b) => a.x - b.x);
    const tokens = columns.map((column) => column.token);
    const boundaries = [];
    for (let i = 0; i + 1 < columns.length; i += 1) {
        const left = columns[i];
        const right = columns[i + 1];
        if (!left || !right)
            continue;
        boundaries.push((left.x + right.x) / 2);
    }
    return { tokens, boundaries };
}
function isHeaderLine(line) {
    return buildLayout(line) !== null;
}
function isMalformedHeaderLine(line) {
    let known = 0;
    let unknown = 0;
    for (const fragment of line.fragments) {
        const raw = normalizePdfText(fragment.text).trim();
        if (!raw)
            continue;
        if (normalizePdfHeaderToken(fragment.text))
            known += 1;
        else
            unknown += 1;
    }
    return known >= 2 && unknown > 0;
}
function columnForX(x, boundaries) {
    for (let i = 0; i < boundaries.length; i += 1) {
        const boundary = boundaries[i];
        if (boundary !== undefined && x < boundary)
            return i;
    }
    return boundaries.length;
}
function joinTimeParts(parts) {
    let output = '';
    for (const rawPart of parts) {
        const part = rawPart.trim();
        if (!part)
            continue;
        if (!output) {
            output = part;
        }
        else if (/^\d{4}-\d{2}-\d{2}$/.test(output) && /^\d{1,2}:/.test(part)) {
            output = `${output} ${part}`;
        }
        else {
            output += part;
        }
    }
    return output.trim();
}
function lineText(line) {
    return line.fragments.map((fragment) => fragment.text).join('');
}
function isTableEndLine(text) {
    const trimmed = text.replace(/\s+/g, ' ').trim();
    if (!trimmed)
        return false;
    if (/\d{4}-\d{2}-\d{2}/.test(trimmed))
        return false;
    if (/[¥￥]?\d[\d,]*\.\d{2}/.test(trimmed))
        return false;
    if (/^说明/.test(trimmed) || /^注[:：]/.test(trimmed))
        return true;
    if (/^财付通支付科技有限公司$/.test(trimmed) || /^盖章$/.test(trimmed))
        return true;
    if (/^第\s*\d+\s*页/.test(trimmed))
        return true;
    return false;
}
function isNoiseLine(text) {
    const trimmed = text.trim();
    if (!trimmed)
        return true;
    return (trimmed.includes(PDF_TITLE) ||
        trimmed === '具体交易明细' ||
        trimmed.includes('币种:') ||
        trimmed.includes('币种：') ||
        trimmed.includes('交易明细对应时间段') ||
        trimmed.startsWith('编号:') ||
        trimmed.startsWith('编号：') ||
        trimmed.startsWith('兹证明') ||
        /^第\s*\d+\s*页/.test(trimmed));
}
export function parseWechatPdf(bytes) {
    let pages;
    try {
        pages = extractPdfPages(bytes);
    }
    catch (error) {
        const code = error?.code;
        if (code === 'PDF_ENCRYPTED')
            return { ok: false, code: ErrorCode.PDF_ENCRYPTED };
        return { ok: false, code: ErrorCode.PDF_PARSE_FAILED };
    }
    const totalFragments = pages.reduce((sum, page) => sum + page.fragments.length, 0);
    if (totalFragments === 0)
        return { ok: false, code: ErrorCode.PDF_SCANNED };
    const fullText = pages
        .map((page) => page.fragments.map((fragment) => fragment.text).join(''))
        .join('');
    if (!fullText.includes(PDF_TITLE)) {
        return { ok: false, code: ErrorCode.PDF_HEADER_UNRECOGNIZED };
    }
    const prelude = [];
    let preludeRangeCaptured = false;
    const rows = [];
    let previousLayout = null;
    let active = null;
    const finalizeBlock = (block, layout) => {
        const timeIndex = layout.tokens.indexOf('交易时间');
        const values = block.columns.map((parts, index) => {
            if (index === timeIndex)
                return joinTimeParts(parts);
            return parts.join('').trim();
        });
        if (values.every((value) => value === ''))
            return;
        rows.push({ fields: values, index: rows.length });
    };
    for (const page of pages) {
        const lines = groupLines(page.fragments);
        let headerLineIndex = -1;
        let layout = null;
        for (let i = 0; i < lines.length; i += 1) {
            const line = lines[i];
            if (!line)
                continue;
            const candidate = buildLayout(line);
            if (candidate) {
                headerLineIndex = i;
                layout = candidate;
                break;
            }
            if (!previousLayout && isMalformedHeaderLine(line)) {
                return { ok: false, code: ErrorCode.PDF_HEADER_UNRECOGNIZED };
            }
        }
        if (!layout) {
            layout = previousLayout;
        }
        if (!layout)
            continue;
        previousLayout = layout;
        let ended = false;
        const startIndex = headerLineIndex >= 0 ? headerLineIndex + 1 : 0;
        if (page.pageIndex === 0 && !preludeRangeCaptured) {
            for (let i = 0; i < startIndex; i += 1) {
                const line = lines[i];
                if (!line)
                    continue;
                const matches = lineText(line).match(/\d{4}-\d{2}-\d{2}/g);
                if (matches && matches.length >= 2) {
                    prelude.push(`交易时间段：${matches[0]} 至 ${matches[1]}`);
                    preludeRangeCaptured = true;
                    break;
                }
            }
        }
        const timeIndex = layout.tokens.indexOf('交易时间');
        for (let i = startIndex; i < lines.length; i += 1) {
            const line = lines[i];
            if (!line)
                continue;
            const text = lineText(line);
            if (isHeaderLine(line))
                continue;
            if (isTableEndLine(text)) {
                ended = true;
                continue;
            }
            if (ended || isNoiseLine(text))
                continue;
            const cellParts = layout.tokens.map(() => []);
            for (const fragment of line.fragments) {
                const column = columnForX(fragment.x, layout.boundaries);
                const bucket = cellParts[column];
                if (bucket)
                    bucket.push(fragment.text);
            }
            const cells = cellParts.map((parts) => parts.join('').trim());
            const timeCell = cells[timeIndex] ?? '';
            if (/^\d{4}-\d{2}-\d{2}/.test(timeCell)) {
                if (active)
                    finalizeBlock(active, layout);
                active = { columns: layout.tokens.map(() => []) };
                for (let col = 0; col < cells.length; col += 1) {
                    const value = cells[col];
                    if (value)
                        active.columns[col]?.push(value);
                }
            }
            else if (active && cells.some((cell) => cell !== '')) {
                for (let col = 0; col < cells.length; col += 1) {
                    const value = cells[col];
                    if (value)
                        active.columns[col]?.push(value);
                }
            }
        }
    }
    if (active && previousLayout)
        finalizeBlock(active, previousLayout);
    if (rows.length === 0)
        return { ok: false, code: ErrorCode.PDF_NO_ROWS };
    const headers = previousLayout ? previousLayout.tokens.slice() : [];
    const table = {
        headers,
        rows,
        prelude,
        source: 'pdf',
    };
    return { ok: true, table };
}
