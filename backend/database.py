# ============================================================
# 档案柜(SQLite)
# 药单 / 服药记录 / 留言 / 医嘱任务 / 健康指标 全部落库
# 跨设备真同步:子女手机录的药单,老人手机马上看得见
# ============================================================
import os
import secrets
import sqlite3
import threading
import time

_DB_PATH = os.path.join(os.path.dirname(os.path.abspath(__file__)), "xiangyin.db")
_lock = threading.Lock()


def _conn():
    conn = sqlite3.connect(_DB_PATH, check_same_thread=False)
    conn.row_factory = sqlite3.Row
    return conn


def _all(sql, params=()):
    with _lock, _conn() as c:
        return [dict(r) for r in c.execute(sql, params).fetchall()]


def _one(sql, params=()):
    with _lock, _conn() as c:
        row = c.execute(sql, params).fetchone()
        return dict(row) if row else None


def _exec(sql, params=()):
    with _lock, _conn() as c:
        cur = c.execute(sql, params)
        return cur.lastrowid


def init():
    """建表(每次启动都调用,不存在才建)"""
    with _lock, _conn() as c:
        # 老库升级:medins_task 补 materials / images 两列(第二阶段加,老表没有)
        for col in ("materials", "images"):
            try:
                c.execute(f"ALTER TABLE medins_task ADD COLUMN {col} TEXT DEFAULT '[]'")
            except Exception:
                pass  # 列已存在就跳过
        c.executescript(
            """
            CREATE TABLE IF NOT EXISTS family (
                id TEXT PRIMARY KEY,
                code TEXT UNIQUE NOT NULL,
                name TEXT NOT NULL,
                created_at REAL NOT NULL
            );
            CREATE TABLE IF NOT EXISTS reminder (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                family_id TEXT NOT NULL,
                name TEXT NOT NULL,
                time TEXT NOT NULL,
                dose TEXT DEFAULT '',
                note TEXT DEFAULT '',
                source TEXT DEFAULT 'manual',  -- manual / photo / instruction
                created_at REAL NOT NULL
            );
            CREATE TABLE IF NOT EXISTS record (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                family_id TEXT NOT NULL,
                reminder_id INTEGER,
                name TEXT NOT NULL,
                time TEXT NOT NULL,
                dose TEXT DEFAULT '',
                note TEXT DEFAULT '',
                date TEXT NOT NULL,
                ts REAL NOT NULL
            );
            CREATE TABLE IF NOT EXISTS message (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                family_id TEXT NOT NULL,
                text TEXT NOT NULL,
                tone TEXT DEFAULT '普通话',
                ts REAL NOT NULL
            );
            CREATE TABLE IF NOT EXISTS task (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                family_id TEXT NOT NULL,
                kind TEXT NOT NULL,          -- med / life / revisit
                content TEXT NOT NULL,
                due_at TEXT DEFAULT '',
                status TEXT DEFAULT 'open',  -- open / done
                ts REAL NOT NULL
            );
            CREATE TABLE IF NOT EXISTS metric (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                family_id TEXT NOT NULL,
                name TEXT NOT NULL,
                value REAL NOT NULL,
                unit TEXT DEFAULT '',
                source TEXT DEFAULT 'manual',  -- manual / lab
                ts REAL NOT NULL
            );
            CREATE TABLE IF NOT EXISTS conversation (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                family_id TEXT NOT NULL,
                question TEXT NOT NULL,
                answer TEXT NOT NULL,
                ts REAL NOT NULL
            );
            CREATE TABLE IF NOT EXISTS plan (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                family_id TEXT NOT NULL,
                medicine_name TEXT NOT NULL,
                dose TEXT DEFAULT '',
                frequency TEXT DEFAULT '',
                time_rule TEXT DEFAULT '',
                notes TEXT DEFAULT '',
                confidence TEXT DEFAULT 'medium',  -- high / medium / low
                status TEXT DEFAULT 'pending',     -- pending / confirmed / rejected
                source TEXT DEFAULT 'upload',
                created_at REAL NOT NULL
            );
            CREATE TABLE IF NOT EXISTS medins_task (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                family_id TEXT NOT NULL,
                category TEXT NOT NULL,            -- remote_medical / reimburse / care
                title TEXT NOT NULL,
                status TEXT DEFAULT 'not_started', -- not_started/preparing/waiting/supplement/submitted/done/manual
                steps TEXT DEFAULT '[]',           -- JSON:[{text, done}]
                extra TEXT DEFAULT '{}',           -- JSON:参保地/就医地/类型等
                created_by TEXT DEFAULT 'manual',  -- manual / elder
                created_at REAL NOT NULL,
                updated_at REAL NOT NULL,
                materials TEXT DEFAULT '[]',       -- JSON:[{name, done}] 报销/长护险材料逐项追踪
                images TEXT DEFAULT '[]'           -- JSON:[文件名] 材料照片(uploads 目录)
            );
            CREATE TABLE IF NOT EXISTS medins_log (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                family_id TEXT NOT NULL,
                task_id INTEGER NOT NULL,
                action TEXT NOT NULL,
                ts REAL NOT NULL
            );
            CREATE TABLE IF NOT EXISTS scam_report (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                family_id TEXT NOT NULL,
                source_type TEXT NOT NULL,       -- text / image
                content TEXT NOT NULL,           -- 文字内容或图片文件名
                risk TEXT NOT NULL,              -- low / check / high
                why TEXT DEFAULT '',
                dont TEXT DEFAULT '',
                verify TEXT DEFAULT '',
                status TEXT DEFAULT 'pending',   -- pending / verified / confirmed / misreported
                created_by TEXT DEFAULT 'elder', -- elder / manual
                ts REAL NOT NULL
            );
            """
        )


