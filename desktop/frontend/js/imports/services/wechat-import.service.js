export const ErrorCode = {
    NO_FILE: 'NO_FILE',
    UNSUPPORTED_ZIP: 'UNSUPPORTED_ZIP',
    UNSUPPORTED_FILE_TYPE: 'UNSUPPORTED_FILE_TYPE',
    ENCODING_UNSUPPORTED: 'ENCODING_UNSUPPORTED',
    HEADER_UNRECOGNIZED: 'HEADER_UNRECOGNIZED',
    CONTENT_INCOMPLETE: 'CONTENT_INCOMPLETE',
    NO_IMPORTABLE_ROW: 'NO_IMPORTABLE_ROW',
    NO_VALID_ROW: 'NO_VALID_ROW',
    NO_ACCOUNTABLE_ROW: 'NO_ACCOUNTABLE_ROW',
    PARSE_ABORTED: 'PARSE_ABORTED',
    WRITE_FAILED: 'WRITE_FAILED',
    ROLLBACK_FAILED: 'ROLLBACK_FAILED',
    PDF_ENCRYPTED: 'PDF_ENCRYPTED',
    PDF_SCANNED: 'PDF_SCANNED',
    PDF_HEADER_UNRECOGNIZED: 'PDF_HEADER_UNRECOGNIZED',
    PDF_PARSE_FAILED: 'PDF_PARSE_FAILED',
    PDF_NO_ROWS: 'PDF_NO_ROWS',
    EXCEL_PARSE_FAILED: 'EXCEL_PARSE_FAILED',
    FILE_TOO_LARGE: 'FILE_TOO_LARGE',
    STORAGE_LIMIT: 'STORAGE_LIMIT',
};
export const FAILURE_COPY = {
    NO_FILE: '未选择文件',
    UNSUPPORTED_ZIP: '不支持压缩包，请先解压',
    UNSUPPORTED_FILE_TYPE: '不支持该文件类型',
    ENCODING_UNSUPPORTED: '文件编码不支持',
    HEADER_UNRECOGNIZED: '不像微信或支付宝账单，检查文件',
    CONTENT_INCOMPLETE: '内容不完整，请重新复制',
    NO_IMPORTABLE_ROW: '这批都已记过',
    NO_VALID_ROW: '有无法识别的交易行',
    NO_ACCOUNTABLE_ROW: '没有可入账的有效交易',
    PARSE_ABORTED: '解析中断，未写入任何数据',
    WRITE_FAILED: '写入失败，已回滚',
    ROLLBACK_FAILED: '回滚失败，请检查账本',
    PDF_ENCRYPTED: '加密 PDF 暂不支持',
    PDF_SCANNED: '扫描或图片 PDF 暂不支持',
    PDF_HEADER_UNRECOGNIZED: '仅支持微信交易明细证明',
    PDF_PARSE_FAILED: 'PDF 解析失败，请重试',
    PDF_NO_ROWS: '未找到可导入的交易',
    EXCEL_PARSE_FAILED: 'Excel 解析失败，请检查文件',
    FILE_TOO_LARGE: '文件过大，请分批导出',
    STORAGE_LIMIT: '本地账本空间不足，请先备份',
};
export const WECHAT_HEADER_TOKENS = [
    '交易时间',
    '交易类型',
    '交易对方',
    '商品',
    '收/支',
    '金额(元)',
    '支付方式',
    '当前状态',
    '交易单号',
    '商户单号',
    '备注',
];
export const HEADER_HIT_MIN = 3;
export const HEADER_REQUIRED_TOKENS = [
    '交易时间',
    '金额(元)',
    '当前状态',
    '交易单号',
];
export const NEUTRAL_DIRECTION_TOKENS = ['/', '-', '—', '', '不计收支'];
export const INCOME_TOKEN = '收入';
export const EXPENSE_TOKEN = '支出';
export const REFUND_FULL_TOKEN = '已全额退款';
export const REFUND_PARTIAL_TOKEN = '退款';
export const REFUND_AMOUNT_RE = /[¥￥]\s*([\d,]+(?:\.\d{1,2})?)/;
export const KNOWN_STATUS_TOKENS = [
    '支付成功',
    '充值完成',
    '已存入零钱',
    '已到账',
    '对方已收钱',
    '提现已到账',
    '已转账',
    '已收钱',
    '对方已退还',
];
export const DECLARED_TOTAL_RE = /共\s*(\d+)\s*笔记录/;
export const DECLARED_INCOME_RE = /收入[：:]\s*(\d+)\s*笔\s*([\d,]+(?:\.\d{1,2})?)?\s*元?/;
export const DECLARED_EXPENSE_RE = /支出[：:]\s*(\d+)\s*笔\s*([\d,]+(?:\.\d{1,2})?)?\s*元?/;
export const DECLARED_NEUTRAL_RE = /中性交易[：:]\s*(\d+)\s*笔\s*([\d,]+(?:\.\d{1,2})?)?\s*元?/;
export const DATE_TOKEN_RE = /\d{4}-\d{2}-\d{2}/g;
export const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
function stripZeroWidth(raw) {
    return raw
        .replace(/\u200B/g, '')
        .replace(/\u200C/g, '')
        .replace(/\u200D/g, '')
        .replace(/\uFEFF/g, '');
}
// 兜底必须是真实存在的预设分类（preset-2 购物）：未命中规则的交易多为一般商户消费，
// 语义上最接近；此前用的历史账号 ID 不在预设清单里，会归集成「未分类」。
export const FALLBACK_CATEGORY_ID = 'preset-2';
export const INCOME_FALLBACK_CATEGORY_ID = 'preset-6';
export const CATEGORY_RULES = [
    {
        id: 'preset-0',
        exact: ['餐饮'],
        contains: [
            '餐饮美食',
            '餐饮',
            '美食',
            '食堂',
            '餐厅',
            '餐馆',
            '饭店',
            '菜馆',
            '酒楼',
            '小吃',
            '快餐',
            '盒饭',
            '盖饭',
            '炒饭',
            '早餐',
            '午餐',
            '晚餐',
            '夜宵',
            '外卖',
            '零食',
            '食品',
            '面馆',
            '拉面',
            '牛肉面',
            '拌面',
            '米粉',
            '粉店',
            '肠粉',
            '螺蛳粉',
            '酸辣粉',
            '米线',
            '火锅',
            '烧烤',
            '烤肉',
            '麻辣烫',
            '炸鸡',
            '汉堡',
            '披萨',
            '奶茶',
            '茶饮',
            '咖啡',
            '烘焙',
            '面包',
            '蛋糕',
            '甜品',
            '饮品',
            '饮料',
            '水果',
            '美团外卖',
            '饿了么',
            '麦当劳',
            '肯德基',
            'kfc',
            '必胜客',
            '华莱士',
            '德克士',
            '汉堡王',
            '塔斯汀',
            '沙县',
            '老乡鸡',
            '真功夫',
            '星巴克',
            '瑞幸',
            '库迪',
            '蜜雪冰城',
            '喜茶',
            '奈雪',
            '霸王茶姬',
            '茶百道',
            '古茗',
            '沪上阿姨',
            '茶颜悦色',
            '海底捞',
            '呷哺',
            '老地方盐田肠粉',
        ],
    },
    {
        id: 'preset-1',
        exact: ['交通'],
        contains: [
            '交通出行',
            '交通',
            '出行',
            '打车',
            '网约车',
            '出租车',
            '滴滴',
            '花小猪',
            '高德打车',
            '曹操出行',
            't3出行',
            '首汽',
            '享道',
            '公交',
            '地铁',
            '轨道交通',
            '轻轨',
            '铁路',
            '12306',
            '火车',
            '高铁',
            '动车',
            '车票',
            '机票',
            '航空',
            '航班',
            '携程',
            '去哪儿',
            '飞猪',
            '同程',
            '哈啰',
            '青桔',
            '美团单车',
            '共享单车',
            '单车',
            '加油',
            '中石化',
            '中国石化',
            '中石油',
            '中国石油',
            '壳牌',
            '停车',
            '停车场',
            '停车费',
            '高速',
            'etc',
            '过路费',
            '过桥费',
            '租车',
            '充电桩',
            '特来电',
        ],
    },
    {
        id: 'preset-2',
        exact: ['购物'],
        contains: [
            '购物',
            '网购',
            '电商',
            '日用百货',
            '日用',
            '百货',
            '服饰',
            '女装',
            '男装',
            '鞋店',
            '运动鞋',
            '女鞋',
            '男鞋',
            '箱包',
            '包包',
            '皮具',
            '数码',
            '家电',
            '家居',
            '家具',
            '超市',
            '便利店',
            '商场',
            '商城',
            '广场',
            '专卖店',
            '旗舰店',
            '淘宝',
            '天猫',
            '京东',
            '拼多多',
            '唯品会',
            '得物',
            '闲鱼',
            '小红书',
            '抖音商城',
            '苏宁',
            '盒马',
            '美团优选',
            '永辉',
            '沃尔玛',
            '山姆',
            'costco',
            '华润万家',
            '大润发',
            '家乐福',
            '屈臣氏',
            '名创优品',
            '优衣库',
            '无印良品',
            'muji',
            'apple store',
            '华为',
            '小米之家',
            '荣耀',
            'oppo',
            'vivo',
            '可米机',
            '自动售货',
            '无人售货',
            '快递',
            '菜鸟',
            '顺丰',
        ],
    },
    {
        id: 'preset-3',
        exact: ['居住'],
        contains: [
            '居住',
            '住房',
            '住房物业',
            '房租',
            '租金',
            '租房',
            '水电',
            '水费',
            '电费',
            '燃气',
            '煤气',
            '天然气',
            '物业',
            '物业费',
            '宽带',
            '宽带费',
            '网费',
            '通讯',
            '通讯物流',
            '话费',
            '流量',
            '手机充值',
            '中国移动',
            '中国联通',
            '中国电信',
            '供暖',
            '暖气',
            '垃圾处理',
            '房贷',
            '装修',
            '家政',
            '维修',
            '开锁',
            '洗衣',
            '干洗',
            '生活缴费',
            '国家电网',
            '南方电网',
        ],
    },
    {
        id: 'preset-4',
        exact: ['娱乐'],
        contains: [
            '娱乐',
            '文化休闲',
            '休闲',
            '电影',
            '影城',
            '影院',
            '电影票',
            '猫眼',
            '淘票票',
            '游戏',
            'steam',
            'playstation',
            'psn',
            'xbox',
            'nintendo',
            'switch',
            '腾讯游戏',
            '网易游戏',
            '王者荣耀',
            '和平精英',
            '原神',
            '米哈游',
            '崩坏',
            '游戏充值',
            '悦充',
            'ktv',
            '酒吧',
            '音乐',
            '演唱会',
            'livehouse',
            '视频',
            '会员',
            '爱奇艺',
            '腾讯视频',
            '优酷',
            '哔哩哔哩',
            'bilibili',
            '网易云音乐',
            'qq音乐',
            'spotify',
            'netflix',
            '网吧',
            '网咖',
            '电竞',
            '桌游',
            '密室',
            '剧本杀',
            '乐园',
            '游乐园',
            '景区',
            '景点',
            '门票',
            '旅游',
            '旅行',
            '酒店',
            '民宿',
            '健身',
            '健身房',
            '运动',
            '游泳',
            '球馆',
            'entertainment',
        ],
    },
    {
        id: 'preset-5',
        exact: ['医疗'],
        contains: [
            '医疗健康',
            '医疗',
            '健康',
            '医院',
            '药店',
            '药房',
            '大药房',
            '诊所',
            '门诊',
            '挂号',
            '体检',
            '口腔',
            '牙科',
            '眼科',
            '卫生院',
            '社区医院',
            '医药',
            '买药',
            '医保',
            '疫苗',
            '住院',
            '手术',
            '保健',
        ],
    },
    {
        id: 'preset-6',
        exact: ['工资'],
        contains: [
            '工资',
            '薪资',
            '薪酬',
            '奖金',
            '绩效',
            '补贴',
            '津贴',
            '报销',
            '劳务',
            '兼职',
            '稿费',
            '奖学金',
        ],
    },
    {
        id: 'preset-7',
        exact: ['理财'],
        contains: [
            '金融理财',
            '理财',
            '基金',
            '股票',
            '证券',
            '债券',
            '理财通',
            '零钱通',
            '余额宝',
            '收益',
            '利息',
            '分红',
            '定期',
            '存款',
            '黄金',
            '贵金属',
        ],
    },
];
export const MAPPED_CATEGORY_IDS = Array.from(new Set([...CATEGORY_RULES.map((r) => r.id), FALLBACK_CATEGORY_ID, INCOME_FALLBACK_CATEGORY_ID]));
function scoreRule(rule, type, product, merchant) {
    let score = 0;
    for (const raw of rule.contains) {
        const word = raw.toLowerCase();
        if (merchant.includes(word))
            score += 2;
        if (product.includes(word))
            score += 1;
        if (type.includes(word))
            score += 3;
    }
    return score;
}
export function classify(transactionType, product, merchant, direction = 'expense') {
    const type = transactionType.trim().toLowerCase();
    for (const rule of CATEGORY_RULES) {
        if (rule.exact.some((word) => type === word.toLowerCase()))
            return rule.id;
    }
    const productText = product.trim().toLowerCase();
    const merchantText = merchant.trim().toLowerCase();
    let bestId = null;
    let bestScore = 0;
    for (const rule of CATEGORY_RULES) {
        const score = scoreRule(rule, type, productText, merchantText);
        if (score > bestScore) {
            bestScore = score;
            bestId = rule.id;
        }
    }
    if (bestId !== null)
        return bestId;
    return direction === 'income' ? INCOME_FALLBACK_CATEGORY_ID : FALLBACK_CATEGORY_ID;
}
export function splitCsvLine(input) {
    const text = input.charCodeAt(0) === 0xfeff ? input.slice(1) : input;
    const rows = [];
    let fields = [];
    let field = '';
    let state = 'start';
    let unclosed = false;
    const pushField = () => {
        fields.push(field);
        field = '';
        state = 'start';
    };
    const pushRow = () => {
        pushField();
        rows.push({
            fields,
            index: rows.length,
            ...(unclosed ? { error: 'UNCLOSED_QUOTE' } : {}),
        });
        fields = [];
        unclosed = false;
    };
    for (let i = 0; i < text.length; i += 1) {
        const ch = text[i];
        if (state === 'quoted') {
            if (ch === '"') {
                if (text[i + 1] === '"') {
                    field += '"';
                    i += 1;
                }
                else {
                    state = 'afterQuote';
                }
            }
            else {
                field += ch;
            }
            continue;
        }
        if (ch === ',') {
            pushField();
            continue;
        }
        if (ch === '\r' || ch === '\n') {
            if (ch === '\r' && text[i + 1] === '\n')
                i += 1;
            pushRow();
            continue;
        }
        if (ch === '"' && state === 'start') {
            state = 'quoted';
            continue;
        }
        if (ch === '"' && state === 'afterQuote') {
            field += '"';
            state = 'quoted';
            continue;
        }
        field += ch;
        state = 'plain';
    }
    if (state === 'quoted')
        unclosed = true;
    if (field.length > 0 || fields.length > 0 || state !== 'start' || unclosed)
        pushRow();
    return rows;
}
export function normalizeHeader(raw) {
    return raw
        .replace(/[\s\u00A0\u3000]/g, '')
        .replace(/（/g, '(')
        .replace(/）/g, ')');
}
export function normalizeMerchant(raw) {
    return stripZeroWidth(raw)
        .replace(/\u3000/g, ' ')
        .trim();
}
export function isLossyNumericTxnId(raw) {
    return /^\d+(?:\.\d+)?e[+-]?\d+$/i.test(raw.trim());
}
export function locateHeader(rows) {
    const tokens = new Set(WECHAT_HEADER_TOKENS.map(normalizeHeader));
    for (let i = 0; i < rows.length; i += 1) {
        const row = rows[i];
        if (row.error)
            continue;
        const line = row.fields.join(',');
        if (line.includes(':') || line.includes('：'))
            continue;
        let hits = 0;
        for (const field of row.fields) {
            if (tokens.has(normalizeHeader(field)))
                hits += 1;
        }
        if (hits >= HEADER_HIT_MIN)
            return i;
    }
    return -1;
}
export function parseAmountToCents(raw) {
    const s = raw
        .replace(/[¥￥]/g, '')
        .replace(/,/g, '')
        .replace(/[\s\u00A0\u3000]/g, '');
    if (!/^\d+(\.\d{1,2})?$/.test(s))
        return null;
    const dot = s.indexOf('.');
    const intPart = dot < 0 ? s : s.slice(0, dot);
    const fracPart = dot < 0 ? '' : s.slice(dot + 1);
    const centsText = intPart + fracPart.padEnd(2, '0');
    const cents = Number(centsText);
    return Number.isSafeInteger(cents) && cents >= 0 ? cents : null;
}
export function bucketKey(item) {
    return `${item.date}|${item.amountCentsOriginal}|${normalizeMerchant(item.merchant)}|${item.categoryId}`;
}
export function dedupe(input) {
    const accepted = [];
    const batchTxnIds = new Set();
    const seenInBatch = new Map();
    let skippedByTxnId = 0;
    let skippedByCount = 0;
    for (const candidate of input.candidates) {
        if (candidate.txnId) {
            if (input.existingTxnIds.has(candidate.txnId) || batchTxnIds.has(candidate.txnId)) {
                skippedByTxnId += 1;
                continue;
            }
            batchTxnIds.add(candidate.txnId);
            accepted.push(candidate);
            continue;
        }
        const key = bucketKey(candidate);
        const n = (seenInBatch.get(key) ?? 0) + 1;
        if (n <= (input.existingBuckets.get(key) ?? 0)) {
            skippedByCount += 1;
        }
        else {
            accepted.push(candidate);
        }
        seenInBatch.set(key, n);
    }
    return { accepted, skippedByTxnId, skippedByCount };
}
function readDeclaredFromLines(lines) {
    const declared = {};
    for (const line of lines) {
        const total = DECLARED_TOTAL_RE.exec(line);
        if (total)
            declared.total = Number(total[1]);
        const income = DECLARED_INCOME_RE.exec(line);
        if (income) {
            declared.income = Number(income[1]);
            if (income[2])
                declared.incomeAmount = parseAmountToCents(income[2]) ?? undefined;
        }
        const expense = DECLARED_EXPENSE_RE.exec(line);
        if (expense) {
            declared.expense = Number(expense[1]);
            if (expense[2])
                declared.expenseAmount = parseAmountToCents(expense[2]) ?? undefined;
        }
        const neutral = DECLARED_NEUTRAL_RE.exec(line);
        if (neutral) {
            declared.neutral = Number(neutral[1]);
            if (neutral[2])
                declared.neutralAmount = parseAmountToCents(neutral[2]) ?? undefined;
        }
    }
    return declared;
}
function readMonthRangeFromLines(lines) {
    for (const line of lines) {
        const matches = line.match(DATE_TOKEN_RE);
        if (matches && matches.length >= 2)
            return `${matches[0]} → ${matches[1]}`;
    }
    return undefined;
}
const EMPTY_PREVIEW = (code, fromPaste) => ({
    ok: false,
    code,
    rows: [],
    added: 0,
    skippedByTxnId: 0,
    skippedByCount: 0,
    neutral: 0,
    refundFull: 0,
    errorRows: 0,
    declared: {},
    selfChecked: false,
    differences: [],
    fromPaste,
});
function tableFromRows(rows, headerIndex, source) {
    const headerRow = rows[headerIndex];
    const headerFields = headerRow ? headerRow.fields.slice() : [];
    const dataRows = rows.slice(headerIndex + 1).map((row) => ({
        fields: row.fields.slice(),
        index: row.index,
        ...(row.error ? { error: row.error } : {}),
    }));
    return {
        headers: headerFields,
        rows: dataRows,
        prelude: rows.slice(0, headerIndex).map((row) => row.fields.join(' ')),
        source,
    };
}
function buildWechatPreviewInternal(table, input, strictStandard) {
    const fromPaste = input.fromPaste === true;
    try {
        const header = table.headers.map(normalizeHeader);
        const indexOf = (token) => header.indexOf(normalizeHeader(token));
        const iTime = indexOf('交易时间');
        const iType = indexOf('交易类型');
        const iParty = indexOf('交易对方');
        const iProduct = indexOf('商品');
        const iDirection = indexOf('收/支');
        const iAmount = indexOf('金额(元)');
        const iStatus = indexOf('当前状态');
        const iTxn = indexOf('交易单号');
        if (strictStandard) {
            if ([iTime, iType, iParty, iProduct, iAmount, iStatus, iTxn].some((i) => i < 0)) {
                return EMPTY_PREVIEW(ErrorCode.HEADER_UNRECOGNIZED, fromPaste);
            }
        }
        else if ([iTime, iParty, iDirection, iAmount].some((i) => i < 0)) {
            return EMPTY_PREVIEW(ErrorCode.HEADER_UNRECOGNIZED, fromPaste);
        }
        const declared = fromPaste ? {} : readDeclaredFromLines(table.prelude);
        const monthRange = fromPaste ? undefined : readMonthRangeFromLines(table.prelude);
        const candidates = [];
        let neutral = 0;
        let refundFull = 0;
        let errorRows = 0;
        const parsedCount = { income: 0, expense: 0, neutral: 0 };
        const parsedAmount = { income: 0, expense: 0, neutral: 0, refund: 0 };
        for (const row of table.rows) {
            if (row.error || row.fields.length !== header.length) {
                errorRows += 1;
                continue;
            }
            const fields = row.fields;
            if (fields.every((field) => field.trim() === ''))
                continue;
            const fieldAt = (index) => (index >= 0 ? (fields[index] ?? '') : '');
            const date = fieldAt(iTime).trim().slice(0, 10);
            if (!DATE_RE.test(date)) {
                errorRows += 1;
                continue;
            }
            const original = parseAmountToCents(fieldAt(iAmount));
            if (original === null) {
                errorRows += 1;
                continue;
            }
            const directionRaw = iDirection < 0 ? '' : fieldAt(iDirection).trim();
            const statusRaw = iStatus < 0 ? '' : fieldAt(iStatus).trim();
            const direction = directionRaw === INCOME_TOKEN
                ? 'income'
                : directionRaw === EXPENSE_TOKEN
                    ? 'expense'
                    : 'neutral';
            let writeAmount = original;
            if (statusRaw.includes(REFUND_FULL_TOKEN)) {
                refundFull += 1;
                parsedCount[direction] += 1;
                parsedAmount[direction] += original;
                parsedAmount.refund += original;
                continue;
            }
            if (statusRaw.includes(REFUND_PARTIAL_TOKEN)) {
                const match = REFUND_AMOUNT_RE.exec(statusRaw);
                if (!match) {
                    errorRows += 1;
                    continue;
                }
                const refundCents = parseAmountToCents(match[1]);
                if (refundCents === null) {
                    errorRows += 1;
                    continue;
                }
                writeAmount = original - refundCents;
                if (writeAmount <= 0) {
                    refundFull += 1;
                    parsedCount[direction] += 1;
                    parsedAmount[direction] += original;
                    parsedAmount.refund += original;
                    continue;
                }
            }
            else if (iStatus >= 0 &&
                !KNOWN_STATUS_TOKENS.includes(statusRaw) &&
                direction !== 'neutral') {
                errorRows += 1;
                continue;
            }
            if (direction === 'neutral') {
                neutral += 1;
                parsedCount.neutral += 1;
                parsedAmount.neutral += original;
                continue;
            }
            parsedCount[direction] += 1;
            parsedAmount[direction] += original;
            const rawTxnId = iTxn >= 0 ? fieldAt(iTxn).trim() : '';
            const txnId = rawTxnId && rawTxnId !== '/' && rawTxnId.trim().length > 0 && !isLossyNumericTxnId(rawTxnId)
                ? rawTxnId
                : undefined;
            const rawMerchant = fieldAt(iParty);
            const product = fieldAt(iProduct);
            const merchant = normalizeMerchant(rawMerchant && rawMerchant !== '/' ? rawMerchant : product);
            candidates.push({
                ...(txnId ? { txnId } : {}),
                date,
                amountCentsOriginal: original,
                amountInCents: writeAmount,
                merchant,
                categoryId: classify(fieldAt(iType), product, merchant, direction),
                direction,
                rawIndex: row.index,
            });
        }
        const deduped = dedupe({
            candidates,
            existingTxnIds: input.existingTxnIds,
            existingBuckets: input.existingBuckets,
        });
        const added = deduped.accepted.length;
        const differences = [];
        let selfChecked = true;
        if (!fromPaste && declared.total !== undefined) {
            const checks = [
                { key: 'income', label: 'income' },
                { key: 'expense', label: 'expense' },
                { key: 'neutral', label: 'neutral' },
            ];
            for (const check of checks) {
                const declaredCount = declared[check.key];
                const parsedN = parsedCount[check.key];
                const declaredAmount = declared[`${check.key}Amount`];
                const parsedM = parsedAmount[check.key];
                const mismatch = (declaredCount !== undefined && declaredCount !== parsedN) ||
                    (declaredAmount !== undefined && declaredAmount !== parsedM);
                if (mismatch) {
                    selfChecked = false;
                    differences.push({
                        category: check.label,
                        ...(declaredCount !== undefined ? { declaredCount } : {}),
                        parsedCount: parsedN,
                        ...(declaredAmount !== undefined ? { declaredAmount } : {}),
                        parsedAmount: parsedM,
                    });
                }
            }
            const declaredTotal = declared.income && declared.expense && declared.neutral
                ? declared.income + declared.expense + declared.neutral
                : undefined;
            if (declaredTotal !== undefined && declaredTotal !== declared.total) {
                selfChecked = false;
                differences.push({
                    category: 'total',
                    declaredCount: declared.total,
                    parsedCount: declaredTotal,
                });
            }
            if (refundFull > 0) {
                differences.push({
                    category: 'refund',
                    parsedCount: refundFull,
                    parsedAmount: parsedAmount.refund,
                });
            }
        }
        return {
            ok: true,
            rows: deduped.accepted,
            added,
            skippedByTxnId: deduped.skippedByTxnId,
            skippedByCount: deduped.skippedByCount,
            neutral,
            refundFull,
            errorRows,
            declared,
            ...(monthRange ? { monthRange } : {}),
            selfChecked,
            differences,
            fromPaste,
        };
    }
    catch {
        return EMPTY_PREVIEW(ErrorCode.PARSE_ABORTED, fromPaste);
    }
}
export function buildWechatPreviewFromTable(table, input) {
    return buildWechatPreviewInternal(table, input, false);
}
export function buildWechatPreviewFromRows(rows, input, source = 'csv') {
    const fromPaste = input.fromPaste === true;
    try {
        const headerIndex = locateHeader(rows);
        if (headerIndex < 0)
            return EMPTY_PREVIEW(ErrorCode.HEADER_UNRECOGNIZED, fromPaste);
        return buildWechatPreviewInternal(tableFromRows(rows, headerIndex, source), input, true);
    }
    catch {
        return EMPTY_PREVIEW(ErrorCode.PARSE_ABORTED, fromPaste);
    }
}
const FLEXIBLE_HEADER_EXCLUSIONS = [
    '交易号',
    '交易分类',
    '商品说明',
    '商品名称',
    '交易订单号',
    '商家订单号',
];
export function locateFlexibleWechatHeader(rows) {
    for (let i = 0; i < rows.length; i += 1) {
        const row = rows[i];
        if (!row || row.error)
            continue;
        const line = row.fields.join(',');
        if (line.includes(':') || line.includes('：'))
            continue;
        const normalized = row.fields.map(normalizeHeader);
        if (normalized.some((field) => FLEXIBLE_HEADER_EXCLUSIONS.includes(field)))
            continue;
        const has = (token) => normalized.includes(normalizeHeader(token));
        if (!has('交易时间') || !has('交易对方') || !has('收/支') || !has('金额(元)'))
            continue;
        if (has('交易单号') || has('交易类型') || has('当前状态') || has('商品'))
            return i;
    }
    return -1;
}
export function buildFlexibleWechatPreviewFromRows(rows, input, source = 'xlsx') {
    const fromPaste = input.fromPaste === true;
    try {
        const headerIndex = locateFlexibleWechatHeader(rows);
        if (headerIndex < 0)
            return EMPTY_PREVIEW(ErrorCode.HEADER_UNRECOGNIZED, fromPaste);
        return buildWechatPreviewInternal(tableFromRows(rows, headerIndex, source), input, false);
    }
    catch {
        return EMPTY_PREVIEW(ErrorCode.PARSE_ABORTED, fromPaste);
    }
}
export function buildPreview(input) {
    const fromPaste = input.fromPaste === true;
    try {
        const rows = splitCsvLine(input.text);
        const preview = buildWechatPreviewFromRows(rows, input, fromPaste ? 'paste' : 'csv');
        if (preview.ok || preview.code !== ErrorCode.HEADER_UNRECOGNIZED)
            return preview;
        const headerIndex = locateFlexibleWechatHeader(rows);
        if (headerIndex < 0)
            return preview;
        return buildWechatPreviewInternal(tableFromRows(rows, headerIndex, fromPaste ? 'paste' : 'csv'), input, false);
    }
    catch {
        return EMPTY_PREVIEW(ErrorCode.PARSE_ABORTED, fromPaste);
    }
}
export function applyWechatImport(input) {
    const backup = input.currentRecords.map((r) => ({ ...r }));
    const rowsToAdd = input.rows.map(input.makeRecord);
    if (input.guardRecords && !input.guardRecords([...backup, ...rowsToAdd])) {
        return { ok: false, code: ErrorCode.STORAGE_LIMIT, actualAdded: 0 };
    }
    try {
        input.saveRecords([...backup, ...rowsToAdd]);
        const after = input.readRecords();
        const actualAdded = after.length - backup.length;
        if (actualAdded !== input.expectedAdded)
            throw new Error('added mismatch');
        return { ok: true, actualAdded };
    }
    catch {
        try {
            input.saveRecords(backup);
        }
        catch {
            return { ok: false, code: ErrorCode.ROLLBACK_FAILED, actualAdded: 0 };
        }
        return { ok: false, code: ErrorCode.WRITE_FAILED, actualAdded: 0 };
    }
}
