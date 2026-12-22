import { BUILTIN_DATE_FORMATS, excelSerialToDate, formatExcelNumberCell, formatNumericValue, isCurrencyFormatCode, isDateFormatCode, } from '../utils/excel-format.js';
import { decodeUtf8 } from '../utils/utf8.js';
import { decodeXmlEntities } from '../utils/xml-lite.js';
const OLE_SIGNATURE = [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1];
const OLE_END = 0xfffffffe;
function u16(data, offset) {
    return (data[offset] ?? 0) | ((data[offset + 1] ?? 0) << 8);
}
function u32(data, offset) {
    return (((data[offset] ?? 0) |
        ((data[offset + 1] ?? 0) << 8) |
        ((data[offset + 2] ?? 0) << 16) |
        ((data[offset + 3] ?? 0) << 24)) >>>
        0);
}
function concatChunks(chunks) {
    let total = 0;
    for (const chunk of chunks)
        total += chunk.length;
    const out = new Uint8Array(total);
    let offset = 0;
    for (const chunk of chunks) {
        out.set(chunk, offset);
        offset += chunk.length;
    }
    return out;
}
function readOleWorkbookStream(bytes) {
    if (bytes.length < 512)
        throw new Error('XLS_TOO_SHORT');
    for (let i = 0; i < OLE_SIGNATURE.length; i += 1) {
        if (bytes[i] !== OLE_SIGNATURE[i])
            throw new Error('XLS_NOT_OLE');
    }
    const sectorSize = 1 << u16(bytes, 30);
    const miniSectorSize = 1 << u16(bytes, 32);
    if (sectorSize < 512 || sectorSize > 65536 || miniSectorSize < 16 || miniSectorSize > 4096) {
        throw new Error('XLS_BAD_SECTOR');
    }
    const numFatSectors = u32(bytes, 44);
    const firstDirSector = u32(bytes, 48);
    const miniCutoff = u32(bytes, 56) || 4096;
    const firstMiniFatSector = u32(bytes, 60);
    const numMiniFatSectors = u32(bytes, 64);
    const firstDifatSector = u32(bytes, 68);
    const numDifatSectors = u32(bytes, 72);
    if (numFatSectors > 2048 || numDifatSectors > 1024)
        throw new Error('XLS_BAD_FAT');
    const fatSectorIds = [];
    for (let i = 0; i < 109 && fatSectorIds.length < numFatSectors; i += 1) {
        fatSectorIds.push(u32(bytes, 76 + i * 4));
    }
    let difatSector = firstDifatSector;
    let difatGuard = 0;
    while (difatSector < 0xfffffffa && fatSectorIds.length < numFatSectors) {
        if (difatGuard > 1024)
            throw new Error('XLS_DIFAT_LOOP');
        difatGuard += 1;
        const offset = (difatSector + 1) * sectorSize;
        if (offset + sectorSize > bytes.length)
            throw new Error('XLS_BAD_DIFAT');
        const entriesPerSector = sectorSize / 4 - 1;
        for (let i = 0; i < entriesPerSector && fatSectorIds.length < numFatSectors; i += 1) {
            fatSectorIds.push(u32(bytes, offset + i * 4));
        }
        difatSector = u32(bytes, offset + entriesPerSector * 4);
    }
    if (fatSectorIds.length < numFatSectors)
        throw new Error('XLS_BAD_FAT');
    const fat = [];
    for (let i = 0; i < numFatSectors; i += 1) {
        const sectorId = fatSectorIds[i] ?? 0;
        const offset = (sectorId + 1) * sectorSize;
        if (offset + sectorSize > bytes.length)
            throw new Error('XLS_BAD_FAT');
        for (let j = 0; j < sectorSize / 4; j += 1) {
            fat.push(u32(bytes, offset + j * 4));
        }
    }
    const readFatChain = (start, maxBytes) => {
        const chunks = [];
        let sector = start;
        let total = 0;
        const seen = new Set();
        while (sector < 0xfffffffa) {
            if (seen.has(sector))
                throw new Error('XLS_FAT_LOOP');
            seen.add(sector);
            const offset = (sector + 1) * sectorSize;
            if (sector < 0 || offset + sectorSize > bytes.length)
                throw new Error('XLS_BAD_SECTOR');
            chunks.push(bytes.subarray(offset, offset + sectorSize));
            total += sectorSize;
            if (maxBytes !== undefined && total >= maxBytes)
                break;
            sector = fat[sector] ?? OLE_END;
        }
        const joined = concatChunks(chunks);
        return maxBytes !== undefined ? joined.subarray(0, Math.min(maxBytes, joined.length)) : joined;
    };
    const dirStream = readFatChain(firstDirSector);
    const entries = [];
    for (let offset = 0; offset + 128 <= dirStream.length; offset += 128) {
        const nameLen = u16(dirStream, offset + 64);
        const type = dirStream[offset + 66] ?? 0;
        const startSector = u32(dirStream, offset + 116);
        const size = u32(dirStream, offset + 120);
        let name = '';
        const chars = Math.min(32, Math.floor(nameLen / 2));
        for (let i = 0; i < chars; i += 1) {
            const code = u16(dirStream, offset + i * 2);
            if (code === 0)
                break;
            name += String.fromCharCode(code);
        }
        entries.push({ name, type, startSector, size });
        if (type === 0)
            break;
    }
    const workbookEntry = entries.find((entry) => entry.type === 2 && entry.name.toLowerCase() === 'workbook') ??
        entries.find((entry) => entry.type === 2 && entry.name.toLowerCase() === 'book');
    if (!workbookEntry)
        throw new Error('XLS_NO_WORKBOOK');
    if (workbookEntry.size >= miniCutoff) {
        return readFatChain(workbookEntry.startSector, workbookEntry.size).slice();
    }
    const root = entries.find((entry) => entry.type === 5);
    if (!root)
        throw new Error('XLS_NO_ROOT');
    const miniStream = readFatChain(root.startSector, root.size);
    const miniFatChunks = [];
    for (let i = 0; i < numMiniFatSectors; i += 1) {
        const sectorId = firstMiniFatSector + i;
        const offset = (sectorId + 1) * sectorSize;
        if (offset + sectorSize > bytes.length)
            throw new Error('XLS_BAD_MINIFAT');
        miniFatChunks.push(bytes.subarray(offset, offset + sectorSize));
    }
    const miniFatBytes = concatChunks(miniFatChunks);
    const miniFat = [];
    for (let offset = 0; offset + 4 <= miniFatBytes.length; offset += 4) {
        miniFat.push(u32(miniFatBytes, offset));
    }
    const outChunks = [];
    let miniSector = workbookEntry.startSector;
    let total = 0;
    const seen = new Set();
    while (miniSector < 0xfffffffa && total < workbookEntry.size) {
        if (seen.has(miniSector))
            throw new Error('XLS_MINIFAT_LOOP');
        seen.add(miniSector);
        const offset = miniSector * miniSectorSize;
        if (offset + miniSectorSize > miniStream.length)
            throw new Error('XLS_BAD_MINISECTOR');
        outChunks.push(miniStream.subarray(offset, offset + miniSectorSize));
        total += miniSectorSize;
        miniSector = miniFat[miniSector] ?? OLE_END;
    }
    return concatChunks(outChunks).subarray(0, workbookEntry.size);
}
function readBiffRecords(stream, start) {
    const records = [];
    let pos = start;
    while (pos + 4 <= stream.length) {
        const id = u16(stream, pos);
        const len = u16(stream, pos + 2);
        const dataStart = pos + 4;
        const dataEnd = dataStart + len;
        if (dataEnd > stream.length)
            throw new Error('XLS_TRUNCATED_RECORD');
        records.push({ id, data: stream.subarray(dataStart, dataEnd) });
        pos = dataEnd;
        if (id === 0x000a)
            break;
    }
    return records;
}
function decodeBiffUnicodeString(data, offset) {
    if (offset + 3 > data.length)
        return { text: '', next: data.length };
    const cch = u16(data, offset);
    const flags = data[offset + 2] ?? 0;
    let pos = offset + 3;
    const highByte = (flags & 0x01) !== 0;
    const hasExt = (flags & 0x04) !== 0;
    const hasRich = (flags & 0x08) !== 0;
    let runCount = 0;
    if (hasRich) {
        runCount = u16(data, pos);
        pos += 2;
    }
    let extSize = 0;
    if (hasExt) {
        extSize = u32(data, pos);
        pos += 4;
    }
    let text = '';
    for (let i = 0; i < cch; i += 1) {
        if (highByte) {
            if (pos + 1 >= data.length)
                break;
            text += String.fromCharCode(u16(data, pos));
            pos += 2;
        }
        else {
            if (pos >= data.length)
                break;
            text += String.fromCharCode(data[pos] ?? 0);
            pos += 1;
        }
    }
    pos += runCount * 4 + extSize;
    return { text, next: Math.min(pos, data.length) };
}
class SstReader {
    constructor(chunks) {
        this.chunkIndex = 0;
        this.pos = 0;
        this.chunks = chunks;
    }
    ensureChunk() {
        while (this.chunkIndex < this.chunks.length) {
            const chunk = this.chunks[this.chunkIndex];
            if (chunk && this.pos < chunk.length)
                return true;
            this.chunkIndex += 1;
            this.pos = 0;
        }
        return false;
    }
    readRawByte() {
        if (!this.ensureChunk())
            throw new Error('XLS_SST_EOF');
        const chunk = this.chunks[this.chunkIndex];
        const value = chunk[this.pos] ?? 0;
        this.pos += 1;
        return value;
    }
    readRawU16() {
        return this.readRawByte() | (this.readRawByte() << 8);
    }
    readRawU32() {
        return ((this.readRawByte() |
            (this.readRawByte() << 8) |
            (this.readRawByte() << 16) |
            (this.readRawByte() << 24)) >>>
            0);
    }
    skipRaw(count) {
        let remaining = Math.max(0, count);
        while (remaining > 0) {
            if (!this.ensureChunk())
                return;
            const chunk = this.chunks[this.chunkIndex];
            const step = Math.min(remaining, chunk.length - this.pos);
            this.pos += step;
            remaining -= step;
        }
    }
    readString() {
        const cch = this.readRawU16();
        const flags = this.readRawByte();
        let highByte = (flags & 0x01) !== 0;
        const hasExt = (flags & 0x04) !== 0;
        const hasRich = (flags & 0x08) !== 0;
        let runCount = 0;
        if (hasRich)
            runCount = this.readRawU16();
        let extSize = 0;
        if (hasExt)
            extSize = this.readRawU32();
        let text = '';
        let remaining = cch;
        while (remaining > 0) {
            if (!this.ensureChunk())
                break;
            const chunk = this.chunks[this.chunkIndex];
            const bytesPerChar = highByte ? 2 : 1;
            if (this.pos >= chunk.length)
                continue;
            if (this.pos + bytesPerChar > chunk.length) {
                this.chunkIndex += 1;
                this.pos = 0;
                if (this.chunkIndex >= this.chunks.length)
                    break;
                const option = this.readRawByte();
                highByte = (option & 0x01) !== 0;
                continue;
            }
            if (highByte) {
                const code = (chunk[this.pos] ?? 0) | ((chunk[this.pos + 1] ?? 0) << 8);
                text += String.fromCharCode(code);
                this.pos += 2;
            }
            else {
                text += String.fromCharCode(chunk[this.pos] ?? 0);
                this.pos += 1;
            }
            remaining -= 1;
            if (remaining > 0 && this.pos >= chunk.length) {
                this.chunkIndex += 1;
                this.pos = 0;
                if (this.chunkIndex < this.chunks.length) {
                    const option = this.readRawByte();
                    highByte = (option & 0x01) !== 0;
                }
            }
        }
        this.skipRaw(runCount * 4);
        this.skipRaw(extSize);
        return text;
    }
}
function parseSst(chunks) {
    if (chunks.length === 0)
        return [];
    const first = chunks[0];
    if (first.length < 8)
        return [];
    const uniqueCount = u32(first, 4);
    if (uniqueCount > 200000)
        throw new Error('XLS_SST_TOO_LARGE');
    const reader = new SstReader(chunks.map((chunk, index) => (index === 0 ? chunk.subarray(8) : chunk)));
    const strings = [];
    for (let i = 0; i < uniqueCount; i += 1) {
        strings.push(reader.readString());
    }
    return strings;
}
function decodeRk(rk) {
    let value;
    if ((rk & 0x02) !== 0) {
        value = rk >>> 2;
        if ((value & 0x20000000) !== 0)
            value -= 0x40000000;
    }
    else {
        const bytes = new Uint8Array(8);
        const high = rk & 0xfffffffc;
        bytes[0] = (high >>> 24) & 0xff;
        bytes[1] = (high >>> 16) & 0xff;
        bytes[2] = (high >>> 8) & 0xff;
        bytes[3] = high & 0xff;
        value = new DataView(bytes.buffer).getFloat64(0, false);
    }
    return (rk & 0x01) !== 0 ? value / 100 : value;
}
const MAX_ROWS = 20000;
const MAX_COLUMNS = 256;
function parseSpreadsheetMl(xml) {
    const sheetMatch = /<Worksheet\b[^>]*>([\s\S]*?)<\/Worksheet>/.exec(xml);
    const target = sheetMatch ? (sheetMatch[1] ?? '') : xml;
    const rows = [];
    let maxCol = 0;
    const rowRe = /<Row\b[^>]*>([\s\S]*?)<\/Row>/g;
    let rowMatch;
    while ((rowMatch = rowRe.exec(target)) !== null) {
        if (rows.length >= MAX_ROWS)
            throw new Error('XLS_TOO_LARGE');
        const rowBody = rowMatch[1] ?? '';
        const cells = [];
        let nextCol = 0;
        const cellRe = /<Cell\b([^>]*?)(?:\/>|>([\s\S]*?)<\/Cell>)/g;
        let cellMatch;
        while ((cellMatch = cellRe.exec(rowBody)) !== null) {
            const attrs = `<Cell${cellMatch[1] ?? ''}>`;
            const indexAttr = /ss:Index\s*=\s*"(\d+)"/.exec(attrs);
            if (indexAttr)
                nextCol = Math.max(0, Number(indexAttr[1]) - 1);
            if (nextCol >= MAX_COLUMNS)
                throw new Error('XLS_TOO_LARGE');
            const body = cellMatch[2] ?? '';
            const dataMatch = /<Data\b([^>]*)>([\s\S]*?)<\/Data>/.exec(body);
            let value = '';
            if (dataMatch) {
                const typeAttr = /ss:Type\s*=\s*"([^"]*)"/.exec(dataMatch[1] ?? '');
                const type = typeAttr ? typeAttr[1] : '';
                const raw = decodeXmlEntities((dataMatch[2] ?? '').replace(/<[^>]*>/g, ''));
                if (type === 'DateTime') {
                    value = raw.replace('T', ' ').replace(/\.\d+/, '').replace(/Z$/, '');
                }
                else if (type === 'Number') {
                    value = formatNumericValue(raw, false);
                }
                else if (type === 'Boolean') {
                    value = raw === '1' ? 'TRUE' : 'FALSE';
                }
                else {
                    value = raw;
                }
            }
            cells[nextCol] = value;
            if (nextCol + 1 > maxCol)
                maxCol = nextCol + 1;
            nextCol += 1;
        }
        rows.push(cells);
    }
    const width = Math.max(maxCol, 1);
    return {
        sheetName: 'Sheet1',
        rows: rows.map((cells) => {
            const out = new Array(width).fill('');
            for (let i = 0; i < cells.length; i += 1)
                out[i] = cells[i] ?? '';
            return out;
        }),
    };
}
function parseBiff8(stream) {
    const globalRecords = readBiffRecords(stream, 0);
    if (globalRecords.length === 0 || globalRecords[0]?.id !== 0x0809) {
        throw new Error('XLS_NO_BOF');
    }
    const sheets = [];
    const formats = new Map();
    const xfFormats = [];
    let date1904 = false;
    let sst = [];
    for (let i = 0; i < globalRecords.length; i += 1) {
        const rec = globalRecords[i];
        if (rec.id === 0x0085 && rec.data.length >= 8) {
            const offset = u32(rec.data, 0);
            const visibility = (rec.data[4] ?? 0) & 0x03;
            const type = rec.data[5] ?? 0;
            const nameLen = rec.data[6] ?? 0;
            const flags = rec.data[7] ?? 0;
            let name = '';
            let pos = 8;
            const high = (flags & 0x01) !== 0;
            for (let c = 0; c < nameLen; c += 1) {
                if (high) {
                    name += String.fromCharCode(u16(rec.data, pos));
                    pos += 2;
                }
                else {
                    name += String.fromCharCode(rec.data[pos] ?? 0);
                    pos += 1;
                }
            }
            sheets.push({ name, offset, visible: visibility === 0, type });
        }
        else if (rec.id === 0x041e && rec.data.length >= 5) {
            const id = u16(rec.data, 0);
            const parsed = decodeBiffUnicodeString(rec.data, 2);
            formats.set(id, parsed.text);
        }
        else if (rec.id === 0x00e0 && rec.data.length >= 4) {
            xfFormats.push(u16(rec.data, 2));
        }
        else if (rec.id === 0x0022 && rec.data.length >= 2) {
            date1904 = u16(rec.data, 0) === 1;
        }
        else if (rec.id === 0x00fc) {
            const chunks = [rec.data];
            while (i + 1 < globalRecords.length && globalRecords[i + 1]?.id === 0x003c) {
                i += 1;
                const next = globalRecords[i];
                chunks.push(next.data);
            }
            sst = parseSst(chunks);
        }
    }
    const selected = sheets.find((sheet) => sheet.type === 0 && sheet.visible) ??
        sheets.find((sheet) => sheet.type === 0);
    if (!selected || selected.offset <= 0 || selected.offset >= stream.length) {
        throw new Error('XLS_NO_SHEET');
    }
    const isDateStyle = (xf) => {
        const fmtId = xfFormats[xf] ?? 0;
        const code = formats.get(fmtId) ?? '';
        return {
            isDate: BUILTIN_DATE_FORMATS.has(fmtId) || (code !== '' && isDateFormatCode(code)),
            isCurrency: code !== '' && isCurrencyFormatCode(code),
        };
    };
    const cells = [];
    const setNumeric = (row, col, xf, value) => {
        const style = isDateStyle(xf);
        let text;
        if (style.isDate) {
            text =
                excelSerialToDate(value, date1904) ?? formatNumericValue(String(value), style.isCurrency);
        }
        else {
            text = formatExcelNumberCell(value, false, style.isCurrency, date1904);
        }
        cells.push({ row, col, value: text });
    };
    const sheetRecords = readBiffRecords(stream, selected.offset);
    let pendingFormula = null;
    for (const rec of sheetRecords) {
        const data = rec.data;
        switch (rec.id) {
            case 0x00fd: {
                if (data.length < 10)
                    break;
                const row = u16(data, 0);
                const col = u16(data, 2);
                const index = u32(data, 6);
                cells.push({ row, col, value: sst[index] ?? '' });
                break;
            }
            case 0x0204: {
                if (data.length < 8)
                    break;
                const row = u16(data, 0);
                const col = u16(data, 2);
                const parsed = decodeBiffUnicodeString(data, 6);
                cells.push({ row, col, value: parsed.text });
                break;
            }
            case 0x0203: {
                if (data.length < 14)
                    break;
                const row = u16(data, 0);
                const col = u16(data, 2);
                const xf = u16(data, 4);
                const value = new DataView(data.buffer, data.byteOffset + 6, 8).getFloat64(0, true);
                setNumeric(row, col, xf, value);
                break;
            }
            case 0x027e: {
                if (data.length < 10)
                    break;
                const row = u16(data, 0);
                const col = u16(data, 2);
                const xf = u16(data, 4);
                setNumeric(row, col, xf, decodeRk(u32(data, 6)));
                break;
            }
            case 0x00bd: {
                if (data.length < 12)
                    break;
                const row = u16(data, 0);
                const firstCol = u16(data, 2);
                const lastCol = u16(data, data.length - 2);
                let pos = 4;
                for (let col = firstCol; col <= lastCol && pos + 6 <= data.length - 2; col += 1) {
                    const xf = u16(data, pos);
                    const rk = u32(data, pos + 2);
                    setNumeric(row, col, xf, decodeRk(rk));
                    pos += 6;
                }
                break;
            }
            case 0x0006: {
                if (data.length < 14)
                    break;
                const row = u16(data, 0);
                const col = u16(data, 2);
                const xf = u16(data, 4);
                if (data[12] === 0xff && data[13] === 0xff) {
                    const type = data[6] ?? 0;
                    if (type === 0) {
                        pendingFormula = { row, col };
                    }
                    else if (type === 1) {
                        cells.push({ row, col, value: (data[8] ?? 0) !== 0 ? 'TRUE' : 'FALSE' });
                    }
                    else if (type === 3) {
                        cells.push({ row, col, value: '' });
                    }
                }
                else {
                    const value = new DataView(data.buffer, data.byteOffset + 6, 8).getFloat64(0, true);
                    setNumeric(row, col, xf, value);
                }
                break;
            }
            case 0x0207: {
                if (pendingFormula) {
                    const parsed = decodeBiffUnicodeString(data, 0);
                    cells.push({ row: pendingFormula.row, col: pendingFormula.col, value: parsed.text });
                    pendingFormula = null;
                }
                break;
            }
            case 0x0205: {
                if (data.length < 8)
                    break;
                const row = u16(data, 0);
                const col = u16(data, 2);
                const value = data[6] ?? 0;
                const isError = data[7] ?? 0;
                cells.push({ row, col, value: isError ? '' : value !== 0 ? 'TRUE' : 'FALSE' });
                break;
            }
            default:
                break;
        }
    }
    if (cells.length === 0)
        return { sheetName: selected.name, rows: [] };
    let maxRow = 0;
    let maxCol = 0;
    for (const cell of cells) {
        if (cell.row > MAX_ROWS - 1 || cell.col > MAX_COLUMNS - 1) {
            throw new Error('XLS_TOO_LARGE');
        }
        if (cell.row > maxRow)
            maxRow = cell.row;
        if (cell.col > maxCol)
            maxCol = cell.col;
    }
    const rows = [];
    for (let r = 0; r <= maxRow; r += 1) {
        rows.push(new Array(maxCol + 1).fill(''));
    }
    for (const cell of cells) {
        const row = rows[cell.row];
        if (row)
            row[cell.col] = cell.value;
    }
    return { sheetName: selected.name, rows };
}
export function parseXls(bytes) {
    if (bytes.length === 0)
        throw new Error('XLS_EMPTY');
    let firstNonSpace = 0;
    if (bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf)
        firstNonSpace = 3;
    while (firstNonSpace < bytes.length &&
        (bytes[firstNonSpace] === 0x20 ||
            bytes[firstNonSpace] === 0x0a ||
            bytes[firstNonSpace] === 0x0d ||
            bytes[firstNonSpace] === 0x09)) {
        firstNonSpace += 1;
    }
    if (bytes[firstNonSpace] === 0x3c) {
        const xml = decodeUtf8(bytes.subarray(firstNonSpace));
        if (/<Workbook\b/i.test(xml) && /<Worksheet\b/i.test(xml)) {
            return parseSpreadsheetMl(xml);
        }
        throw new Error('XLS_UNSUPPORTED_XML');
    }
    const workbook = readOleWorkbookStream(bytes);
    return parseBiff8(workbook);
}