# ---------------- 家庭(双端绑定)----------------

def create_family(name="我的家") -> dict:
    """开个新家,返回 id + 6 位家庭码(子女端创建,老人端凭码加入)"""
    family_id = "f" + secrets.token_hex(6)
    while True:
        code = "".join(secrets.choice("23456789") for _ in range(6))  # 去掉 0/1 防混淆
        if not _one("SELECT id FROM family WHERE code = ?", (code,)):
            break
    _exec(
        "INSERT INTO family (id, code, name, created_at) VALUES (?, ?, ?, ?)",
        (family_id, code, name, time.time()),
    )
    return {"id": family_id, "code": code, "name": name}


def join_family(code: str):
    """老人端凭 6 位家庭码加入"""
    row = _one("SELECT id, code, name FROM family WHERE code = ?", (code.strip(),))
    if not row:
        return None
    return row


# ---------------- 药单 ----------------

def list_reminders(family_id: str) -> list:
    return _all(
        "SELECT * FROM reminder WHERE family_id = ? ORDER BY time",
        (family_id,),
    )


def add_reminder(family_id: str, name: str, time_: str, dose="", note="", source="manual") -> dict:
    rid = _exec(
        "INSERT INTO reminder (family_id, name, time, dose, note, source, created_at) "
        "VALUES (?, ?, ?, ?, ?, ?, ?)",
        (family_id, name, time_, dose, note, source, time.time()),
    )
    return _one("SELECT * FROM reminder WHERE id = ?", (rid,))


def delete_reminder(family_id: str, rid: int) -> bool:
    _exec("DELETE FROM reminder WHERE id = ? AND family_id = ?", (rid, family_id))
    return True


# ---------------- 服药记录 ----------------

def list_records(family_id: str, limit=50) -> list:
    return _all(
        "SELECT * FROM record WHERE family_id = ? ORDER BY ts DESC LIMIT ?",
        (family_id, limit),
    )


def add_record(family_id: str, item: dict) -> dict:
    rid = _exec(
        "INSERT INTO record (family_id, reminder_id, name, time, dose, note, date, ts) "
        "VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
        (
            family_id,
            item.get("reminder_id"),
            item["name"],
            item.get("time", ""),
            item.get("dose", ""),
            item.get("note", ""),
            item.get("date", ""),
            time.time(),
        ),
    )
    return _one("SELECT * FROM record WHERE id = ?", (rid,))


# ---------------- 留言 ----------------

def list_messages(family_id: str) -> list:
    return _all(
        "SELECT * FROM message WHERE family_id = ? ORDER BY ts DESC LIMIT 20",
        (family_id,),
    )


def add_message(family_id: str, text: str, tone="普通话") -> dict:
    mid = _exec(
        "INSERT INTO message (family_id, text, tone, ts) VALUES (?, ?, ?, ?)",
        (family_id, text, tone, time.time()),
    )
    return _one("SELECT * FROM message WHERE id = ?", (mid,))


