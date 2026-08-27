# ============================================================
# 医嘱翻译官:医生说的话 → 结构化任务
# 输入:医嘱文字(来自讯飞 ASR 识别结果)
# 输出:任务列表 [{kind: med/life/revisit, content, due_at}]
# 规则优先(演示零翻车),提取不出再交给大模型补位(若配置了 LLM)
# ============================================================
import json
import re

# ---- 复查/复诊提醒:提取"多久后要回来" ----
_REVISIT_PATTERNS = [
    (r"(两周|两个星期|俩星期|半个月|一个月|三个月|半年|一周|一星期|十天|10天|14天|30天|三天|五天|一周后)", "复查"),
    (r"(明天|后天|下周|下个星期|下个月)", "复查"),
    (r"(下?周[一二三四五六日天])", "复查"),
]
_REVISIT_WORD = re.compile(r"(复查|复诊|回来看看|再来一趟|再过来|来医院)")

# ---- 用药任务:时间词 + 剂量词 ----
_MED_DOSE = re.compile(
    r"(早上|早晨|上午|中午|下午|晚上|睡前|饭后|饭前)[要]?(?:吃|服|用|喝)?[^,，。;!！]{0,12}?(半片|一片|两片|三片|\d+片|半粒|一粒|两粒|\d+粒)"
)
# 药名词(靠后出现的最可能是药);识别后剥掉口头禅前缀
_MED_NAME = re.compile(r"[一-龥A-Za-z0-9]{1,12}(?:药|片|素|胶囊|丸|颗粒|剂)")
_STOP_LEAD = set("医医生说是我你他她爸妈这那个的每天要按时记得给了和与跟")

# ---- 生活任务:固定说法 → 固定任务文案(演示可预期)----
_LIFE_RULES = [
    (re.compile(r"少吃?盐|少吃?咸|低盐"), "清淡少盐饮食"),
    (re.compile(r"少喝酒|戒酒|别喝酒"), "少喝酒"),
    (re.compile(r"戒烟|把烟戒了|别抽烟"), "戒烟"),
    (re.compile(r"多喝水"), "每天多喝水"),
    (re.compile(r"散步|遛弯|走走|多走路|多走"), "每天散步半小时"),
    (re.compile(r"运动|锻炼"), "适当运动"),
    (re.compile(r"少(?:吃|碰)(?:油腻|油)|少油"), "少油饮食"),
    (re.compile(r"少(?:吃)?(?:甜|糖)"), "少糖饮食"),
]


def _extract_revisit(text: str) -> dict | None:
    if not _REVISIT_WORD.search(text):
        return None
    for pat, label in _REVISIT_PATTERNS:
        m = re.search(pat, text)
        if m:
            return {"kind": "revisit", "content": f"{m.group(1)}后{label}", "due_at": m.group(1)}
    return {"kind": "revisit", "content": "按医嘱时间复查", "due_at": "待定"}


def _extract_meds(text: str) -> list:
    tasks = []
    for m in _MED_DOSE.finditer(text):
        time_word = m.group(1)
        dose = m.group(2)
        before = text[: m.start()]
        # 向前找药名词:取最后一个,再剥掉"医生说"这类前缀
        names = [n.group(0) for n in _MED_NAME.finditer(before)]
        name = names[-1] if names else "药"
        while len(name) > 1 and name[0] in _STOP_LEAD:
            name = name[1:]
        if not name or (len(name) == 1 and name not in "药"):
            name = "药"
        tasks.append(
            {
                "kind": "med",
                "content": f"每天{time_word}吃{name},{dose}",
                "due_at": time_word,
            }
        )
    return tasks


def _extract_life(text: str) -> list:
    tasks = []
    for pat, content in _LIFE_RULES:
        if pat.search(text):
            tasks.append({"kind": "life", "content": content, "due_at": "每天"})
    return tasks


# 时间词 → 药单时间(医嘱里的"早上"落到药单的几点)
_TIME_MAP = {
    "早上": "08:00", "早晨": "08:00", "上午": "09:00", "中午": "12:00",
    "下午": "15:00", "晚上": "19:00", "睡前": "21:00", "饭后": "12:30", "饭前": "07:30",
}
_MED_TASK_RE = re.compile(r"每天(.{1,3})吃(.+?)[,，](.+)")


def med_task_to_reminder(content: str) -> dict | None:
    """把提取出的用药任务('每天早上吃降压药,半片')转成药单条目"""
    m = _MED_TASK_RE.search(content or "")
    if not m:
        return None
    time_ = _TIME_MAP.get(m.group(1).strip())
    if not time_:
        return None
    return {"name": m.group(2).strip(), "time": time_, "dose": m.group(3).strip()}


def extract_tasks(text: str) -> list:
    """医嘱文字 → 任务列表。规则提取,保证演示结果稳定可预期。"""
    text = (text or "").strip()
    if not text:
        return []
    tasks = []
    tasks += _extract_meds(text)
    revisit = _extract_revisit(text)
    if revisit:
        tasks.append(revisit)
    tasks += _extract_life(text)
    # 去重
    seen, unique = set(), []
    for t in tasks:
        key = t["kind"] + "|" + t["content"]
        if key not in seen:
            seen.add(key)
            unique.append(t)
    # 实在啥也没提取出来 → 整句当作"遵医嘱"任务,不丢信息
    if not unique:
        unique.append({"kind": "life", "content": f"遵医嘱:{text}", "due_at": "待定"})
    return unique


def extract_tasks_json(text: str) -> str:
    return json.dumps(extract_tasks(text), ensure_ascii=False)
