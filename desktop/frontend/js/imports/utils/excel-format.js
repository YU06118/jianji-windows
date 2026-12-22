export const BUILTIN_DATE_FORMATS = new Set([
    14, 15, 16, 17, 18, 19, 20, 21, 22, 27, 28, 29, 30, 31, 32, 33, 34, 35, 36, 45, 46, 47, 50, 51,
    52, 53, 54, 55, 56, 57, 58,
]);
export function isDateFormatCode(code) {
    const cleaned = code
        .replace(/"[^"]*"/g, '')
        .replace(/\[[^\]]*\]/g, '')
        .replace(/\\./g, '');
    return /[ymdhs]/i.test(cleaned);
}
export function isCurrencyFormatCode(code) {
    return /[¥￥$]|元|RMB|CNY/i.test(code) || /\d\.00/.test(code);
}
export function pad2(value) {
    return String(value).padStart(2, '0');
}
export function excelSerialToDate(serial, date1904) {
    if (!Number.isFinite(serial) || serial <= 0)
        return null;
    let days = Math.floor(serial);
    const fraction = serial - days;
    let seconds = Math.round(fraction * 86400);
    if (seconds >= 86400) {
        seconds -= 86400;
        days += 1;
    }
    const epochMs = date1904
        ? Date.UTC(1904, 0, 1)
        : days < 60
            ? Date.UTC(1899, 11, 31)
            : Date.UTC(1899, 11, 30);
    const date = new Date(epochMs + days * 86400000);
    if (Number.isNaN(date.getTime()))
        return null;
    const year = date.getUTCFullYear();
    if (year < 1900 || year > 2200)
        return null;
    const hour = Math.floor(seconds / 3600);
    const minute = Math.floor((seconds % 3600) / 60);
    const second = seconds % 60;
    return `${year}-${pad2(date.getUTCMonth() + 1)}-${pad2(date.getUTCDate())} ${pad2(hour)}:${pad2(minute)}:${pad2(second)}`;
}
export function formatNumericValue(raw, isCurrency) {
    const text = raw.trim();
    if (text === '')
        return '';
    const scientific = /^[+-]?\d+(?:\.\d+)?[eE]([+-]?\d+)$/.exec(text);
    if (scientific && Number(scientific[1]) >= 15) {
        return text.replace(/^\+/, '');
    }
    const decimals = text.includes('.') && !/e/i.test(text) ? (text.split('.')[1]?.length ?? 0) : 0;
    if (isCurrency || decimals > 2 || /e/i.test(text)) {
        const num = Number(text);
        if (!Number.isFinite(num))
            return text;
        const fixed = num.toFixed(2);
        return fixed === '-0.00' ? '0.00' : fixed;
    }
    return text.replace(/^\+/, '');
}
export function formatExcelNumberCell(value, isDate, isCurrency, date1904) {
    if (isDate) {
        const formatted = excelSerialToDate(value, date1904);
        if (formatted)
            return formatted;
    }
    return formatNumericValue(String(value), isCurrency);
}