# ---------------- 医嘱任务 ----------------

def list_tasks(family_id: str) -> list:
    return _all(
        "SELECT * FROM task WHERE family_id = ? ORDER BY ts DESC LIMIT 50",
        (family_id,),
    )


def add_task(family_id: str, kind: str, content: str, due_at="") -> dict:
    tid = _exec(
        "INSERT INTO task (family_id, kind, content, due_at, status, ts) "
        "VALUES (?, ?, ?, ?, 'open', ?)",
        (family_id, kind, content, due_at, time.time()),
    )
    return _one("SELECT * FROM task WHERE id = ?", (tid,))


# ---------------- 健康指标 ----------------

def list_metrics(family_id: str, name: str = "") -> list:
    if name:
        return _all(
            "SELECT * FROM metric WHERE family_id = ? AND name = ? ORDER BY ts",
            (family_id, name),
        )
    return _all(
        "SELECT * FROM metric WHERE family_id = ? ORDER BY ts DESC LIMIT 100",
        (family_id,),
    )


def add_metric(family_id: str, name: str, value: float, unit="", source="manual") -> dict:
    mid = _exec(
        "INSERT INTO metric (family_id, name, value, unit, source, ts) "
        "VALUES (?, ?, ?, ?, ?, ?)",
        (family_id, name, value, unit, source, time.time()),
    )
    return _one("SELECT * FROM metric WHERE id = ?", (mid,))


# ---------------- AI 问答留痕(审计 + 子女可见)----------------

def list_conversations(family_id: str, limit: int = 20) -> list:
    return _all(
        "SELECT * FROM conversation WHERE family_id = ? ORDER BY ts DESC LIMIT ?",
        (family_id, limit),
    )


def add_conversation(family_id: str, question: str, answer: str) -> dict:
    cid = _exec(
        "INSERT INTO conversation (family_id, question, answer, ts) VALUES (?, ?, ?, ?)",
        (family_id, question, answer, time.time()),
    )
    return _one("SELECT * FROM conversation WHERE id = ?", (cid,))


def clear_conversations(family_id: str) -> None:
    """只清问答留痕,不动其他数据(老人端「清空对话」用)"""
    _exec("DELETE FROM conversation WHERE family_id = ?", (family_id,))


# ---------------- 医嘱执行计划 ----------------

def list_plans(family_id: str) -> list:
    return _all(
        "SELECT * FROM plan WHERE family_id = ? ORDER BY created_at DESC",
        (family_id,),
    )


def add_plan(family_id: str, item: dict) -> dict:
    pid = _exec(
        "INSERT INTO plan (family_id, medicine_name, dose, frequency, time_rule, notes, confidence, status, source, created_at) "
        "VALUES (?, ?, ?, ?, ?, ?, ?, 'pending', 'upload', ?)",
        (
            family_id,
            item.get("medicine_name", ""),
            item.get("dose", ""),
            item.get("frequency", ""),
            item.get("time_rule", ""),
            item.get("notes", ""),
            item.get("confidence", "medium"),
            time.time(),
        ),
    )
    return _one("SELECT * FROM plan WHERE id = ?", (pid,))


def update_plan(family_id: str, pid: int, fields: dict) -> dict:
    allowed = ["medicine_name", "dose", "frequency", "time_rule", "notes", "status", "confidence"]
    sets, params = [], []
    for key in allowed:
        if key in fields:
            sets.append(f"{key} = ?")
            params.append(fields[key])
    if not sets:
        return _one("SELECT * FROM plan WHERE id = ? AND family_id = ?", (pid, family_id))
    params += [pid, family_id]
    _exec(f"UPDATE plan SET {', '.join(sets)} WHERE id = ? AND family_id = ?", params)
    return _one("SELECT * FROM plan WHERE id = ? AND family_id = ?", (pid, family_id))


def delete_plan(family_id: str, pid: int) -> None:
    _exec("DELETE FROM plan WHERE id = ? AND family_id = ?", (pid, family_id))


# ---------------- 医保与护理办理任务(异地就医/报销/长护险)----------------

def list_medins_tasks(family_id: str) -> list:
    return _all(
        "SELECT * FROM medins_task WHERE family_id = ? ORDER BY created_at DESC",
        (family_id,),
    )


