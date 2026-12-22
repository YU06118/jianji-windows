import { inflateRaw } from './inflate.js';
import { decodeUtf8 } from './utf8.js';
const EOCD_SIGNATURE = 0x06054b50;
const CENTRAL_SIGNATURE = 0x02014b50;
const LOCAL_SIGNATURE = 0x04034b50;
const MAX_ENTRIES = 512;
const MAX_TOTAL_UNCOMPRESSED = 24 * 1024 * 1024;
function readU16(data, offset) {
    return (data[offset] ?? 0) | ((data[offset + 1] ?? 0) << 8);
}
function readU32(data, offset) {
    return (((data[offset] ?? 0) |
        ((data[offset + 1] ?? 0) << 8) |
        ((data[offset + 2] ?? 0) << 16) |
        ((data[offset + 3] ?? 0) << 24)) >>>
        0);
}
export function unzip(data) {
    if (data.length < 22)
        throw new Error('ZIP_TOO_SHORT');
    const minPos = Math.max(0, data.length - 22 - 65535);
    let eocd = -1;
    for (let pos = data.length - 22; pos >= minPos; pos -= 1) {
        if (readU32(data, pos) === EOCD_SIGNATURE) {
            eocd = pos;
            break;
        }
    }
    if (eocd < 0)
        throw new Error('ZIP_EOCD_MISSING');
    const totalEntries = readU16(data, eocd + 10);
    const centralSize = readU32(data, eocd + 12);
    const centralOffset = readU32(data, eocd + 16);
    if (totalEntries === 0xffff || centralSize === 0xffffffff || centralOffset === 0xffffffff) {
        throw new Error('ZIP64_UNSUPPORTED');
    }
    if (totalEntries > MAX_ENTRIES)
        throw new Error('ZIP_TOO_MANY_ENTRIES');
    if (centralOffset + centralSize > data.length)
        throw new Error('ZIP_BAD_CENTRAL');
    const entries = [];
    let cursor = centralOffset;
    let totalOut = 0;
    for (let i = 0; i < totalEntries; i += 1) {
        if (cursor + 46 > data.length || readU32(data, cursor) !== CENTRAL_SIGNATURE) {
            throw new Error('ZIP_BAD_ENTRY');
        }
        const flags = readU16(data, cursor + 8);
        const method = readU16(data, cursor + 10);
        const compressedSize = readU32(data, cursor + 20);
        const uncompressedSize = readU32(data, cursor + 24);
        const nameLen = readU16(data, cursor + 28);
        const extraLen = readU16(data, cursor + 30);
        const commentLen = readU16(data, cursor + 32);
        const localOffset = readU32(data, cursor + 42);
        if ((flags & 0x1) !== 0)
            throw new Error('ZIP_ENCRYPTED');
        const nameBytes = data.subarray(cursor + 46, cursor + 46 + nameLen);
        const name = decodeUtf8(nameBytes);
        cursor += 46 + nameLen + extraLen + commentLen;
        if (name.endsWith('/'))
            continue;
        if (uncompressedSize > MAX_TOTAL_UNCOMPRESSED)
            throw new Error('ZIP_ENTRY_TOO_LARGE');
        if (localOffset + 30 > data.length || readU32(data, localOffset) !== LOCAL_SIGNATURE) {
            throw new Error('ZIP_BAD_LOCAL');
        }
        const localNameLen = readU16(data, localOffset + 26);
        const localExtraLen = readU16(data, localOffset + 28);
        const dataStart = localOffset + 30 + localNameLen + localExtraLen;
        if (dataStart + compressedSize > data.length)
            throw new Error('ZIP_TRUNCATED');
        const compressed = data.subarray(dataStart, dataStart + compressedSize);
        let output;
        if (method === 0) {
            output = compressed.slice();
        }
        else if (method === 8) {
            output = inflateRaw(compressed, uncompressedSize > 0 ? uncompressedSize : 16 * 1024 * 1024);
        }
        else {
            throw new Error('ZIP_UNSUPPORTED_METHOD');
        }
        totalOut += output.length;
        if (totalOut > MAX_TOTAL_UNCOMPRESSED)
            throw new Error('ZIP_TOO_LARGE');
        entries.push({ name, data: output });
    }
    return entries;
}
