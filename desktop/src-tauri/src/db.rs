// db.rs —— SQLite 数据层（v3 备份契约：金额整数分、日期 YYYY-MM-DD、isDeleted 墓碑）
// 迁移用 PRAGMA user_version 做一次性守卫；迁移前备份 jianji.db，失败不覆盖旧表。
use rusqlite::{params, Connection, Result as SqlResult};
use serde::{Deserialize, Serialize};
use std::fs;
use std::path::PathBuf;

#[derive(Debug, Serialize, Deserialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct Record {
    pub id: String,
    pub kind: String, // expense | income（kind 避免与 Rust 关键字 type 冲突）
    pub amount: i64,  // 金额（分，整数）
    pub cat: String,
    pub note: String,
    pub date: String, // YYYY-MM-DD
    pub ts: i64,      // 毫秒时间戳
    pub image: String,
    pub deleted: i32, // 0/1 软删除 → 回收站
    pub tags: String, // JSON 字符串数组
    pub created_at_ms: i64,
    pub updated_at_ms: i64,
}

#[derive(Debug, Serialize, Deserialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct Category {
    pub id: String,
    pub name: String,
    pub kind: String,
    pub icon: String,
    pub color: String,
    pub custom: i32, // 1 = 自定义，0 = 预设（builtIn）
    pub parent_id: Option<String>,
    pub sort_order: i32,
    pub is_deleted: i32,
    pub created_at: String,
    pub updated_at: String,
}

#[derive(Debug, Serialize, Deserialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct Budget {
    pub id: String,
    pub month: String, // YYYY-MM
    pub account_id: Option<String>, // null = 当月总预算
    pub amount: i64,
    pub is_deleted: i32,
    pub created_at: String,
    pub updated_at: String,
    pub created_at_ms: i64,
    pub updated_at_ms: i64,
}

#[derive(Debug, Serialize, Deserialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct RecurringRule {
    pub id: String,
    pub kind: String,
    pub account_id: String,
    pub amount: i64,
    pub note: String,
    pub day_of_month: i32, // 1–31，小月按月末
    pub start_month: String,
    pub end_month: Option<String>,
    pub enabled: i32,
    pub is_deleted: i32,
    pub created_at: String,
    pub updated_at: String,
    pub created_at_ms: i64,
    pub updated_at_ms: i64,
}

pub fn db_path(appdata: &PathBuf) -> PathBuf {
    appdata.join("jianji.db")
}
pub fn images_dir(appdata: &PathBuf) -> PathBuf {
    appdata.join("images")
}

fn table_exists(conn: &Connection, name: &str) -> SqlResult<bool> {
    let v: i64 = conn.query_row(
        "SELECT COUNT(*) FROM sqlite_master WHERE type='table' AND name=?1",
        params![name],
        |r| r.get(0),
    )?;
    Ok(v > 0)
}

fn column_exists(conn: &Connection, table: &str, col: &str) -> SqlResult<bool> {
    let mut stmt = conn.prepare(&format!("PRAGMA table_info({})", table))?;
    let rows = stmt.query_map([], |r| Ok(r.get::<_, String>(1)?))?;
    for row in rows {
        if row? == col {
            return Ok(true);
        }
    }
    Ok(false)
}

fn add_column(conn: &Connection, table: &str, col: &str, ddl: &str) -> SqlResult<()> {
    if !column_exists(conn, table, col)? {
        conn.execute_batch(&format!("ALTER TABLE {} ADD COLUMN {}", table, ddl))?;
    }
    Ok(())
}