def add_medins_task(family_id: str, category: str, title: str, steps: list,
                    extra: dict, created_by: str = "manual", materials: list | None = None) -> dict:
    import json as _json
    now = time.time()
    tid = _exec(
        "INSERT INTO medins_task (family_id, category, title, status, steps, extra, created_by, created_at, updated_at, materials) "
        "VALUES (?, ?, ?, 'not_started', ?, ?, ?, ?, ?, ?)",
        (family_id, category, title, _json.dumps(steps, ensure_ascii=False),
         _json.dumps(extra or {}, ensure_ascii=False), created_by, now, now,
         _json.dumps(materials or [], ensure_ascii=False)),
    )
    add_medins_log(family_id, tid, "创建任务")
    return _one("SELECT * FROM medins_task WHERE id = ?", (tid,))


def update_medins_task(family_id: str, tid: int, fields: dict) -> dict:
    allowed = ["title", "status", "steps", "extra", "materials", "images"]
    sets, params = [], []
    for key in allowed:
        if key in fields:
            value = fields[key]
            if key in ("steps", "materials", "images") and isinstance(value, list):
                import json as _json
                value = _json.dumps(value, ensure_ascii=False)
            if key == "extra" and isinstance(value, dict):
                import json as _json
                value = _json.dumps(value, ensure_ascii=False)
            sets.append(f"{key} = ?")
            params.append(value)
    sets.append("updated_at = ?")
    params.append(time.time())
    if not sets:
        return _one("SELECT * FROM medins_task WHERE id = ? AND family_id = ?", (tid, family_id))
    params += [tid, family_id]
    _exec(f"UPDATE medins_task SET {', '.join(sets)} WHERE id = ? AND family_id = ?", params)
    return _one("SELECT * FROM medins_task WHERE id = ? AND family_id = ?", (tid, family_id))


def delete_medins_task(family_id: str, tid: int) -> None:
    _exec("DELETE FROM medins_task WHERE id = ? AND family_id = ?", (tid, family_id))
    _exec("DELETE FROM medins_log WHERE task_id = ? AND family_id = ?", (tid, family_id))


def add_medins_log(family_id: str, task_id: int, action: str) -> None:
    _exec(
        "INSERT INTO medins_log (family_id, task_id, action, ts) VALUES (?, ?, ?, ?)",
        (family_id, task_id, action, time.time()),
    )


def list_medins_logs(family_id: str, limit: int = 10) -> list:
    return _all(
        "SELECT * FROM medins_log WHERE family_id = ? ORDER BY ts DESC LIMIT ?",
        (family_id, limit),
    )


# ---------------- 医安心卫士:医保诈骗识别记录 ----------------

def add_scam_report(family_id: str, source_type: str, content: str, result: dict,
                    created_by: str = "elder") -> dict:
    rid = _exec(
        "INSERT INTO scam_report (family_id, source_type, content, risk, why, dont, verify, status, created_by, ts) "
        "VALUES (?, ?, ?, ?, ?, ?, ?, 'pending', ?, ?)",
        (family_id, source_type, content, result.get("risk", "check"),
         result.get("why", ""), result.get("dont", ""), result.get("verify", ""),
         created_by, time.time()),
    )
    return _one("SELECT * FROM scam_report WHERE id = ?", (rid,))


def list_scam_reports(family_id: str, limit: int = 20) -> list:
    return _all(
        "SELECT * FROM scam_report WHERE family_id = ? ORDER BY ts DESC LIMIT ?",
        (family_id, limit),
    )


def update_scam_report(family_id: str, rid: int, status: str) -> dict:
    _exec(
        "UPDATE scam_report SET status = ? WHERE id = ? AND family_id = ?",
        (status, rid, family_id),
    )
    return _one("SELECT * FROM scam_report WHERE id = ? AND family_id = ?", (rid, family_id))


# ---------------- 合规:一键清空 ----------------

def delete_all(family_id: str) -> None:
    """清空该家庭的全部健康数据(药单/记录/任务/指标)——响应'可遗忘权'"""
    with _lock, _conn() as c:
        for table in ("reminder", "record", "task", "metric", "plan", "conversation", "medins_task", "medins_log", "scam_report"):
            c.execute(f"DELETE FROM {table} WHERE family_id = ?", (family_id,))
