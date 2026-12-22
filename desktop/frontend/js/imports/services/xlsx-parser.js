import { decodeUtf8 } from '../utils/utf8.js';
import { collectXmlTexts, decodeXmlEntities } from '../utils/xml-lite.js';
import { unzip } from '../utils/zip-reader.js';
import { BUILTIN_DATE_FORMATS, excelSerialToDate, formatNumericValue, isCurrencyFormatCode, isDateFormatCode, } from '../utils/excel-format.js';
function attr(tag, name) {
    const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const match = new RegExp(`(?:^|\\s)${escaped}\\s*=\\s*"([^"]*)"`).exec(tag);
    if (match)
        return decodeXmlEntities(match[1] ?? '');
    const single = new RegExp(`(?:^|\\s)${escaped}\\s*=\\s*'([^']*)'`).exec(tag);
    return single ? decodeXmlEntities(single[1] ?? '') : null;
}
function findEntry(entries, name) {
    for (const entry of entries) {
        if (entry.name === name)
            return entry;
    }
    return null;
}
function entryText(entries, name) {
    const entry = findEntry(entries, name);
    return entry ? decodeUtf8(entry.data) : null;
}
function parseSharedStrings(xml) {
    if (!xml)
        return [];
    const strings = [];
    const re = /<si\b[^>]*>([\s\S]*?)<\/si>/g;
    let match;
    while ((match = re.exec(xml)) !== null) {
        const body = (match[1] ?? '').replace(/<rPh\b[^>]*>[\s\S]*?<\/rPh>/g, '');
        strings.push(collectXmlTexts(body));
    }
    return strings;
}
function parseStyles(xml) {
    if (!xml)
        return [{ numFmtId: 0, isDate: false, isCurrency: false }];
    const customFormats = new Map();
    const numFmtRe = /<numFmt\b[^>]*>/g;
    let match;
    while ((match = numFmtRe.exec(xml)) !== null) {
        const tag = match[0];
        const idText = attr(tag, 'numFmtId');
        const code = attr(tag, 'formatCode');
        if (idText !== null && code !== null)
            customFormats.set(Number(idText), code);
    }
    const styles = [];
    const blockMatch = /<cellXfs\b[^>]*>([\s\S]*?)<\/cellXfs>/.exec(xml);
    if (!blockMatch)
        return [{ numFmtId: 0, isDate: false, isCurrency: false }];
    const xfRe = /<xf\b[^>]*>/g;
    const block = blockMatch[1] ?? '';
    while ((match = xfRe.exec(block)) !== null) {
        const idText = attr(match[0], 'numFmtId');
        const numFmtId = idText === null ? 0 : Number(idText);
        const code = customFormats.get(numFmtId) ?? '';
        styles.push({
            numFmtId,
            isDate: BUILTIN_DATE_FORMATS.has(numFmtId) || (code !== '' && isDateFormatCode(code)),
            isCurrency: isCurrencyFormatCode(code),
        });
    }
    return styles.length > 0 ? styles : [{ numFmtId: 0, isDate: false, isCurrency: false }];
}
function columnIndexFromRef(ref) {
    let value = 0;
    let letters = 0;
    for (let i = 0; i < ref.length; i += 1) {
        const code = ref.charCodeAt(i);
        if (code >= 65 && code <= 90) {
            value = value * 26 + (code - 64);
            letters += 1;
        }
        else if (code >= 97 && code <= 122) {
            value = value * 26 + (code - 96);
            letters += 1;
        }
        else {
            break;
        }
    }
    return letters > 0 ? value - 1 : -1;
}
const MAX_ROWS = 20000;
const MAX_COLUMNS = 256;
function parseWorksheet(xml, sharedStrings, styles, date1904) {
    const rows = [];
    let maxCol = 0;
    const rowRe = /<row\b[^>]*>([\s\S]*?)<\/row>/g;
    let rowMatch;
    while ((rowMatch = rowRe.exec(xml)) !== null) {
        if (rows.length >= MAX_ROWS)
            throw new Error('XLSX_TOO_LARGE');
        const rowBody = rowMatch[1] ?? '';
        const cells = [];
        let fallbackCol = 0;
        const cellRe = /<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g;
        let cellMatch;
        while ((cellMatch = cellRe.exec(rowBody)) !== null) {
            const tag = `<c${cellMatch[1] ?? ''}>`;
            const body = cellMatch[2] ?? '';
            const ref = attr(tag, 'r');
            let col = ref ? columnIndexFromRef(ref) : -1;
            if (col < 0) {
                col = fallbackCol;
            }
            if (col >= MAX_COLUMNS)
                throw new Error('XLSX_TOO_LARGE');
            fallbackCol = col + 1;
            const type = attr(tag, 't') ?? '';
            const styleIndex = Number(attr(tag, 's') ?? '0');
            const style = styles[styleIndex] ?? { numFmtId: 0, isDate: false, isCurrency: false };
            let value = '';
            if (type === 's') {
                const vMatch = /<v\b[^>]*>([\s\S]*?)<\/v>/.exec(body);
                const idx = vMatch ? Number(decodeXmlEntities((vMatch[1] ?? '').trim())) : -1;
                value = idx >= 0 ? (sharedStrings[idx] ?? '') : '';
            }
            else if (type === 'inlineStr') {
                const isMatch = /<is\b[^>]*>([\s\S]*?)<\/is>/.exec(body);
                value = isMatch
                    ? collectXmlTexts((isMatch[1] ?? '').replace(/<rPh\b[^>]*>[\s\S]*?<\/rPh>/g, ''))
                    : '';
            }
            else if (type === 'str') {
                const vMatch = /<v\b[^>]*>([\s\S]*?)<\/v>/.exec(body);
                value = vMatch ? decodeXmlEntities(vMatch[1] ?? '') : '';
            }
            else if (type === 'b') {
                const vMatch = /<v\b[^>]*>([\s\S]*?)<\/v>/.exec(body);
                value = vMatch ? ((vMatch[1] ?? '').trim() === '1' ? 'TRUE' : 'FALSE') : '';
            }
            else if (type === 'e') {
                value = '';
            }
            else {
                const vMatch = /<v\b[^>]*>([\s\S]*?)<\/v>/.exec(body);
                if (vMatch) {
                    const raw = decodeXmlEntities(vMatch[1] ?? '');
                    if (style.isDate) {
                        const serial = Number(raw.trim());
                        value =
                            excelSerialToDate(serial, date1904) ?? formatNumericValue(raw, style.isCurrency);
                    }
                    else {
                        value = formatNumericValue(raw, style.isCurrency);
                    }
                }
            }
            cells[col] = value;
            if (col + 1 > maxCol)
                maxCol = col + 1;
        }
        rows.push(cells);
    }
    const width = Math.max(maxCol, 1);
    return rows.map((cells) => {
        const out = new Array(width).fill('');
        for (let i = 0; i < cells.length; i += 1) {
            out[i] = cells[i] ?? '';
        }
        return out;
    });
}
export function parseXlsxSheets(bytes) {
    const entries = unzip(bytes);
    const workbookXml = entryText(entries, 'xl/workbook.xml');
    if (!workbookXml)
        throw new Error('XLSX_NO_WORKBOOK');
    const relsXml = entryText(entries, 'xl/_rels/workbook.xml.rels') ?? '';
    const relMap = new Map();
    const relRe = /<Relationship\b[^>]*>/g;
    let relMatch;
    while ((relMatch = relRe.exec(relsXml)) !== null) {
        const id = attr(relMatch[0], 'Id');
        const target = attr(relMatch[0], 'Target');
        if (id && target)
            relMap.set(id, target);
    }
    const sheets = [];
    const sheetRe = /<sheet\b[^>]*>/g;
    let sheetMatch;
    while ((sheetMatch = sheetRe.exec(workbookXml)) !== null) {
        const tag = sheetMatch[0];
        const name = attr(tag, 'name') ?? 'Sheet';
        const rid = attr(tag, 'r:id') ?? attr(tag, 'id') ?? '';
        const state = attr(tag, 'state') ?? '';
        let target = relMap.get(rid) ?? '';
        if (target.startsWith('/')) {
            target = target.replace(/^\/+/, '');
        }
        else if (target && !target.startsWith('xl/')) {
            target = `xl/${target.replace(/^\.\//, '')}`;
        }
        sheets.push({ name, target, visible: state !== 'hidden' && state !== 'veryHidden' });
    }
    const visibleSheets = sheets.filter((sheet) => sheet.visible && sheet.target);
    const candidates = visibleSheets.length > 0 ? visibleSheets : sheets.filter((sheet) => sheet.target).slice(0, 1);
    const selectedSheets = candidates.length > 0
        ? candidates
        : [{ name: 'Sheet1', target: 'xl/worksheets/sheet1.xml', visible: true }];
    const sharedStrings = parseSharedStrings(entryText(entries, 'xl/sharedStrings.xml'));
    const styles = parseStyles(entryText(entries, 'xl/styles.xml'));
    const date1904 = /<workbookPr\b[^>]*date1904\s*=\s*"1"/.test(workbookXml);
    const workbooks = [];
    for (const selected of selectedSheets) {
        const sheetXml = entryText(entries, selected.target);
        if (!sheetXml)
            continue;
        const rows = parseWorksheet(sheetXml, sharedStrings, styles, date1904);
        workbooks.push({ sheetName: selected.name, rows });
    }
    if (workbooks.length === 0)
        throw new Error('XLSX_NO_SHEET');
    return workbooks;
}
export function parseXlsx(bytes) {
    return parseXlsxSheets(bytes)[0];
}
