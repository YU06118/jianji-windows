import { inflateRaw } from './inflate.js';
import { GBK_TABLE_DEFLATE_BASE64 } from './gbk-table.js';
let tableCache = null;
function base64ToBytes(input) {
    const lookup = new Uint8Array(128);
    lookup.fill(255);
    const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
    for (let i = 0; i < alphabet.length; i += 1)
        lookup[alphabet.charCodeAt(i)] = i;
    const out = new Uint8Array(Math.floor((input.length * 3) / 4));
    let pos = 0;
    let acc = 0;
    let bits = 0;
    for (let i = 0; i < input.length; i += 1) {
        const code = input.charCodeAt(i);
        if (code >= 128)
            continue;
        const value = lookup[code];
        if (value === undefined || value === 255)
            continue;
        acc = (acc << 6) | value;
        bits += 6;
        if (bits >= 8) {
            bits -= 8;
            out[pos] = (acc >> bits) & 0xff;
            pos += 1;
        }
    }
    return out.subarray(0, pos);
}
function loadGbkTable() {
    if (tableCache !== null)
        return tableCache;
    const raw = inflateRaw(base64ToBytes(GBK_TABLE_DEFLATE_BASE64), 64 * 1024);
    const chunks = [];
    let chunk = '';
    for (let i = 0; i + 1 < raw.length; i += 2) {
        chunk += String.fromCharCode((raw[i] ?? 0) | ((raw[i + 1] ?? 0) << 8));
        if (chunk.length >= 4096) {
            chunks.push(chunk);
            chunk = '';
        }
    }
    if (chunk.length > 0)
        chunks.push(chunk);
    tableCache = chunks.join('');
    return tableCache;
}
export function decodeGbkBytes(bytes) {
    let table;
    try {
        table = loadGbkTable();
    }
    catch {
        return null;
    }
    const chunks = [];
    let chunk = '';
    for (let i = 0; i < bytes.length; i += 1) {
        const first = bytes[i] ?? 0;
        if (first < 0x80) {
            chunk += String.fromCharCode(first);
        }
        else if (first === 0x80) {
            chunk += '\u20AC';
        }
        else if (first >= 0x81 && first <= 0xfe) {
            if (i + 1 >= bytes.length)
                return null;
            const second = bytes[i + 1] ?? 0;
            if (second < 0x40 || second === 0x7f || second > 0xfe)
                return null;
            const index = (first - 0x81) * 190 + (second < 0x7f ? second - 0x40 : second - 0x41);
            const ch = table.charAt(index);
            if (!ch)
                return null;
            chunk += ch;
            i += 1;
        }
        else {
            return null;
        }
        if (chunk.length >= 8192) {
            chunks.push(chunk);
            chunk = '';
        }
    }
    if (chunk.length > 0)
        chunks.push(chunk);
    return chunks.join('');
}
