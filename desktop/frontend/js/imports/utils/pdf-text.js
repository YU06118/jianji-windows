import { inflateZlib } from './inflate.js';
class PdfError extends Error {
    constructor(code) {
        super(code);
        this.name = 'PdfError';
        this.code = code;
    }
}
function bytesToLatin1(bytes) {
    const chunks = [];
    const step = 0x8000;
    for (let i = 0; i < bytes.length; i += step) {
        const end = Math.min(bytes.length, i + step);
        let part = '';
        for (let j = i; j < end; j += 1)
            part += String.fromCharCode(bytes[j] ?? 0);
        chunks.push(part);
    }
    return chunks.join('');
}
function latin1ToBytes(text) {
    const out = new Uint8Array(text.length);
    for (let i = 0; i < text.length; i += 1)
        out[i] = text.charCodeAt(i) & 0xff;
    return out;
}
function hexToBytes(hex) {
    const clean = hex.replace(/[^0-9a-fA-F]/g, '');
    const padded = clean.length % 2 === 1 ? `${clean}0` : clean;
    const out = new Uint8Array(padded.length / 2);
    for (let i = 0; i < out.length; i += 1) {
        out[i] = Number.parseInt(padded.slice(i * 2, i * 2 + 2), 16);
    }
    return out;
}
function utf16beToString(bytes) {
    let text = '';
    for (let i = 0; i + 1 < bytes.length; i += 2) {
        text += String.fromCharCode(((bytes[i] ?? 0) << 8) | (bytes[i + 1] ?? 0));
    }
    return text;
}
function trimStreamEol(raw) {
    if (raw.endsWith('\r\n'))
        return raw.slice(0, -2);
    if (raw.endsWith('\n') || raw.endsWith('\r'))
        return raw.slice(0, -1);
    return raw;
}
function removeKeyPrefix(dict, key) {
    const re = new RegExp(`/${key}(?![A-Za-z0-9_])`, 'g');
    const match = re.exec(dict);
    return match ? match.index : -1;
}
function getRef(dict, key) {
    const pos = removeKeyPrefix(dict, key);
    if (pos < 0)
        return null;
    const tail = dict.slice(pos + key.length + 1);
    const match = /^\s+(\d+)\s+\d+\s+R\b/.exec(tail);
    return match ? Number(match[1]) : null;
}
function extractBalancedDict(text, start) {
    if (!text.startsWith('<<', start))
        return null;
    let depth = 0;
    let i = start;
    while (i < text.length - 1) {
        const ch = text[i];
        if (ch === '(') {
            i += 1;
            let parens = 1;
            while (i < text.length && parens > 0) {
                if (text[i] === '\\')
                    i += 2;
                else {
                    if (text[i] === '(')
                        parens += 1;
                    else if (text[i] === ')')
                        parens -= 1;
                    i += 1;
                }
            }
            continue;
        }
        if (ch === '<' && text[i + 1] === '<') {
            depth += 1;
            i += 2;
            continue;
        }
        if (ch === '>' && text[i + 1] === '>') {
            depth -= 1;
            if (depth === 0)
                return text.slice(start + 2, i);
            i += 2;
            continue;
        }
        i += 1;
    }
    return null;
}
function getInlineDict(dict, key) {
    const pos = removeKeyPrefix(dict, key);
    if (pos < 0)
        return null;
    let i = pos + key.length + 1;
    while (i < dict.length && /\s/.test(dict[i] ?? ''))
        i += 1;
    return extractBalancedDict(dict, i);
}
function getArrayContent(dict, key) {
    const pos = removeKeyPrefix(dict, key);
    if (pos < 0)
        return null;
    let i = pos + key.length + 1;
    while (i < dict.length && /\s/.test(dict[i] ?? ''))
        i += 1;
    if (dict[i] !== '[')
        return null;
    let depth = 1;
    i += 1;
    const start = i;
    while (i < dict.length && depth > 0) {
        const ch = dict[i];
        if (ch === '(') {
            i += 1;
            let parens = 1;
            while (i < dict.length && parens > 0) {
                if (dict[i] === '\\')
                    i += 2;
                else {
                    if (dict[i] === '(')
                        parens += 1;
                    else if (dict[i] === ')')
                        parens -= 1;
                    i += 1;
                }
            }
            continue;
        }
        if (ch === '[')
            depth += 1;
        else if (ch === ']') {
            depth -= 1;
            if (depth === 0)
                return dict.slice(start, i);
        }
        i += 1;
    }
    return null;
}
function getRefList(dict, key) {
    const pos = removeKeyPrefix(dict, key);
    if (pos < 0)
        return [];
    const arrayText = getArrayContent(dict, key);
    if (arrayText !== null) {
        const refs = [];
        const re = /(\d+)\s+\d+\s+R\b/g;
        let match;
        while ((match = re.exec(arrayText)) !== null)
            refs.push(Number(match[1]));
        return refs;
    }
    const single = getRef(dict, key);
    return single !== null ? [single] : [];
}
function parseToUnicode(cmapText) {
    const map = new Map();
    const bfcharRe = /beginbfchar([\s\S]*?)endbfchar/g;
    let block;
    while ((block = bfcharRe.exec(cmapText)) !== null) {
        const re = /<([0-9A-Fa-f]+)>\s*<([0-9A-Fa-f]+)>/g;
        let pair;
        while ((pair = re.exec(block[1] ?? '')) !== null) {
            map.set(Number.parseInt(pair[1] ?? '0', 16), utf16beToString(hexToBytes(pair[2] ?? '')));
        }
    }
    const bfrangeRe = /beginbfrange([\s\S]*?)endbfrange/g;
    while ((block = bfrangeRe.exec(cmapText)) !== null) {
        const re = /<([0-9A-Fa-f]+)>\s*<([0-9A-Fa-f]+)>\s*(?:\[([\s\S]*?)\]|<([0-9A-Fa-f]+)>)/g;
        let range;
        while ((range = re.exec(block[1] ?? '')) !== null) {
            const lo = Number.parseInt(range[1] ?? '0', 16);
            const hi = Number.parseInt(range[2] ?? '0', 16);
            if (hi < lo || hi - lo > 65536)
                continue;
            if (range[3] !== undefined) {
                const items = range[3].match(/<[0-9A-Fa-f]+>/g) ?? [];
                for (let i = 0; i < items.length && lo + i <= hi; i += 1) {
                    map.set(lo + i, utf16beToString(hexToBytes(items[i] ?? '')));
                }
            }
            else {
                const baseText = utf16beToString(hexToBytes(range[4] ?? ''));
                if (!baseText)
                    continue;
                const units = [];
                for (let i = 0; i < baseText.length; i += 1)
                    units.push(baseText.charCodeAt(i));
                for (let code = lo; code <= hi; code += 1) {
                    const offset = code - lo;
                    const copy = units.slice();
                    copy[copy.length - 1] = (copy[copy.length - 1] ?? 0) + offset;
                    map.set(code, String.fromCharCode(...copy));
                }
            }
        }
    }
    return map;
}
function parseTrueTypeCmap(data) {
    const result = new Map();
    if (data.length < 12)
        return result;
    const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
    const numTables = view.getUint16(4, false);
    let cmapOffset = -1;
    for (let i = 0; i < numTables; i += 1) {
        const record = 12 + i * 16;
        if (record + 16 > data.length)
            break;
        const tag = String.fromCharCode(data[record] ?? 0, data[record + 1] ?? 0, data[record + 2] ?? 0, data[record + 3] ?? 0);
        if (tag === 'cmap') {
            cmapOffset = view.getUint32(record + 8, false);
            break;
        }
    }
    if (cmapOffset < 0 || cmapOffset + 4 > data.length)
        return result;
    const count = view.getUint16(cmapOffset + 2, false);
    let bestScore = 0;
    let bestOffset = -1;
    let bestFormat = 0;
    for (let i = 0; i < count; i += 1) {
        const rec = cmapOffset + 4 + i * 8;
        if (rec + 8 > data.length)
            break;
        const platform = view.getUint16(rec, false);
        const encoding = view.getUint16(rec + 2, false);
        const sub = cmapOffset + view.getUint32(rec + 4, false);
        if (sub + 2 > data.length)
            continue;
        const format = view.getUint16(sub, false);
        let score = 0;
        if (format === 12 && ((platform === 3 && encoding === 10) || platform === 0))
            score = 5;
        else if (format === 4 && platform === 3 && encoding === 1)
            score = 4;
        else if (format === 4 && platform === 0)
            score = 3;
        else if (format === 12)
            score = 2;
        if (score > bestScore) {
            bestScore = score;
            bestOffset = sub;
            bestFormat = format;
        }
    }
    if (bestOffset < 0)
        return result;
    if (bestFormat === 4 && bestOffset + 14 <= data.length) {
        const segCount = view.getUint16(bestOffset + 6, false) / 2;
        const endOffset = bestOffset + 14;
        const startOffset = bestOffset + 16 + segCount * 2;
        const deltaOffset = bestOffset + 16 + segCount * 4;
        const rangeOffset = bestOffset + 16 + segCount * 6;
        if (rangeOffset + segCount * 2 > data.length)
            return result;
        for (let i = 0; i < segCount; i += 1) {
            const endCode = view.getUint16(endOffset + i * 2, false);
            const startCode = view.getUint16(startOffset + i * 2, false);
            if (startCode === 0xffff || startCode > endCode)
                continue;
            const delta = view.getInt16(deltaOffset + i * 2, false);
            const ro = view.getUint16(rangeOffset + i * 2, false);
            for (let cp = startCode; cp <= endCode; cp += 1) {
                let gid = 0;
                if (ro === 0) {
                    gid = (cp + delta) & 0xffff;
                }
                else {
                    const addr = rangeOffset + i * 2 + ro + (cp - startCode) * 2;
                    if (addr + 2 > data.length)
                        break;
                    gid = view.getUint16(addr, false);
                    if (gid !== 0)
                        gid = (gid + delta) & 0xffff;
                }
                if (gid !== 0 && !result.has(gid))
                    result.set(gid, String.fromCharCode(cp));
            }
        }
    }
    else if (bestFormat === 12 && bestOffset + 16 <= data.length) {
        const groups = view.getUint32(bestOffset + 12, false);
        if (groups > 100000)
            return result;
        for (let i = 0; i < groups; i += 1) {
            const rec = bestOffset + 16 + i * 12;
            if (rec + 12 > data.length)
                break;
            const start = view.getUint32(rec, false);
            const end = view.getUint32(rec + 4, false);
            const startGlyph = view.getUint32(rec + 8, false);
            if (end < start || end - start > 65536)
                continue;
            for (let cp = start; cp <= end; cp += 1) {
                const gid = startGlyph + (cp - start);
                if (gid !== 0 && !result.has(gid))
                    result.set(gid, String.fromCodePoint(cp));
            }
        }
    }
    return result;
}
const RADICAL_MAP = {
    '⺠': '民',
    戶: '户',
    '⻓': '长',
    '⻔': '门',
    '⻢': '马',
    '⻅': '见',
    '⻋': '车',
    '⻉': '贝',
    '⻚': '页',
    '⻛': '风',
    '⻜': '飞',
    '⻥': '鱼',
    '⻦': '鸟',
    '⻧': '卤',
    '⻨': '麦',
    '⻩': '黄',
    '⻬': '齐',
    '⻮': '齿',
    '⻰': '龙',
    '⻳': '龟',
    '⻤': '鬼',
    '⻣': '骨',
    '⻄': '西',
};
export function normalizePdfText(raw) {
    let text = raw;
    try {
        text = raw.normalize('NFKC');
    }
    catch {
        text = raw;
    }
    let out = '';
    for (let i = 0; i < text.length; i += 1) {
        const ch = text[i] ?? '';
        out += RADICAL_MAP[ch] ?? ch;
    }
    return out;
}
function decodeFontBytes(bytes, font) {
    if (!font)
        return bytesToLatin1(bytes);
    if (font.type0) {
        let text = '';
        for (let i = 0; i + 1 < bytes.length; i += 2) {
            const code = ((bytes[i] ?? 0) << 8) | (bytes[i + 1] ?? 0);
            let mapped = font.toUnicode.get(code);
            if (mapped === undefined) {
                const gid = font.cidToGid ? (font.cidToGid[code] ?? 0) : code;
                mapped = font.glyphMap.get(gid) ?? '';
            }
            text += mapped;
        }
        return text;
    }
    let text = '';
    for (let i = 0; i < bytes.length; i += 1) {
        const code = bytes[i] ?? 0;
        const mapped = font.toUnicode.get(code);
        if (mapped !== undefined) {
            text += mapped;
        }
        else if (code >= 0x20 && code <= 0x7e) {
            text += String.fromCharCode(code);
        }
        else if (code >= 0xa0) {
            text += String.fromCharCode(code);
        }
    }
    return text;
}
function decodePdfStream(obj, maxBytes = 24 * 1024 * 1024) {
    if (!obj)
        return new Uint8Array(0);
    if (obj.raw === null)
        return new Uint8Array(0);
    const rawBytes = latin1ToBytes(obj.raw);
    const dict = obj.dict;
    if (!/FlateDecode/.test(dict)) {
        if (/\/Filter\b/.test(dict))
            throw new PdfError('PDF_PARSE_FAILED');
        return rawBytes;
    }
    const attempts = [rawBytes];
    if (rawBytes.length > 0 &&
        (rawBytes[rawBytes.length - 1] === 0x0a || rawBytes[rawBytes.length - 1] === 0x0d)) {
        attempts.push(rawBytes.subarray(0, rawBytes.length - 1));
        if (rawBytes.length > 1)
            attempts.push(rawBytes.subarray(0, rawBytes.length - 2));
    }
    for (const attempt of attempts) {
        try {
            return inflateZlib(attempt, maxBytes);
        }
        catch {
            continue;
        }
    }
    throw new PdfError('PDF_PARSE_FAILED');
}
function isPageDict(dict) {
    return /\/Type\s*\/Page(?![A-Za-z])/.test(dict);
}
function parsePdfObjects(data) {
    const text = bytesToLatin1(data);
    if (!text.startsWith('%PDF-'))
        throw new PdfError('PDF_PARSE_FAILED');
    const objects = new Map();
    const re = /(\d+)\s+(\d+)\s+obj\b/g;
    let match;
    while ((match = re.exec(text)) !== null) {
        const num = Number(match[1]);
        const start = match.index + match[0].length;
        const endObj = text.indexOf('endobj', start);
        const streamPos = text.indexOf('stream', start);
        if (streamPos >= 0 && (endObj < 0 || streamPos < endObj)) {
            const after = text.slice(streamPos + 6, streamPos + 8);
            const isStream = after.startsWith('\r\n') ||
                after.startsWith('\n') ||
                after.startsWith('\r') ||
                after.startsWith(' \n') ||
                after.startsWith(' \r');
            if (isStream) {
                const dict = text.slice(start, streamPos);
                const eolLen = after.startsWith('\r\n') ? 2 : 1;
                const dataStart = streamPos + 6 + eolLen;
                const lengthMatch = /\/Length\s+(\d+)\b(?!\s+\d+\s+R)/.exec(dict);
                let raw = null;
                let nextPos = -1;
                if (lengthMatch) {
                    const length = Number(lengthMatch[1]);
                    if (length >= 0 && dataStart + length <= text.length) {
                        const afterStream = text.slice(dataStart + length, dataStart + length + 32);
                        if (/^\s*endstream/.test(afterStream)) {
                            raw = text.slice(dataStart, dataStart + length);
                            const endStreamPos = text.indexOf('endstream', dataStart + length);
                            nextPos = text.indexOf('endobj', endStreamPos);
                        }
                    }
                }
                if (raw === null) {
                    const endStreamPos = text.indexOf('endstream', dataStart);
                    if (endStreamPos < 0) {
                        nextPos = text.length;
                        raw = '';
                    }
                    else {
                        raw = trimStreamEol(text.slice(dataStart, endStreamPos));
                        nextPos = text.indexOf('endobj', endStreamPos);
                    }
                }
                objects.set(num, { dict, raw });
                re.lastIndex = nextPos >= 0 ? nextPos + 6 : text.length;
                continue;
            }
        }
        const dict = text.slice(start, endObj >= 0 ? endObj : Math.min(text.length, start + 4096));
        objects.set(num, { dict, raw: null });
        re.lastIndex = endObj >= 0 ? endObj + 6 : text.length;
    }
    const snapshot = Array.from(objects.entries());
    for (const [, obj] of snapshot) {
        if (!/\/ObjStm\b/.test(obj.dict))
            continue;
        let decoded = '';
        try {
            decoded = bytesToLatin1(decodePdfStream(obj));
        }
        catch {
            continue;
        }
        const firstMatch = /\/First\s+(\d+)/.exec(obj.dict);
        const countMatch = /\/N\s+(\d+)/.exec(obj.dict);
        if (!firstMatch || !countMatch)
            continue;
        const first = Number(firstMatch[1]);
        const count = Number(countMatch[1]);
        const headerNums = (decoded.slice(0, first).match(/\d+/g) ?? []).map(Number);
        const pairs = [];
        for (let i = 0; i + 1 < headerNums.length && pairs.length < count; i += 2) {
            pairs.push({ num: headerNums[i] ?? 0, offset: headerNums[i + 1] ?? 0 });
        }
        for (let i = 0; i < pairs.length; i += 1) {
            const pair = pairs[i];
            if (!pair)
                continue;
            const bodyStart = first + pair.offset;
            const bodyEnd = i + 1 < pairs.length ? first + (pairs[i + 1]?.offset ?? decoded.length) : decoded.length;
            if (!objects.has(pair.num)) {
                objects.set(pair.num, { dict: decoded.slice(bodyStart, bodyEnd).trim(), raw: null });
            }
        }
    }
    return objects;
}
function hasEncryption(objects) {
    for (const obj of objects.values()) {
        if (/\/Encrypt\s*(?:\d+\s+\d+\s+R|<<)/.test(obj.dict))
            return true;
        if (/\/Filter\s*\/Standard\b/.test(obj.dict) &&
            /\/O\s*(?:\(|<)/.test(obj.dict) &&
            /\/U\s*(?:\(|<)/.test(obj.dict)) {
            return true;
        }
    }
    return false;
}
function resolveDictValue(objects, dict, key) {
    const ref = getRef(dict, key);
    if (ref !== null)
        return objects.get(ref)?.dict ?? null;
    return getInlineDict(dict, key);
}
function collectPages(objects) {
    const pages = [];
    const visited = new Set();
    const traverse = (ref, inheritedResources, depth) => {
        if (visited.has(ref) || depth > 64)
            return;
        visited.add(ref);
        const obj = objects.get(ref);
        if (!obj)
            return;
        const dict = obj.dict;
        const ownResources = resolveDictValue(objects, dict, 'Resources');
        const resources = ownResources ?? inheritedResources;
        if (isPageDict(dict)) {
            const contentRefs = getRefList(dict, 'Contents');
            pages.push({ pageIndex: pages.length, resources, contentRefs });
            return;
        }
        if (/\/Type\s*\/Pages\b/.test(dict)) {
            const kids = getRefList(dict, 'Kids');
            for (const kid of kids)
                traverse(kid, resources, depth + 1);
        }
    };
    let catalog = null;
    for (const obj of objects.values()) {
        if (/\/Type\s*\/Catalog\b/.test(obj.dict)) {
            catalog = obj;
            break;
        }
    }
    if (catalog) {
        const pagesRef = getRef(catalog.dict, 'Pages');
        if (pagesRef !== null)
            traverse(pagesRef, '', 0);
    }
    if (pages.length === 0) {
        for (const [num, obj] of objects) {
            if (isPageDict(obj.dict)) {
                const ownResources = resolveDictValue(objects, obj.dict, 'Resources') ?? '';
                pages.push({
                    pageIndex: pages.length,
                    resources: ownResources,
                    contentRefs: getRefList(obj.dict, 'Contents'),
                });
            }
            else if (num < 0) {
                break;
            }
        }
    }
    return pages;
}
function loadFont(objects, fontNum, cache) {
    const cached = cache.get(fontNum);
    if (cached)
        return cached;
    const dict = objects.get(fontNum)?.dict ?? '';
    const type0 = /\/Subtype\s*\/Type0\b/.test(dict);
    let toUnicode = new Map();
    const toUnicodeRef = getRef(dict, 'ToUnicode');
    if (toUnicodeRef !== null) {
        const cmapObj = objects.get(toUnicodeRef);
        if (cmapObj) {
            try {
                const decoded = bytesToLatin1(decodePdfStream(cmapObj));
                toUnicode = parseToUnicode(decoded);
            }
            catch {
                toUnicode = new Map();
            }
        }
    }
    let glyphMap = new Map();
    let cidToGid = null;
    if (type0) {
        const descendant = getArrayContent(dict, 'DescendantFonts');
        let cidFontDict = '';
        if (descendant) {
            const refMatch = /(\d+)\s+\d+\s+R/.exec(descendant);
            if (refMatch)
                cidFontDict = objects.get(Number(refMatch[1]))?.dict ?? '';
        }
        else {
            const directRef = /\/DescendantFonts\s+(\d+)\s+\d+\s+R/.exec(dict);
            if (directRef)
                cidFontDict = objects.get(Number(directRef[1]))?.dict ?? '';
        }
        if (cidFontDict) {
            const cidMapRef = getRef(cidFontDict, 'CIDToGIDMap');
            if (cidMapRef !== null) {
                const cidMapObj = objects.get(cidMapRef);
                if (cidMapObj) {
                    try {
                        const bytes = decodePdfStream(cidMapObj);
                        const map = new Uint16Array(Math.floor(bytes.length / 2));
                        for (let i = 0; i < map.length; i += 1) {
                            map[i] = ((bytes[i * 2] ?? 0) << 8) | (bytes[i * 2 + 1] ?? 0);
                        }
                        cidToGid = map;
                    }
                    catch {
                        cidToGid = null;
                    }
                }
            }
            const descriptorRef = getRef(cidFontDict, 'FontDescriptor');
            const descriptor = descriptorRef !== null ? (objects.get(descriptorRef)?.dict ?? '') : '';
            const fontFileRef = getRef(descriptor, 'FontFile2');
            if (fontFileRef !== null) {
                const fontFile = objects.get(fontFileRef);
                if (fontFile) {
                    try {
                        glyphMap = parseTrueTypeCmap(decodePdfStream(fontFile));
                    }
                    catch {
                        glyphMap = new Map();
                    }
                }
            }
        }
    }
    const font = { type0, toUnicode, glyphMap, cidToGid };
    cache.set(fontNum, font);
    return font;
}
function loadPageFonts(objects, resources, cache) {
    const result = new Map();
    if (!resources)
        return result;
    let fontDict = null;
    const fontRef = getRef(resources, 'Font');
    if (fontRef !== null) {
        fontDict = objects.get(fontRef)?.dict ?? null;
    }
    else {
        fontDict = getInlineDict(resources, 'Font');
    }
    if (!fontDict)
        return result;
    const re = /\/([^\s/<>[\]()]+)\s+(\d+)\s+\d+\s+R/g;
    let match;
    while ((match = re.exec(fontDict)) !== null) {
        const name = match[1] ?? '';
        const num = Number(match[2]);
        result.set(name, loadFont(objects, num, cache));
    }
    return result;
}
function readLiteralString(content, start) {
    let i = start + 1;
    let depth = 1;
    const bytes = [];
    while (i < content.length && depth > 0) {
        const ch = content[i] ?? '';
        if (ch === '\\') {
            i += 1;
            if (i >= content.length)
                break;
            const esc = content[i] ?? '';
            const simple = {
                n: 10,
                r: 13,
                t: 9,
                b: 8,
                f: 12,
                '(': 40,
                ')': 41,
                '\\': 92,
            };
            if (simple[esc] !== undefined) {
                bytes.push(simple[esc] ?? 0);
                i += 1;
            }
            else if (esc >= '0' && esc <= '7') {
                let oct = esc;
                i += 1;
                for (let k = 0; k < 2 && i < content.length; k += 1) {
                    const next = content[i] ?? '';
                    if (next >= '0' && next <= '7') {
                        oct += next;
                        i += 1;
                    }
                    else {
                        break;
                    }
                }
                bytes.push(Number.parseInt(oct, 8) & 0xff);
            }
            else if (esc === '\r' || esc === '\n') {
                i += 1;
                if (esc === '\r' && content[i] === '\n')
                    i += 1;
            }
            else {
                bytes.push(esc.charCodeAt(0) & 0xff);
                i += 1;
            }
            continue;
        }
        if (ch === '(') {
            depth += 1;
            bytes.push(40);
            i += 1;
            continue;
        }
        if (ch === ')') {
            depth -= 1;
            if (depth > 0)
                bytes.push(41);
            i += 1;
            continue;
        }
        bytes.push(ch.charCodeAt(0) & 0xff);
        i += 1;
    }
    return { bytes: Uint8Array.from(bytes), next: i };
}
function readHexString(content, start) {
    const close = content.indexOf('>', start + 1);
    if (close < 0)
        return { bytes: new Uint8Array(0), next: content.length };
    return { bytes: hexToBytes(content.slice(start + 1, close)), next: close + 1 };
}
function parseContent(content, fonts, pageIndex, frags) {
    let i = 0;
    const length = content.length;
    const stack = [];
    const arrayStack = [];
    let font = null;
    let fontSize = 1;
    let tm = [1, 0, 0, 1, 0, 0];
    let tlm = [1, 0, 0, 1, 0, 0];
    let ctm = [1, 0, 0, 1, 0, 0];
    const ctmStack = [];
    let leading = 0;
    const pushFragment = (rawText) => {
        const normalized = normalizePdfText(rawText);
        if (!normalized.trim())
            return;
        const x0 = tm[4] ?? 0;
        const y0 = tm[5] ?? 0;
        if (!Number.isFinite(x0) || !Number.isFinite(y0))
            return;
        const x = (ctm[0] ?? 1) * x0 + (ctm[2] ?? 0) * y0 + (ctm[4] ?? 0);
        const y = (ctm[1] ?? 0) * x0 + (ctm[3] ?? 1) * y0 + (ctm[5] ?? 0);
        if (!Number.isFinite(x) || !Number.isFinite(y))
            return;
        if (frags.length > 50000)
            return;
        frags.push({ x, y, text: normalized, pageIndex });
    };
    const show = (bytes) => {
        const decoded = decodeFontBytes(bytes, font);
        if (!decoded)
            return;
        const scale = Math.abs(tm[3] ?? 0) || Math.abs(fontSize);
        pushFragment(decoded);
        void scale;
    };
    const applyTranslate = (tx, ty) => {
        tlm[4] = (tlm[4] ?? 0) + tx * (tlm[0] ?? 1) + ty * (tlm[2] ?? 0);
        tlm[5] = (tlm[5] ?? 0) + tx * (tlm[1] ?? 0) + ty * (tlm[3] ?? 1);
        tm = tlm.slice();
    };
    const applyCtm = (m) => {
        const a = m[0] ?? 1;
        const b = m[1] ?? 0;
        const c = m[2] ?? 0;
        const d = m[3] ?? 1;
        const e = m[4] ?? 0;
        const f = m[5] ?? 0;
        const oa = ctm[0] ?? 1;
        const ob = ctm[1] ?? 0;
        const oc = ctm[2] ?? 0;
        const od = ctm[3] ?? 1;
        const oe = ctm[4] ?? 0;
        const of = ctm[5] ?? 0;
        ctm = [
            oa * a + oc * b,
            ob * a + od * b,
            oa * c + oc * d,
            ob * c + od * d,
            oa * e + oc * f + oe,
            ob * e + od * f + of,
        ];
    };
    while (i < length) {
        const ch = content[i] ?? '';
        if (ch === ' ' || ch === '\t' || ch === '\r' || ch === '\n' || ch === '\f' || ch === '\0') {
            i += 1;
            continue;
        }
        if (ch === '%') {
            const end = content.indexOf('\n', i);
            i = end < 0 ? length : end + 1;
            continue;
        }
        if (ch === '(') {
            const parsed = readLiteralString(content, i);
            const token = { kind: 'string', value: parsed.bytes };
            if (arrayStack.length > 0)
                arrayStack[arrayStack.length - 1]?.push(token);
            else
                stack.push(token);
            i = parsed.next;
            continue;
        }
        if (ch === '<') {
            if (content[i + 1] === '<') {
                i += 2;
                continue;
            }
            const parsed = readHexString(content, i);
            const token = { kind: 'string', value: parsed.bytes };
            if (arrayStack.length > 0)
                arrayStack[arrayStack.length - 1]?.push(token);
            else
                stack.push(token);
            i = parsed.next;
            continue;
        }
        if (ch === '>') {
            i += content[i + 1] === '>' ? 2 : 1;
            continue;
        }
        if (ch === '[') {
            arrayStack.push([]);
            i += 1;
            continue;
        }
        if (ch === ']') {
            const items = arrayStack.pop() ?? [];
            const token = { kind: 'array', value: items };
            if (arrayStack.length > 0)
                arrayStack[arrayStack.length - 1]?.push(token);
            else
                stack.push(token);
            i += 1;
            continue;
        }
        if (ch === '/') {
            let j = i + 1;
            while (j < length && !/[\s<>[\]()/%]/.test(content[j] ?? ''))
                j += 1;
            const token = { kind: 'name', value: content.slice(i + 1, j) };
            if (arrayStack.length > 0)
                arrayStack[arrayStack.length - 1]?.push(token);
            else
                stack.push(token);
            i = j;
            continue;
        }
        let j = i;
        while (j < length && !/[\s<>[\]()/%]/.test(content[j] ?? ''))
            j += 1;
        const word = content.slice(i, j);
        i = j;
        if (word === '') {
            i += 1;
            continue;
        }
        const num = Number(word);
        if (word === 'T*' || word === "'" || word === '"' || Number.isNaN(num)) {
            if (word === 'BT') {
                tm = [1, 0, 0, 1, 0, 0];
                tlm = [1, 0, 0, 1, 0, 0];
            }
            else if (word === 'q') {
                if (ctmStack.length < 256)
                    ctmStack.push(ctm.slice());
            }
            else if (word === 'Q') {
                const previous = ctmStack.pop();
                if (previous)
                    ctm = previous;
            }
            else if (word === 'cm') {
                const nums = stack.slice(-6).map((op) => (op.kind === 'number' ? op.value : NaN));
                if (nums.length === 6 && nums.every((v) => Number.isFinite(v))) {
                    applyCtm(nums);
                }
            }
            else if (word === 'Tf') {
                const nameOp = stack[stack.length - 2];
                const sizeOp = stack[stack.length - 1];
                if (nameOp && nameOp.kind === 'name')
                    font = fonts.get(nameOp.value) ?? null;
                if (sizeOp && sizeOp.kind === 'number')
                    fontSize = sizeOp.value;
            }
            else if (word === 'Tm') {
                const nums = stack.slice(-6).map((op) => (op.kind === 'number' ? op.value : NaN));
                if (nums.length === 6 && nums.every((v) => Number.isFinite(v))) {
                    tm = nums.slice();
                    tlm = nums.slice();
                }
            }
            else if (word === 'Td' || word === 'TD') {
                const tx = stack[stack.length - 2];
                const ty = stack[stack.length - 1];
                if (tx && tx.kind === 'number' && ty && ty.kind === 'number') {
                    applyTranslate(tx.value, ty.value);
                    if (word === 'TD')
                        leading = -ty.value;
                }
            }
            else if (word === 'TL') {
                const last = stack[stack.length - 1];
                if (last && last.kind === 'number')
                    leading = last.value;
            }
            else if (word === 'T*') {
                applyTranslate(0, -leading);
            }
            else if (word === 'Tj') {
                const last = stack[stack.length - 1];
                if (last && last.kind === 'string')
                    show(last.value);
            }
            else if (word === 'TJ') {
                const last = stack[stack.length - 1];
                if (last && last.kind === 'array') {
                    let combined = '';
                    for (const item of last.value) {
                        if (item.kind === 'string') {
                            const part = decodeFontBytes(item.value, font);
                            combined += part;
                        }
                    }
                    if (combined)
                        pushFragment(combined);
                }
            }
            else if (word === "'") {
                applyTranslate(0, -leading);
                const last = stack[stack.length - 1];
                if (last && last.kind === 'string')
                    show(last.value);
            }
            else if (word === '"') {
                applyTranslate(0, -leading);
                const last = stack[stack.length - 1];
                if (last && last.kind === 'string')
                    show(last.value);
            }
            stack.length = 0;
        }
        else {
            const token = { kind: 'number', value: num };
            if (arrayStack.length > 0)
                arrayStack[arrayStack.length - 1]?.push(token);
            else
                stack.push(token);
        }
    }
}
export function extractPdfPages(data) {
    if (data.length === 0)
        throw new PdfError('PDF_PARSE_FAILED');
    const rawText = bytesToLatin1(data);
    if (/\/Encrypt\s*(?:\d+\s+\d+\s+R|<<)/.test(rawText)) {
        throw new PdfError('PDF_ENCRYPTED');
    }
    const objects = parsePdfObjects(data);
    if (hasEncryption(objects))
        throw new PdfError('PDF_ENCRYPTED');
    let pages;
    try {
        pages = collectPages(objects);
    }
    catch {
        throw new PdfError('PDF_PARSE_FAILED');
    }
    if (pages.length === 0)
        throw new PdfError('PDF_PARSE_FAILED');
    const fontCache = new Map();
    const result = [];
    let decodedStreams = 0;
    let failedStreams = 0;
    for (const page of pages) {
        const fonts = loadPageFonts(objects, page.resources, fontCache);
        const fragments = [];
        for (const ref of page.contentRefs) {
            const contentObj = objects.get(ref);
            if (!contentObj)
                continue;
            let content = '';
            try {
                content = bytesToLatin1(decodePdfStream(contentObj));
                decodedStreams += 1;
            }
            catch {
                failedStreams += 1;
                continue;
            }
            try {
                parseContent(content, fonts, page.pageIndex, fragments);
            }
            catch {
                continue;
            }
        }
        result.push({ pageIndex: page.pageIndex, fragments });
    }
    if (decodedStreams === 0 && failedStreams > 0) {
        throw new PdfError('PDF_PARSE_FAILED');
    }
    return result;
}
