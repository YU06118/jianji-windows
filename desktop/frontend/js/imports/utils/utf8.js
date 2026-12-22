export function decodeUtf8(bytes) {
    const chunks = [];
    let chunk = '';
    for (let i = 0; i < bytes.length; i += 1) {
        const b = bytes[i] ?? 0;
        if (b < 0x80) {
            chunk += String.fromCharCode(b);
        }
        else if (b >= 0xc2 && b <= 0xdf && i + 1 < bytes.length) {
            const b1 = bytes[i + 1] ?? 0;
            if ((b1 & 0xc0) === 0x80) {
                chunk += String.fromCharCode(((b & 0x1f) << 6) | (b1 & 0x3f));
                i += 1;
                continue;
            }
            chunk += '\uFFFD';
        }
        else if (b >= 0xe0 && b <= 0xef && i + 2 < bytes.length) {
            const b1 = bytes[i + 1] ?? 0;
            const b2 = bytes[i + 2] ?? 0;
            if ((b1 & 0xc0) === 0x80 && (b2 & 0xc0) === 0x80) {
                chunk += String.fromCharCode(((b & 0x0f) << 12) | ((b1 & 0x3f) << 6) | (b2 & 0x3f));
                i += 2;
                continue;
            }
            chunk += '\uFFFD';
        }
        else if (b >= 0xf0 && b <= 0xf4 && i + 3 < bytes.length) {
            const b1 = bytes[i + 1] ?? 0;
            const b2 = bytes[i + 2] ?? 0;
            const b3 = bytes[i + 3] ?? 0;
            if ((b1 & 0xc0) === 0x80 && (b2 & 0xc0) === 0x80 && (b3 & 0xc0) === 0x80) {
                const cp = ((b & 0x07) << 18) | ((b1 & 0x3f) << 12) | ((b2 & 0x3f) << 6) | (b3 & 0x3f);
                if (cp <= 0x10ffff) {
                    const hi = cp - 0x10000;
                    chunk += String.fromCharCode(0xd800 + Math.floor(hi / 0x400), 0xdc00 + (hi % 0x400));
                    i += 3;
                    continue;
                }
            }
            chunk += '\uFFFD';
        }
        else if (b >= 0x80 && b <= 0xbf) {
            chunk += '\uFFFD';
        }
        else {
            chunk += '\uFFFD';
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
export function utf8ByteLength(text) {
    let bytes = 0;
    for (let i = 0; i < text.length; i += 1) {
        const code = text.charCodeAt(i);
        if (code < 0x80) {
            bytes += 1;
        }
        else if (code < 0x800) {
            bytes += 2;
        }
        else if (code >= 0xd800 && code <= 0xdbff && i + 1 < text.length) {
            const next = text.charCodeAt(i + 1);
            if (next >= 0xdc00 && next <= 0xdfff) {
                bytes += 4;
                i += 1;
            }
            else {
                bytes += 3;
            }
        }
        else {
            bytes += 3;
        }
    }
    return bytes;
}