/// 旧 settings KV 里的预算（ledger_settings_v1.budget，total/cats 为元）迁移为本月 budgets 行。
fn migrate_settings_budget(conn: &Connection) -> SqlResult<()> {
    let raw: Option<String> = match conn.query_row(
        "SELECT value FROM settings WHERE key='ledger_settings_v1'",
        [],
        |r| r.get(0),
    ) {
        Ok(v) => Some(v),
        Err(rusqlite::Error::QueryReturnedNoRows) => None,
        Err(e) => return Err(e),
    };
    let Some(raw) = raw else { return Ok(()) };
    let val: serde_json::Value = match serde_json::from_str(&raw) {
        Ok(v) => v,
        Err(_) => return Ok(()),
    };
    let budget = match val.get("budget") {
        Some(b) if b.is_object() => b.clone(),
        _ => return Ok(()),
    };
    let now = chrono::Local::now();
    let month = now.format("%Y-%m").to_string();
    let now_iso = now.to_rfc3339();
    let now_ms = now.timestamp_millis();
    let mut seq = 0;
    let mut insert = |account_id: Option<String>, amount_yuan: f64| -> SqlResult<()> {
        let cents = (amount_yuan * 100.0).round() as i64;
        if cents <= 0 {
            return Ok(());
        }
        seq += 1;
        let id = format!("bud-mig-{}-{}", month, seq);
        conn.execute(
            "INSERT INTO budgets(id,month,account_id,amount,is_deleted,created_at,updated_at,created_at_ms,updated_at_ms)
             VALUES(?1,?2,?3,?4,0,?5,?6,?7,?8)",
            params![id, month, account_id, cents, now_iso, now_iso, now_ms, now_ms],
        )?;
        Ok(())
    };
    if let Some(total) = budget.get("total").and_then(|t| t.as_f64()) {
        insert(None, total)?;
    }
    if let Some(cats) = budget.get("cats").and_then(|c| c.as_object()) {
        for (key, amount) in cats {
            if let Some(yuan) = amount.as_f64() {
                insert(Some(key.clone()), yuan)?;
            }
        }
    }
    Ok(())
}

