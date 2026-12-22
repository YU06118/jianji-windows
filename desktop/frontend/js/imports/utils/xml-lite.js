const NAMED_ENTITIES = {
    amp: '&',
    lt: '<',
    gt: '>',
    quot: '"',
    apos: "'",
    nbsp: '\u00A0',
};
export function decodeXmlEntities(text) {
    if (!text.includes('&'))
        return text;
    return text.replace(/&(#x[0-9a-fA-F]+|#\d+|[a-zA-Z]+);/g, (full, body) => {
        if (body.startsWith('#x') || body.startsWith('#X')) {
            const cp = Number.parseInt(body.slice(2), 16);
            return Number.isFinite(cp) && cp > 0 && cp <= 0x10ffff ? String.fromCodePoint(cp) : full;
        }
        if (body.startsWith('#')) {
            const cp = Number.parseInt(body.slice(1), 10);
            return Number.isFinite(cp) && cp > 0 && cp <= 0x10ffff ? String.fromCodePoint(cp) : full;
        }
        const named = NAMED_ENTITIES[body];
        return named === undefined ? full : named;
    });
}
export function stripXmlTags(raw) {
    return decodeXmlEntities(raw.replace(/<[^>]*>/g, ''));
}
export function collectXmlTexts(raw) {
    const parts = [];
    let cursor = 0;
    for (;;) {
        const start = raw.indexOf('<t', cursor);
        if (start < 0)
            break;
        const openEnd = raw.indexOf('>', start);
        if (openEnd < 0)
            break;
        const next = raw.charAt(start + 2);
        if (next !== '>' && next !== ' ' && next !== '\t' && next !== '\r' && next !== '\n') {
            cursor = start + 2;
            continue;
        }
        const close = raw.indexOf('</t>', openEnd + 1);
        if (close < 0)
            break;
        let content = raw.slice(openEnd + 1, close);
        if (content.startsWith('<![CDATA[') && content.endsWith(']]>')) {
            content = content.slice(9, -3);
        }
        else {
            content = decodeXmlEntities(content);
        }
        parts.push(content);
        cursor = close + 4;
    }
    return parts.join('');
}
