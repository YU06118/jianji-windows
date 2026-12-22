const MAX_BITS = 15;
const MAX_INFLATE_BYTES = 16 * 1024 * 1024;
class BitReader {
    constructor(data) {
        this.pos = 0;
        this.bitBuf = 0;
        this.bitCnt = 0;
        this.data = data;
    }
    readBit() {
        if (this.bitCnt === 0) {
            if (this.pos >= this.data.length)
                throw new Error('INFLATE_EOF');
            this.bitBuf = this.data[this.pos] ?? 0;
            this.pos += 1;
            this.bitCnt = 8;
        }
        const bit = this.bitBuf & 1;
        this.bitBuf >>>= 1;
        this.bitCnt -= 1;
        return bit;
    }
    readBits(count) {
        let value = 0;
        for (let i = 0; i < count; i += 1) {
            value |= this.readBit() << i;
        }
        return value;
    }
    alignToByte() {
        this.bitBuf = 0;
        this.bitCnt = 0;
    }
    readByte() {
        this.alignToByte();
        if (this.pos >= this.data.length)
            throw new Error('INFLATE_EOF');
        const value = this.data[this.pos] ?? 0;
        this.pos += 1;
        return value;
    }
    readUint16() {
        const lo = this.readByte();
        const hi = this.readByte();
        return lo | (hi << 8);
    }
    readBytes(length) {
        this.alignToByte();
        if (length < 0 || this.pos + length > this.data.length)
            throw new Error('INFLATE_EOF');
        const out = this.data.subarray(this.pos, this.pos + length);
        this.pos += length;
        return out;
    }
}
class OutputBuffer {
    constructor(initial, maxBytes) {
        this.len = 0;
        this.maxBytes = maxBytes;
        this.buf = new Uint8Array(Math.max(16, initial));
    }
    ensure(extra) {
        const need = this.len + extra;
        if (need > this.maxBytes)
            throw new Error('INFLATE_TOO_LARGE');
        if (need <= this.buf.length)
            return;
        let next = this.buf.length;
        while (next < need)
            next *= 2;
        if (next > this.maxBytes)
            next = this.maxBytes;
        const grown = new Uint8Array(next);
        grown.set(this.buf.subarray(0, this.len));
        this.buf = grown;
    }
    pushByte(value) {
        this.ensure(1);
        this.buf[this.len] = value & 0xff;
        this.len += 1;
    }
    pushBytes(bytes) {
        this.ensure(bytes.length);
        this.buf.set(bytes, this.len);
        this.len += bytes.length;
    }
    copyFrom(distance, length) {
        if (distance <= 0 || distance > this.len)
            throw new Error('INFLATE_BAD_DISTANCE');
        this.ensure(length);
        const start = this.len - distance;
        if (distance >= length) {
            this.buf.copyWithin(this.len, start, start + length);
            this.len += length;
            return;
        }
        for (let i = 0; i < length; i += 1) {
            this.buf[this.len] = this.buf[start + i] ?? 0;
            this.len += 1;
        }
    }
    finish() {
        return this.buf.slice(0, this.len);
    }
}
function buildTree(lengths) {
    const counts = new Uint16Array(MAX_BITS + 1);
    for (let i = 0; i < lengths.length; i += 1) {
        const len = lengths[i] ?? 0;
        if (len > MAX_BITS)
            throw new Error('INFLATE_BAD_CODE');
        counts[len] = (counts[len] ?? 0) + 1;
    }
    if ((counts[0] ?? 0) === lengths.length) {
        return { counts, symbols: new Uint16Array(0) };
    }
    let left = 1;
    for (let len = 1; len <= MAX_BITS; len += 1) {
        left <<= 1;
        left -= counts[len] ?? 0;
        if (left < 0)
            throw new Error('INFLATE_OVERSUBSCRIBED');
    }
    const offsets = new Uint16Array(MAX_BITS + 1);
    let total = 0;
    for (let len = 1; len <= MAX_BITS; len += 1) {
        offsets[len] = total;
        total += counts[len] ?? 0;
    }
    const symbols = new Uint16Array(total);
    const cursor = offsets.slice();
    for (let sym = 0; sym < lengths.length; sym += 1) {
        const len = lengths[sym] ?? 0;
        if (len === 0)
            continue;
        const idx = cursor[len] ?? 0;
        symbols[idx] = sym;
        cursor[len] = idx + 1;
    }
    return { counts, symbols };
}
function decodeSymbol(reader, tree) {
    if (tree.symbols.length === 0)
        throw new Error('INFLATE_EMPTY_TREE');
    let code = 0;
    let first = 0;
    let index = 0;
    for (let len = 1; len <= MAX_BITS; len += 1) {
        code |= reader.readBit();
        const count = tree.counts[len] ?? 0;
        if (code - first < count) {
            return tree.symbols[index + (code - first)] ?? 0;
        }
        index += count;
        first += count;
        first <<= 1;
        code <<= 1;
    }
    throw new Error('INFLATE_BAD_CODE');
}
const LENGTH_BASE = [
    3, 4, 5, 6, 7, 8, 9, 10, 11, 13, 15, 17, 19, 23, 27, 31, 35, 43, 51, 59, 67, 83, 99, 115, 131,
    163, 195, 227, 258,
];
const LENGTH_EXTRA = [
    0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 2, 2, 2, 2, 3, 3, 3, 3, 4, 4, 4, 4, 5, 5, 5, 5, 0,
];
const DIST_BASE = [
    1, 2, 3, 4, 5, 7, 9, 13, 17, 25, 33, 49, 65, 97, 129, 193, 257, 385, 513, 769, 1025, 1537, 2049,
    3073, 4097, 6145, 8193, 12289, 16385, 24577,
];
const DIST_EXTRA = [
    0, 0, 0, 0, 1, 1, 2, 2, 3, 3, 4, 4, 5, 5, 6, 6, 7, 7, 8, 8, 9, 9, 10, 10, 11, 11, 12, 12, 13, 13,
];
const CODE_LENGTH_ORDER = [16, 17, 18, 0, 8, 7, 9, 6, 10, 5, 11, 4, 12, 3, 13, 2, 14, 1, 15];
let fixedLitTree = null;
let fixedDistTree = null;
function getFixedTrees() {
    if (!fixedLitTree) {
        const litLengths = new Uint8Array(288);
        for (let i = 0; i <= 143; i += 1)
            litLengths[i] = 8;
        for (let i = 144; i <= 255; i += 1)
            litLengths[i] = 9;
        for (let i = 256; i <= 279; i += 1)
            litLengths[i] = 7;
        for (let i = 280; i <= 287; i += 1)
            litLengths[i] = 8;
        fixedLitTree = buildTree(litLengths);
    }
    if (!fixedDistTree) {
        const distLengths = new Uint8Array(32);
        distLengths.fill(5);
        fixedDistTree = buildTree(distLengths);
    }
    return { lit: fixedLitTree, dist: fixedDistTree };
}
function readDynamicTrees(reader) {
    const hlit = reader.readBits(5) + 257;
    const hdist = reader.readBits(5) + 1;
    const hclen = reader.readBits(4) + 4;
    if (hlit > 286 || hdist > 30)
        throw new Error('INFLATE_BAD_COUNTS');
    const codeLengths = new Uint8Array(19);
    for (let i = 0; i < hclen; i += 1) {
        codeLengths[CODE_LENGTH_ORDER[i] ?? 0] = reader.readBits(3);
    }
    const codeTree = buildTree(codeLengths);
    const lengths = new Uint8Array(hlit + hdist);
    let index = 0;
    while (index < lengths.length) {
        const sym = decodeSymbol(reader, codeTree);
        if (sym < 16) {
            lengths[index] = sym;
            index += 1;
        }
        else if (sym === 16) {
            if (index === 0)
                throw new Error('INFLATE_BAD_REPEAT');
            const repeat = reader.readBits(2) + 3;
            const prev = lengths[index - 1] ?? 0;
            if (index + repeat > lengths.length)
                throw new Error('INFLATE_BAD_REPEAT');
            for (let i = 0; i < repeat; i += 1)
                lengths[index + i] = prev;
            index += repeat;
        }
        else if (sym === 17) {
            const repeat = reader.readBits(3) + 3;
            if (index + repeat > lengths.length)
                throw new Error('INFLATE_BAD_REPEAT');
            index += repeat;
        }
        else if (sym === 18) {
            const repeat = reader.readBits(7) + 11;
            if (index + repeat > lengths.length)
                throw new Error('INFLATE_BAD_REPEAT');
            index += repeat;
        }
        else {
            throw new Error('INFLATE_BAD_CODE_LENGTH');
        }
    }
    return {
        lit: buildTree(lengths.subarray(0, hlit)),
        dist: buildTree(lengths.subarray(hlit)),
    };
}
function inflateBlock(reader, output, litTree, distTree) {
    for (;;) {
        const sym = decodeSymbol(reader, litTree);
        if (sym < 256) {
            output.pushByte(sym);
            continue;
        }
        if (sym === 256)
            return;
        const lenIndex = sym - 257;
        if (lenIndex < 0 || lenIndex >= LENGTH_BASE.length)
            throw new Error('INFLATE_BAD_LENGTH');
        const length = (LENGTH_BASE[lenIndex] ?? 0) + reader.readBits(LENGTH_EXTRA[lenIndex] ?? 0);
        const distSym = decodeSymbol(reader, distTree);
        if (distSym < 0 || distSym >= DIST_BASE.length)
            throw new Error('INFLATE_BAD_DISTANCE');
        const distance = (DIST_BASE[distSym] ?? 0) + reader.readBits(DIST_EXTRA[distSym] ?? 0);
        output.copyFrom(distance, length);
    }
}
export function inflateRaw(data, maxBytes = MAX_INFLATE_BYTES) {
    if (data.length === 0)
        throw new Error('INFLATE_EOF');
    const reader = new BitReader(data);
    const output = new OutputBuffer(Math.min(Math.max(1024, data.length * 2), maxBytes), maxBytes);
    let final = 0;
    while (final === 0) {
        final = reader.readBit();
        const type = reader.readBits(2);
        if (type === 0) {
            const len = reader.readUint16();
            const nlen = reader.readUint16();
            if ((len ^ 0xffff) !== nlen)
                throw new Error('INFLATE_BAD_STORED');
            output.pushBytes(reader.readBytes(len));
        }
        else if (type === 1) {
            const fixed = getFixedTrees();
            inflateBlock(reader, output, fixed.lit, fixed.dist);
        }
        else if (type === 2) {
            const dynamic = readDynamicTrees(reader);
            inflateBlock(reader, output, dynamic.lit, dynamic.dist);
        }
        else {
            throw new Error('INFLATE_BAD_BLOCK');
        }
    }
    return output.finish();
}
function adler32(data) {
    let a = 1;
    let b = 0;
    const MOD = 65521;
    for (let i = 0; i < data.length; i += 1) {
        a = (a + (data[i] ?? 0)) % MOD;
        b = (b + a) % MOD;
    }
    return ((b << 16) | a) >>> 0;
}
export function inflateZlib(data, maxBytes = MAX_INFLATE_BYTES) {
    if (data.length < 6)
        throw new Error('INFLATE_EOF');
    const cmf = data[0] ?? 0;
    const flg = data[1] ?? 0;
    if ((cmf & 0x0f) !== 8)
        throw new Error('INFLATE_BAD_METHOD');
    if (((cmf << 8) | flg) % 31 !== 0)
        throw new Error('INFLATE_BAD_HEADER');
    if ((flg & 0x20) !== 0)
        throw new Error('INFLATE_DICT_UNSUPPORTED');
    const body = data.subarray(2, data.length - 4);
    const out = inflateRaw(body, maxBytes);
    const expected = (((data[data.length - 4] ?? 0) << 24) |
        ((data[data.length - 3] ?? 0) << 16) |
        ((data[data.length - 2] ?? 0) << 8) |
        (data[data.length - 1] ?? 0)) >>>
        0;
    if (adler32(out) !== expected)
        throw new Error('INFLATE_BAD_CHECKSUM');
    return out;
}