pub fn init(conn: &Connection, appdata: &PathBuf) -> SqlResult<()> {
    let version: i32 = conn.query_row("PRAGMA user_version", [], |r| r.get(0))?;

    // 基础表（旧结构）
    conn.execute_batch(
        "CREATE TABLE IF NOT EXISTS records (
           id TEXT PRIMARY KEY, kind TEXT NOT NULL, amount INTEGER NOT NULL,
           cat TEXT NOT NULL, note TEXT NOT NULL DEFAULT '', date TEXT NOT NULL,
           ts INTEGER NOT NULL, image TEXT NOT NULL DEFAULT '', deleted INTEGER NOT NULL DEFAULT 0
         );
         CREATE INDEX IF NOT EXISTS idx_records_date ON records(date);
         CREATE INDEX IF NOT EXISTS idx_records_deleted ON records(deleted);
         CREATE TABLE IF NOT EXISTS categories (
           id TEXT PRIMARY KEY, name TEXT NOT NULL, kind TEXT NOT NULL,
           icon TEXT NOT NULL, color TEXT NOT NULL, custom INTEGER NOT NULL DEFAULT 0
         );
         CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);",
    )?;

    if version == 0 {
        // 迁移前备份数据库文件，失败不覆盖旧表
        let db_path = db_path(appdata);
        if let Ok(meta) = fs::metadata(&db_path) {
            if meta.len() > 0 {
                let backup = appdata.join(format!("jianji.db.bak-{}", chrono::Local::now().format("%Y%m%d-%H%M%S")));
                let _ = fs::copy(&db_path, &backup);
            }
        }

        // records 补 v3 字段
        add_column(conn, "records", "tags", "tags TEXT NOT NULL DEFAULT '[]'")?;
        add_column(conn, "records", "created_at_ms", "created_at_ms INTEGER NOT NULL DEFAULT 0")?;
        add_column(conn, "records", "updated_at_ms", "updated_at_ms INTEGER NOT NULL DEFAULT 0")?;
        conn.execute("UPDATE records SET created_at_ms=ts, updated_at_ms=ts WHERE created_at_ms=0", [])?;

        // categories 补 v3 字段
        add_column(conn, "categories", "parent_id", "parent_id TEXT")?;
        add_column(conn, "categories", "sort_order", "sort_order INTEGER NOT NULL DEFAULT 0")?;
        add_column(conn, "categories", "is_deleted", "is_deleted INTEGER NOT NULL DEFAULT 0")?;
        add_column(conn, "categories", "created_at", "created_at TEXT NOT NULL DEFAULT ''")?;
        add_column(conn, "categories", "updated_at", "updated_at TEXT NOT NULL DEFAULT ''")?;

        // 旧 recurring（到期提醒，只提醒不生账）改名保留，另建 recurring_rules
        if table_exists(conn, "recurring")? && !table_exists(conn, "recurring_reminders")? {
            conn.execute_batch("ALTER TABLE recurring RENAME TO recurring_reminders")?;
        }

        conn.execute_batch(
            "CREATE TABLE IF NOT EXISTS budgets (
               id TEXT PRIMARY KEY, month TEXT NOT NULL, account_id TEXT,
               amount INTEGER NOT NULL, is_deleted INTEGER NOT NULL DEFAULT 0,
               created_at TEXT NOT NULL, updated_at TEXT NOT NULL,
               created_at_ms INTEGER NOT NULL, updated_at_ms INTEGER NOT NULL
             );
             CREATE INDEX IF NOT EXISTS idx_budgets_month ON budgets(month);
             CREATE TABLE IF NOT EXISTS recurring_rules (
               id TEXT PRIMARY KEY, kind TEXT NOT NULL, account_id TEXT NOT NULL,
               amount INTEGER NOT NULL, note TEXT NOT NULL DEFAULT '', day_of_month INTEGER NOT NULL,
               start_month TEXT NOT NULL, end_month TEXT, enabled INTEGER NOT NULL DEFAULT 1,
               is_deleted INTEGER NOT NULL DEFAULT 0,
               created_at TEXT NOT NULL, updated_at TEXT NOT NULL,
               created_at_ms INTEGER NOT NULL, updated_at_ms INTEGER NOT NULL
             );",
        )?;

        migrate_settings_budget(conn)?;
        conn.execute("PRAGMA user_version = 1", [])?;
    }

    // 预设分类（首次初始化写入；预设 builtIn=0 不可删）
    let count: i64 = conn.query_row("SELECT COUNT(*) FROM categories", [], |r| r.get(0))?;
    if count == 0 {
        let presets: Vec<(&str, &str, &str, &str, &str)> = vec![
            ("food", "餐饮", "expense", "🍜", "#E8836A"),
            ("grocery", "买菜", "expense", "🥬", "#6FAE5F"),
            ("kid", "孩子", "expense", "🧸", "#E9A23B"),
            ("daily", "日用", "expense", "🧴", "#4FB3A5"),
            ("clothing", "服饰", "expense", "👗", "#E5759B"),
            ("home", "家庭", "expense", "🏠", "#8E7CD1"),
            ("social", "人情", "expense", "🧧", "#D9736E"),
            ("transport", "交通", "expense", "🚗", "#5B9FE0"),
            ("medical", "医疗", "expense", "💊", "#3FB0C4"),
            ("fun", "娱乐", "expense", "🎬", "#A96FC4"),
            ("study", "学习", "expense", "📚", "#6C7CC9"),
            ("other", "其他", "expense", "📦", "#A79DA2"),
            ("salary", "工资", "income", "💰", "#4CBFA3"),
            ("bonus", "奖金", "income", "🎁", "#E9A23B"),
            ("redpack", "红包", "income", "🧧", "#D9736E"),
            ("invest", "利息", "income", "📈", "#5B9FE0"),
            ("other_in", "其他", "income", "📥", "#A79DA2"),
        ];
        for (id, name, kind, icon, color) in presets {
            conn.execute(
                "INSERT INTO categories(id,name,kind,icon,color,custom,parent_id,sort_order,is_deleted,created_at,updated_at)
                 VALUES(?1,?2,?3,?4,?5,0,NULL,0,0,'','')",
                params![id, name, kind, icon, color],
            )?;
        }
    }
    Ok(())
}

pub fn list_records(conn: &Connection, include_deleted: i32) -> SqlResult<Vec<Record>> {
    let sql = if include_deleted != 0 {
        "SELECT id,kind,amount,cat,note,date,ts,image,deleted,tags,created_at_ms,updated_at_ms
         FROM records ORDER BY ts DESC"
    } else {
        "SELECT id,kind,amount,cat,note,date,ts,image,deleted,tags,created_at_ms,updated_at_ms
         FROM records WHERE deleted=0 ORDER BY ts DESC"
    };
    let mut stmt = conn.prepare(sql)?;
    let rows = stmt.query_map([], |r| {
        Ok(Record {
            id: r.get(0)?, kind: r.get(1)?, amount: r.get(2)?, cat: r.get(3)?,
            note: r.get(4)?, date: r.get(5)?, ts: r.get(6)?, image: r.get(7)?,
            deleted: r.get(8)?, tags: r.get(9)?, created_at_ms: r.get(10)?, updated_at_ms: r.get(11)?,
        })
    })?;
    let mut out = Vec::new();
    for row in rows {
        out.push(row?);
    }
    Ok(out)
}

pub fn upsert_record(conn: &Connection, r: &Record) -> SqlResult<()> {
    conn.execute(
        "INSERT INTO records(id,kind,amount,cat,note,date,ts,image,deleted,tags,created_at_ms,updated_at_ms)
         VALUES(?1,?2,?3,?4,?5,?6,?7,?8,?9,?10,?11,?12)
         ON CONFLICT(id) DO UPDATE SET kind=excluded.kind,amount=excluded.amount,cat=excluded.cat,
           note=excluded.note,date=excluded.date,ts=excluded.ts,image=excluded.image,deleted=excluded.deleted,
           tags=excluded.tags,created_at_ms=excluded.created_at_ms,updated_at_ms=excluded.updated_at_ms",
        params![
            r.id, r.kind, r.amount, r.cat, r.note, r.date, r.ts, r.image, r.deleted,
            r.tags, r.created_at_ms, r.updated_at_ms
        ],
    )?;
    Ok(())
}

pub fn set_deleted(conn: &Connection, id: &str, deleted: i32) -> SqlResult<()> {
    conn.execute("UPDATE records SET deleted=?1, updated_at_ms=?2 WHERE id=?3",
        params![deleted, chrono::Local::now().timestamp_millis(), id])?;
    Ok(())
}

pub fn list_categories(conn: &Connection) -> SqlResult<Vec<Category>> {
    let mut stmt = conn.prepare(
        "SELECT id,name,kind,icon,color,custom,parent_id,sort_order,is_deleted,created_at,updated_at
         FROM categories ORDER BY kind,custom,sort_order,id")?;
    let rows = stmt.query_map([], |r| {
        Ok(Category {
            id: r.get(0)?, name: r.get(1)?, kind: r.get(2)?, icon: r.get(3)?, color: r.get(4)?,
            custom: r.get(5)?, parent_id: r.get(6)?, sort_order: r.get(7)?, is_deleted: r.get(8)?,
            created_at: r.get(9)?, updated_at: r.get(10)?,
        })
    })?;
    let mut out = Vec::new();
    for row in rows {
        out.push(row?);
    }
    Ok(out)
}

pub fn upsert_category(conn: &Connection, c: &Category) -> SqlResult<()> {
    conn.execute(
        "INSERT INTO categories(id,name,kind,icon,color,custom,parent_id,sort_order,is_deleted,created_at,updated_at)
         VALUES(?1,?2,?3,?4,?5,?6,?7,?8,?9,?10,?11)
         ON CONFLICT(id) DO UPDATE SET name=excluded.name,kind=excluded.kind,icon=excluded.icon,
           color=excluded.color,parent_id=excluded.parent_id,sort_order=excluded.sort_order,
           is_deleted=excluded.is_deleted,updated_at=excluded.updated_at",
        params![
            c.id, c.name, c.kind, c.icon, c.color, c.custom, c.parent_id, c.sort_order,
            c.is_deleted, c.created_at, c.updated_at
        ],
    )?;
    Ok(())
}

pub fn delete_category(conn: &Connection, id: &str) -> SqlResult<()> {
    // 预设（custom=0）不可删；仅删除自定义分类
    conn.execute("DELETE FROM categories WHERE id=?1 AND custom=1", params![id])?;
    Ok(())
}

pub fn get_setting(conn: &Connection, key: &str) -> SqlResult<Option<String>> {
    match conn.query_row("SELECT value FROM settings WHERE key=?1", params![key], |r| r.get::<_, String>(0)) {
        Ok(v) => Ok(Some(v)),
        Err(rusqlite::Error::QueryReturnedNoRows) => Ok(None),
        Err(e) => Err(e),
    }
}

pub fn set_setting(conn: &Connection, key: &str, value: &str) -> SqlResult<()> {
    conn.execute(
        "INSERT INTO settings(key,value) VALUES(?1,?2)
         ON CONFLICT(key) DO UPDATE SET value=excluded.value",
        params![key, value],
    )?;
    Ok(())
}

pub fn list_budgets(conn: &Connection) -> SqlResult<Vec<Budget>> {
    let mut stmt = conn.prepare(
        "SELECT id,month,account_id,amount,is_deleted,created_at,updated_at,created_at_ms,updated_at_ms
         FROM budgets ORDER BY month,id")?;
    let rows = stmt.query_map([], |r| {
        Ok(Budget {
            id: r.get(0)?, month: r.get(1)?, account_id: r.get(2)?, amount: r.get(3)?,
            is_deleted: r.get(4)?, created_at: r.get(5)?, updated_at: r.get(6)?,
            created_at_ms: r.get(7)?, updated_at_ms: r.get(8)?,
        })
    })?;
    let mut out = Vec::new();
    for row in rows {
        out.push(row?);
    }
    Ok(out)
}

pub fn upsert_budget(conn: &Connection, b: &Budget) -> SqlResult<()> {
    conn.execute(
        "INSERT INTO budgets(id,month,account_id,amount,is_deleted,created_at,updated_at,created_at_ms,updated_at_ms)
         VALUES(?1,?2,?3,?4,?5,?6,?7,?8,?9)
         ON CONFLICT(id) DO UPDATE SET month=excluded.month,account_id=excluded.account_id,
           amount=excluded.amount,is_deleted=excluded.is_deleted,updated_at=excluded.updated_at,
           updated_at_ms=excluded.updated_at_ms",
        params![
            b.id, b.month, b.account_id, b.amount, b.is_deleted, b.created_at, b.updated_at,
            b.created_at_ms, b.updated_at_ms
        ],
    )?;
    Ok(())
}

pub fn list_recurring(conn: &Connection) -> SqlResult<Vec<RecurringRule>> {
    let mut stmt = conn.prepare(
        "SELECT id,kind,account_id,amount,note,day_of_month,start_month,end_month,enabled,is_deleted,
                created_at,updated_at,created_at_ms,updated_at_ms
         FROM recurring_rules ORDER BY start_month,id")?;
    let rows = stmt.query_map([], |r| {
        Ok(RecurringRule {
            id: r.get(0)?, kind: r.get(1)?, account_id: r.get(2)?, amount: r.get(3)?,
            note: r.get(4)?, day_of_month: r.get(5)?, start_month: r.get(6)?, end_month: r.get(7)?,
            enabled: r.get(8)?, is_deleted: r.get(9)?, created_at: r.get(10)?, updated_at: r.get(11)?,
            created_at_ms: r.get(12)?, updated_at_ms: r.get(13)?,
        })
    })?;
    let mut out = Vec::new();
    for row in rows {
        out.push(row?);
    }
    Ok(out)
}

pub fn upsert_recurring(conn: &Connection, r: &RecurringRule) -> SqlResult<()> {
    conn.execute(
        "INSERT INTO recurring_rules(id,kind,account_id,amount,note,day_of_month,start_month,end_month,
                enabled,is_deleted,created_at,updated_at,created_at_ms,updated_at_ms)
         VALUES(?1,?2,?3,?4,?5,?6,?7,?8,?9,?10,?11,?12,?13,?14)
         ON CONFLICT(id) DO UPDATE SET kind=excluded.kind,account_id=excluded.account_id,
           amount=excluded.amount,note=excluded.note,day_of_month=excluded.day_of_month,
           start_month=excluded.start_month,end_month=excluded.end_month,enabled=excluded.enabled,
           is_deleted=excluded.is_deleted,updated_at=excluded.updated_at,updated_at_ms=excluded.updated_at_ms",
        params![
            r.id, r.kind, r.account_id, r.amount, r.note, r.day_of_month, r.start_month, r.end_month,
            r.enabled, r.is_deleted, r.created_at, r.updated_at, r.created_at_ms, r.updated_at_ms
        ],
    )?;
    Ok(())
}

/// 全量替换（导入 v3 备份）：事务内写记录/分类/预算/周期规则，失败整体回滚。
#[allow(clippy::too_many_arguments)]
pub fn replace_all(
    conn: &mut Connection,
    records: &[Record],
    categories: &[Category],
    budgets: &[Budget],
    recurring: &[RecurringRule],
) -> SqlResult<()> {
    let tx = conn.transaction()?;
    tx.execute("DELETE FROM records", [])?;
    for r in records {
        upsert_record(&tx, r)?;
    }
    if !categories.is_empty() {
        tx.execute("DELETE FROM categories WHERE custom=1", [])?;
        for c in categories.iter().filter(|c| c.custom == 1) {
            upsert_category(&tx, c)?;
        }
    }
    tx.execute("DELETE FROM budgets", [])?;
    for b in budgets {
        upsert_budget(&tx, b)?;
    }
    tx.execute("DELETE FROM recurring_rules", [])?;
    for r in recurring {
        upsert_recurring(&tx, r)?;
    }
    tx.commit()
}
