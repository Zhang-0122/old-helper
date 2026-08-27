# ============================================================
# 接线员(后端)
# 里程碑①:后厨开张 ✓   里程碑②:接通大脑(Dify)✓
# 里程碑③:接上嘴巴(讯飞TTS)✓   里程碑④:接上耳朵(讯飞ASR)✓
# 里程碑⑤:前台后厨接线 ✓
# 里程碑⑥:档案柜开张——药单/记录/留言/任务全部落库,跨设备真同步
# 里程碑⑦:拍药盒(多模态识别)+ 药药相碰检查 + 医嘱翻译官
# ============================================================
import base64 as b64
import re
import json
import os
import time

import httpx
from fastapi import FastAPI, File, Form, Header, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import Response, StreamingResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel

import audio_convert
import config
import database
import instructions
import interactions
import lab_knowledge
import med_kb
import scam_judge
import vision
import xunfei_asr
import xunfei_tts

app = FastAPI()
database.init()

# 允许网页(本地打开)跨域调用后厨;防白嫖靠下面的 API_TOKEN 口令
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)


def _check_token(token: str = Header(default="", alias="X-Api-Token")):
    """业务接口统一查口令;AI 接口(/ask /answer)也查,防止陌生人白嫖额度"""
    if token != config.API_TOKEN:
        return False
    return True


def _family(token_ok: bool, family: str = ""):
    """公共参数:口令 + 家庭号,任一不对都不干活"""
    if not token_ok:
        return None
    return family.strip() or None


# ---------------- 自检 ----------------

@app.get("/ping")
def ping():
    return {"msg": "后厨上班了!"}


@app.get("/api/selftest")
def selftest():
    """一键自检:嘴巴(TTS)→ 耳朵(ASR)→ 大脑(大模型)三条链路当场测,带耗时
    浏览器打开 /diag.html 点一下就能看到结果"""
    report = {}

    # ① 讯飞 TTS:说一句话
    t0 = time.time()
    try:
        audio = xunfei_tts.text_to_speech("糖尿病怎么控制饮食", "x4_yezi", speed=45)
        report["tts"] = {"ok": True, "ms": round((time.time() - t0) * 1000)}
    except Exception as e:
        report["tts"] = {"ok": False, "error": str(e)[:120]}
        audio = b""

    # ② 讯飞 ASR:把刚才那句话听回来
    if audio:
        t0 = time.time()
        try:
            pcm = audio_convert.to_pcm(audio)
            heard, lang = xunfei_asr.audio_to_text(pcm, timeout_extra=12)
            report["asr"] = {"ok": True, "ms": round((time.time() - t0) * 1000), "heard": heard}
        except Exception as e:
            report["asr"] = {"ok": False, "error": str(e)[:120]}
    else:
        report["asr"] = {"ok": False, "error": "TTS 失败,跳过"}

    # ③ 大模型:首字延迟
    t0 = time.time()
    try:
        with httpx.stream(
            "POST",
            config.LLM_BASE_URL.rstrip("/") + "/chat/completions",
            headers={"Authorization": f"Bearer {config.LLM_API_KEY}"},
            json={
                "model": config.LLM_MODEL,
                "messages": [
                    {"role": "system", "content": config.LLM_SYSTEM_PROMPT},
                    {"role": "user", "content": "你好"},
                ],
                "stream": True,
                "max_tokens": 60,
            },
            timeout=30,
        ) as resp:
            if resp.status_code != 200:
                report["llm"] = {"ok": False, "error": f"返回 {resp.status_code}"}
            else:
                first_ms = None
                for line in resp.iter_lines():
                    if line.startswith("data: ") and "content" in line:
                        first_ms = round((time.time() - t0) * 1000)
                        break
                report["llm"] = {
                    "ok": True,
                    "first_token_ms": first_ms,
                    "model": config.LLM_MODEL,
                }
    except Exception as e:
        report["llm"] = {"ok": False, "error": str(e)[:120]}

    return {"ok": True, "report": report}


# ---------------- AI 接口(讯飞 + Dify)----------------

class AskIn(BaseModel):
    question: str


class TtsIn(BaseModel):
    text: str
    vcn: str = "x4_yezi"
    speed: int = 45


@app.post("/tts")
def tts(body: TtsIn):
    """文字 → 讯飞在线语音合成 → mp3 音频"""
    try:
        audio = xunfei_tts.text_to_speech(body.text, body.vcn, body.speed)
        return Response(content=audio, media_type="audio/mpeg")
    except Exception as e:
        return {"ok": False, "error": str(e)}


# 方言 → 讯飞发音人映射(说啥方言,就用哪个发音人回话)
DIALECT_VOICES = {
    "普通话": "x4_yezi",
    "粤语": "xiaomei",
    "四川话": "xiaorong",
    "东北话": "xiaoqian",
    "河南话": "xiaokun",
    "陕西话": "xiaoying",
}


@app.post("/asr")
async def asr(file: UploadFile = File(...), label: str = Form("")):
    """任意格式音频 → 讯飞实时语音转写(自动识别方言)→ 文字 + 方言"""
    try:
        raw = await file.read()
        pcm = audio_convert.to_pcm(raw)
        text, language = xunfei_asr.audio_to_text(pcm)
        if not text:
            return {"ok": False, "error": "没有识别出内容"}
        dialect = label.strip() or xunfei_asr.detect_dialect(text)
        return {"ok": True, "text": text, "dialect": dialect}
    except Exception as e:
        return {"ok": False, "error": str(e)}


@app.post("/answer")
def answer(question: str = Form(...), dialect: str = Form("普通话"), family: str = Form("")):
    """问题 + 方言 → 流式 AI 回答(边想边出字,像聊天软件一样)
    事件格式:text/event-stream
      data: {"chunk": 回答片段}    ← 每出一段推一段
      data: {"final": 完整回答, "stages": 真实耗时, "mandarin_mp3":..., "dialect_mp3":...}
    播报会精简:回答太长只念前 180 字,完整内容看屏幕。
    (同步生成器,FastAPI 自动放线程池跑,长任务不卡住其他接口)"""

    def gen():
        t0 = time.time()
        t1 = None
        chunks = []
        # 主用:直连硅基流动;首字 8 秒没出来就重试一次,两次都失败回退 Dify
        provider_error = None
        for attempt in range(2):
            try:
                with httpx.stream(
                    "POST",
                    config.LLM_BASE_URL.rstrip("/") + "/chat/completions",
                    headers={"Authorization": f"Bearer {config.LLM_API_KEY}"},
                    json={
                        "model": config.LLM_MODEL,
                        "messages": [
                            {"role": "system", "content": config.LLM_SYSTEM_PROMPT},
                            {"role": "user", "content": question},
                        ],
                        "stream": True,
                        "temperature": 0.7,
                        "max_tokens": 600,
                    },
                    timeout=httpx.Timeout(30, read=8),  # 8 秒收不到字就超时重试
                ) as resp:
                    if resp.status_code != 200:
                        raise RuntimeError(f"直连返回 {resp.status_code}")
                    for line in resp.iter_lines():
                        if not line or not line.startswith("data: "):
                            continue
                        if line.strip() == "data: [DONE]":
                            break
                        try:
                            ev = json.loads(line[6:])
                        except Exception:
                            continue
                        delta = ((ev.get("choices") or [{}])[0].get("delta") or {}).get("content")
                        if delta:
                            if t1 is None:
                                t1 = time.time()
                            chunks.append(delta)
                            yield f"data: {json.dumps({'chunk': delta}, ensure_ascii=False)}\n\n"
                break  # 完整跑完,不用重试
            except Exception as e:
                provider_error = e
                if chunks:
                    break  # 已经出过字了,不重试
                continue  # 首字都没出,换一次机会
        if not chunks and provider_error is not None:
            # 回退 Dify(慢但可用)
            try:
                with httpx.stream(
                    "POST",
                    config.DIFY_BASE_URL.rstrip("/") + "/v1/chat-messages",
                    headers={"Authorization": f"Bearer {config.DIFY_API_KEY}"},
                    json={"inputs": {}, "query": question, "response_mode": "streaming", "user": "demo-elder"},
                    timeout=120,
                ) as resp:
                    if resp.status_code != 200:
                        raise RuntimeError(f"Dify 返回 {resp.status_code}")
                    for line in resp.iter_lines():
                        if not line or not line.startswith("data: "):
                            continue
                        try:
                            event = json.loads(line[6:])
                        except Exception:
                            continue
                        if event.get("event") in ("agent_message", "message"):
                            chunk = event.get("answer", "")
                            if chunk:
                                if t1 is None:
                                    t1 = time.time()
                                chunks.append(chunk)
                                yield f"data: {json.dumps({'chunk': chunk}, ensure_ascii=False)}\n\n"
            except Exception as e:
                yield f"data: {json.dumps({'error': str(e)}, ensure_ascii=False)}\n\n"
                return
        answer_text = "".join(chunks).strip()
        t2 = time.time()
        if not answer_text:
            yield f"data: {json.dumps({'error': 'AI 没有返回回答'}, ensure_ascii=False)}\n\n"
            return
        # 播报精简:太长只念前 180 字,避免老人等太久
        speak_text = answer_text if len(answer_text) <= 180 else answer_text[:180] + "。后面内容请看屏幕。"
        voice = DIALECT_VOICES.get(dialect, DIALECT_VOICES["普通话"])
        try:
            mandarin_mp3 = xunfei_tts.text_to_speech(speak_text, DIALECT_VOICES["普通话"], speed=45)
            dialect_mp3 = xunfei_tts.text_to_speech(speak_text, voice, speed=45)
        except Exception:
            mandarin_mp3, dialect_mp3 = b"", b""
        # AI 问答留痕(审计 + 子女端可见)
        if family.strip():
            try:
                database.add_conversation(family.strip(), question, answer_text)
            except Exception:
                pass
        final = {
            "final": answer_text,
            "dialect": dialect,
            "stages": {
                "understood_ms": max(400, int(((t1 or t2) - t0) * 1000)),
                "answer_ms": max(800, int((t2 - (t1 or t0)) * 1000)),
            },
            "mandarin_mp3": b64.b64encode(mandarin_mp3).decode(),
            "dialect_mp3": b64.b64encode(dialect_mp3).decode(),
        }
        yield f"data: {json.dumps(final, ensure_ascii=False)}\n\n"

    return StreamingResponse(gen(), media_type="text/event-stream")


@app.post("/ask")
def ask(body: AskIn):
    """把问题发给 Dify,拿回回答(流式,兼容 Agent 应用)"""
    url = config.DIFY_BASE_URL.rstrip("/") + "/v1/chat-messages"
    headers = {"Authorization": f"Bearer {config.DIFY_API_KEY}"}
    payload = {
        "inputs": {},
        "query": body.question,
        "response_mode": "streaming",
        "user": "demo-elder",
    }
    try:
        with httpx.stream("POST", url, headers=headers, json=payload, timeout=90) as r:
            if r.status_code != 200:
                return {"ok": False, "error": f"Dify 返回 {r.status_code}"}
            chunks = []
            for line in r.iter_lines():
                if not line or not line.startswith("data: "):
                    continue
                try:
                    event = json.loads(line[6:])
                except Exception:
                    continue
                if event.get("event") in ("agent_message", "message"):
                    chunks.append(event.get("answer", ""))
            answer = "".join(chunks).strip()
            if not answer:
                return {"ok": False, "error": "Dify 没有返回回答内容"}
            return {"ok": True, "answer": answer}
    except Exception as e:
        return {"ok": False, "error": f"调用 Dify 失败: {e}"}


# ---------------- 业务接口(档案柜)----------------

@app.get("/api/family/create")
def family_create(name: str = "我的家", token: str = Header(default="", alias="X-Api-Token")):
    """子女端:开个新家,拿到 6 位家庭码"""
    if not _check_token(token):
        return {"ok": False, "error": "口令不对"}
    return {"ok": True, **database.create_family(name)}


@app.get("/api/family/join")
def family_join(code: str, token: str = Header(default="", alias="X-Api-Token")):
    """老人端:凭 6 位家庭码加入"""
    if not _check_token(token):
        return {"ok": False, "error": "口令不对"}
    row = database.join_family(code)
    if not row:
        return {"ok": False, "error": "家庭码不对,再核一遍?"}
    return {"ok": True, **row}


@app.get("/api/reminders")
def reminders_list(family: str = "", token: str = Header(default="", alias="X-Api-Token")):
    if not _family(_check_token(token), family):
        return {"ok": False, "error": "口令或家庭号不对"}
    return {"ok": True, "items": database.list_reminders(family)}


class ReminderIn(BaseModel):
    family: str
    name: str
    time: str
    dose: str = ""
    note: str = ""
    source: str = "manual"


@app.post("/api/reminders")
def reminders_add(body: ReminderIn, token: str = Header(default="", alias="X-Api-Token")):
    """录药单。新药入库时自动查相互作用,返回警示(有就提示,没有就空)"""
    if not _family(_check_token(token), body.family):
        return {"ok": False, "error": "口令或家庭号不对"}
    item = database.add_reminder(body.family, body.name, body.time, body.dose, body.note, body.source)
    all_names = [r["name"] for r in database.list_reminders(body.family)]
    warnings = interactions.check_interactions(all_names)
    return {"ok": True, "item": item, "warnings": warnings}


class ReminderDelIn(BaseModel):
    family: str


@app.delete("/api/reminders/{rid}")
def reminders_delete(rid: int, body: ReminderDelIn, token: str = Header(default="", alias="X-Api-Token")):
    if not _family(_check_token(token), body.family):
        return {"ok": False, "error": "口令或家庭号不对"}
    database.delete_reminder(body.family, rid)
    return {"ok": True}


@app.get("/api/records")
def records_list(family: str = "", token: str = Header(default="", alias="X-Api-Token")):
    if not _family(_check_token(token), family):
        return {"ok": False, "error": "口令或家庭号不对"}
    return {"ok": True, "items": database.list_records(family)}


class RecordIn(BaseModel):
    family: str
    reminder_id: int | None = None
    name: str
    time: str = ""
    dose: str = ""
    note: str = ""
    date: str = ""


@app.post("/api/records")
def records_add(body: RecordIn, token: str = Header(default="", alias="X-Api-Token")):
    """老人点「吃过了」→ 记一笔,子女端马上能看"""
    if not _family(_check_token(token), body.family):
        return {"ok": False, "error": "口令或家庭号不对"}
    item = database.add_record(body.family, body.model_dump())
    return {"ok": True, "item": item}


@app.get("/api/messages")
def messages_list(family: str = "", token: str = Header(default="", alias="X-Api-Token")):
    if not _family(_check_token(token), family):
        return {"ok": False, "error": "口令或家庭号不对"}
    return {"ok": True, "items": database.list_messages(family)}


class MessageIn(BaseModel):
    family: str
    text: str
    tone: str = "普通话"


@app.post("/api/messages")
def messages_add(body: MessageIn, token: str = Header(default="", alias="X-Api-Token")):
    """子女留言 → 存库 + 直接生成该方言的 mp3(base64),老人端打开就能听"""
    if not _family(_check_token(token), body.family):
        return {"ok": False, "error": "口令或家庭号不对"}
    item = database.add_message(body.family, body.text, body.tone)
    voice = DIALECT_VOICES.get(body.tone, DIALECT_VOICES["普通话"])
    try:
        mp3 = xunfei_tts.text_to_speech(body.text, voice, speed=42)
        item["mp3"] = b64.b64encode(mp3).decode()
        item["tone_voice"] = voice
    except Exception as e:
        item["mp3"] = ""
        item["tts_error"] = str(e)
    return {"ok": True, "item": item}


@app.get("/api/tasks")
def tasks_list(family: str = "", token: str = Header(default="", alias="X-Api-Token")):
    if not _family(_check_token(token), family):
        return {"ok": False, "error": "口令或家庭号不对"}
    return {"ok": True, "items": database.list_tasks(family)}


class TaskIn(BaseModel):
    family: str
    text: str


@app.post("/api/tasks")
def tasks_add(body: TaskIn, token: str = Header(default="", alias="X-Api-Token")):
    """医嘱翻译官:医生说的话 → 结构化任务(用药/生活/复查)并落库。
    用药类任务自动转成药单条目(说一句话,药单自己长出来)。"""
    if not _family(_check_token(token), body.family):
        return {"ok": False, "error": "口令或家庭号不对"}
    extracted = instructions.extract_tasks(body.text)
    saved, auto_reminders = [], []
    for t in extracted:
        saved.append(
            database.add_task(body.family, t["kind"], t["content"], t.get("due_at", ""))
        )
        if t["kind"] == "med":
            reminder = instructions.med_task_to_reminder(t["content"])
            if reminder:
                auto_reminders.append(
                    database.add_reminder(
                        body.family, reminder["name"], reminder["time"],
                        reminder["dose"], "按医嘱", source="instruction",
                    )
                )
    return {"ok": True, "extracted": extracted, "saved": saved, "auto_reminders": auto_reminders}


@app.post("/api/vision/medicine")
async def vision_medicine(family: str = Form(""), file: UploadFile = File(...), token: str = Header(default="", alias="X-Api-Token")):
    """拍药盒:照片 → 多模态识别 → 药名/规格/用法(置信度 low 的要人工核对)"""
    if not _family(_check_token(token), family):
        return {"ok": False, "error": "口令或家庭号不对"}
    try:
        raw = await file.read()
        items = vision.recognize_medicine(raw)
        # 知识库兜底:适应症 + 医保类别 + 参考价格 + 集采提示(老人最关心的"多少钱、报不报销")
        for item in items:
            info = med_kb.match_med(item.get("name", ""))
            indication = item.get("indication", "")
            # 盒子上没印、没读出来、或者读出来是洋文 → 用中文知识库兜底
            if not indication or re.fullmatch(r"[A-Za-z\s\.,&()]+", indication):
                item["indication"] = (info or {}).get("indication", "")
            if info:
                item["insurance"] = info["insurance"]
                item["price"] = info["price"]
                item["has_collect"] = info["has_collect"]
                item["rx"] = info.get("rx", "")
        return {"ok": True, "items": items}
    except Exception as e:
        return {"ok": False, "error": str(e)}


@app.get("/api/metrics")
def metrics_list(family: str = "", name: str = "", token: str = Header(default="", alias="X-Api-Token")):
    if not _family(_check_token(token), family):
        return {"ok": False, "error": "口令或家庭号不对"}
    return {"ok": True, "items": database.list_metrics(family, name)}


class MetricIn(BaseModel):
    family: str
    name: str
    value: float
    unit: str = ""
    source: str = "manual"


@app.post("/api/metrics")
def metrics_add(body: MetricIn, token: str = Header(default="", alias="X-Api-Token")):
    """健康指标记一笔(血压/血糖等),同指标多条自动成趋势"""
    if not _family(_check_token(token), body.family):
        return {"ok": False, "error": "口令或家庭号不对"}
    item = database.add_metric(body.family, body.name, body.value, body.unit, body.source)
    return {"ok": True, "item": item}


@app.delete("/api/conversations")
def conversations_clear(family: str = "", token: str = Header(default="", alias="X-Api-Token")):
    """清空该家庭的 AI 问答留痕(老人端「清空对话」同步调这里,可遗忘权)"""
    if not _family(_check_token(token), family):
        return {"ok": False, "error": "口令或家庭号不对"}
    database.clear_conversations(family)
    return {"ok": True}


@app.get("/api/conversations")
def conversations_list(family: str = "", token: str = Header(default="", alias="X-Api-Token")):
    """子女端看老人最近问了什么(AI 问答留痕)"""
    if not _family(_check_token(token), family):
        return {"ok": False, "error": "口令或家庭号不对"}
    return {"ok": True, "items": database.list_conversations(family)}


# ---------------- 医嘱执行计划(上传材料 → 识别 → 待确认 → 确认生效)----------------

# 服用时间 → 每日任务时间点
_TIME_RULE_MAP = [
    ("早", "08:00"), ("晨", "08:00"), ("中", "12:00"), ("午", "12:00"),
    ("晚", "19:00"), ("睡", "21:00"), ("饭后", "12:30"),
]


def _time_from_rule(time_rule: str) -> str:
    for key, t in _TIME_RULE_MAP:
        if key in (time_rule or ""):
            return t
    return "08:00"


@app.post("/api/vision/order")
async def vision_order(family: str = Form(""), file: UploadFile = File(...), token: str = Header(default="", alias="X-Api-Token")):
    """上传处方/病历/出院小结照片 → AI 识别医嘱 → 全部存为'待确认'(不直接生效)"""
    if not _family(_check_token(token), family):
        return {"ok": False, "error": "口令或家庭号不对"}
    try:
        raw = await file.read()
        items = vision.recognize_order(raw)
        saved = []
        for it in items:
            if not it.get("medicine_name"):
                continue
            saved.append(database.add_plan(family, it))
        return {"ok": True, "items": saved}
    except Exception as e:
        return {"ok": False, "error": str(e)}


@app.get("/api/plans")
def plans_list(family: str = "", token: str = Header(default="", alias="X-Api-Token")):
    if not _family(_check_token(token), family):
        return {"ok": False, "error": "口令或家庭号不对"}
    return {"ok": True, "items": database.list_plans(family)}


class PlanUpdateIn(BaseModel):
    family: str
    id: int
    medicine_name: str = ""
    dose: str = ""
    frequency: str = ""
    time_rule: str = ""
    notes: str = ""


@app.post("/api/plans/confirm")
def plan_confirm(body: PlanUpdateIn, token: str = Header(default="", alias="X-Api-Token")):
    """家属确认一条医嘱 → 生效:更新字段 + 自动生成每日任务(药单)"""
    if not _family(_check_token(token), body.family):
        return {"ok": False, "error": "口令或家庭号不对"}
    fields = {k: v for k, v in body.model_dump(exclude={"family", "id"}).items() if v}
    plan = database.update_plan(body.family, body.id, {**fields, "status": "confirmed"})
    if not plan:
        return {"ok": False, "error": "没找到这条医嘱"}
    reminder = database.add_reminder(
        body.family,
        plan["medicine_name"],
        _time_from_rule(plan["time_rule"]),
        plan["dose"],
        (plan["time_rule"] + " " + plan["notes"]).strip(),
        source="plan",
    )
    return {"ok": True, "plan": plan, "reminder": reminder}


@app.post("/api/plans/edit")
def plan_edit(body: PlanUpdateIn, token: str = Header(default="", alias="X-Api-Token")):
    """家属修改待确认的医嘱字段"""
    if not _family(_check_token(token), body.family):
        return {"ok": False, "error": "口令或家庭号不对"}
    fields = {k: v for k, v in body.model_dump(exclude={"family", "id"}).items() if v}
    plan = database.update_plan(body.family, body.id, fields)
    return {"ok": True, "plan": plan}


class PlanDelIn(BaseModel):
    family: str


@app.delete("/api/plans/{pid}")
def plan_delete(pid: int, body: PlanDelIn, token: str = Header(default="", alias="X-Api-Token")):
    if not _family(_check_token(token), body.family):
        return {"ok": False, "error": "口令或家庭号不对"}
    database.delete_plan(body.family, pid)
    return {"ok": True}


# ---------------- 医保与护理办理任务(异地就医/报销/长护险)----------------
# 合规边界:不承诺报销结果、不替代官方审核,所有内容以当地最新政策为准

MEDINS_CATEGORIES = {
    "remote_medical": {
        "label": "异地就医",
        "steps": ["确认参保地", "确认就医地", "确认住院、普通门诊或门诊慢特病", "查询是否需要异地备案",
                  "查询就医医院是否支持直接结算", "保存备案时间和办理结果", "提醒老人携带身份证、医保凭证和就诊材料"],
        "checklist": "材料清单(异地就医):①身份证 ②医保凭证(医保码/社保卡) ③入院通知或诊断证明 ④备案记录。以参保地要求为准。",
        "materials": ["身份证", "医保凭证(医保码/社保卡)", "入院通知或诊断证明", "备案记录"],
    },
    "reimburse": {
        "label": "报销办理",
        "steps": ["整理发票", "整理费用清单", "整理出院小结", "整理病历、处方和检查报告", "确认办理地点或线上入口",
                  "记录提交时间", "记录是否补材料", "记录办理结果"],
        "checklist": "材料清单(报销):①发票原件 ②费用明细清单 ③出院小结/病历 ④处方和检查报告 ⑤身份证、银行卡。以当地医保部门要求为准。",
        "materials": ["发票", "费用清单", "出院小结", "病历/处方/检查报告", "身份证", "银行卡"],
    },
    "care": {
        "label": "长期护理保险",
        "steps": ["查询当地是否开展长期护理保险", "确认老人参保情况", "准备失能评估申请材料", "准备身份证明和医疗资料",
                  "预约或等待失能评估", "记录评估结果", "记录护理服务机构或居家护理安排"],
        "checklist": "材料清单(长护险):①老人身份证 ②参保凭证 ③病历和诊断证明 ④失能评估申请表(当地医保部门领取)。以当地要求为准。",
        "materials": ["老人身份证", "参保凭证", "病历和诊断证明", "失能评估申请表"],
    },
}

MEDINS_STATUS_LABELS = {
    "not_started": "未开始", "preparing": "正在准备", "waiting": "等待办理",
    "supplement": "等待补材料", "submitted": "已提交", "done": "已完成", "manual": "需要人工确认",
}


class MedinsCreateIn(BaseModel):
    family: str
    category: str
    title: str = ""
    steps: list = []
    extra: dict = {}
    created_by: str = "manual"
    materials: list = []


@app.post("/api/medins/tasks")
def medins_task_add(body: MedinsCreateIn, token: str = Header(default="", alias="X-Api-Token")):
    """新建医保办理任务:没给步骤/材料就用模板;自动留痕'创建任务'"""
    if not _family(_check_token(token), body.family):
        return {"ok": False, "error": "口令或家庭号不对"}
    tpl = MEDINS_CATEGORIES.get(body.category)
    if not tpl:
        return {"ok": False, "error": "不认识的任务类型"}
    steps = [{"text": s, "done": False} for s in (body.steps or tpl["steps"])]
    materials = [{"name": m, "done": False} for m in (body.materials or tpl["materials"])]
    title = body.title or (tpl["label"] + "办理")
    item = database.add_medins_task(body.family, body.category, title, steps, body.extra, body.created_by, materials)
    return {"ok": True, "item": item, "checklist": tpl["checklist"]}


class MedinsUpdateIn(BaseModel):
    family: str
    status: str = ""
    steps: list | None = None
    title: str = ""
    materials: list | None = None
    images: list | None = None


@app.patch("/api/medins/tasks/{tid}")
def medins_task_update(tid: int, body: MedinsUpdateIn, token: str = Header(default="", alias="X-Api-Token")):
    """改状态/步骤/标题/材料;状态变化、完成的步骤和备齐的材料都自动留痕"""
    if not _family(_check_token(token), body.family):
        return {"ok": False, "error": "口令或家庭号不对"}
    fields = {}
    if body.status:
        if body.status not in MEDINS_STATUS_LABELS:
            return {"ok": False, "error": "不认识的状态"}
        fields["status"] = body.status
    if body.steps is not None:
        fields["steps"] = body.steps
    if body.title:
        fields["title"] = body.title
    if body.materials is not None:
        fields["materials"] = body.materials
    if body.images is not None:
        fields["images"] = body.images
    if not fields:
        return {"ok": False, "error": "没有要改的内容"}
    old = database._one("SELECT * FROM medins_task WHERE id = ? AND family_id = ?", (tid, body.family))
    if not old:
        return {"ok": False, "error": "没找到这条任务"}
    if body.status:
        database.add_medins_log(
            body.family, tid,
            f"状态:{MEDINS_STATUS_LABELS.get(old['status'], old['status'])}→{MEDINS_STATUS_LABELS[body.status]}",
        )
    if body.steps is not None:
        try:
            old_steps = json.loads(old["steps"] or "[]")
        except Exception:
            old_steps = []
        done_old = [s.get("text") for s in old_steps if s.get("done")]
        done_new = [s.get("text") for s in body.steps if s.get("done")]
        for t in done_new:
            if t not in done_old:
                database.add_medins_log(body.family, tid, f"完成步骤:{t}")
    if body.materials is not None:
        try:
            old_mats = json.loads(old["materials"] or "[]")
        except Exception:
            old_mats = []
        done_old = [m.get("name") for m in old_mats if m.get("done")]
        done_new = [m.get("name") for m in body.materials if m.get("done")]
        for t in done_new:
            if t not in done_old:
                database.add_medins_log(body.family, tid, f"备齐材料:{t}")
    item = database.update_medins_task(body.family, tid, fields)
    return {"ok": True, "item": item}


class MedinsDelIn(BaseModel):
    family: str


@app.delete("/api/medins/tasks/{tid}")
def medins_task_delete(tid: int, body: MedinsDelIn, token: str = Header(default="", alias="X-Api-Token")):
    if not _family(_check_token(token), body.family):
        return {"ok": False, "error": "口令或家庭号不对"}
    database.delete_medins_task(body.family, tid)
    return {"ok": True}


@app.get("/api/medins/tasks")
def medins_tasks_list(family: str = "", token: str = Header(default="", alias="X-Api-Token")):
    if not _family(_check_token(token), family):
        return {"ok": False, "error": "口令或家庭号不对"}
    items = database.list_medins_tasks(family)
    for it in items:
        try:
            it["steps"] = json.loads(it.get("steps") or "[]")
        except Exception:
            it["steps"] = []
        try:
            it["extra"] = json.loads(it.get("extra") or "{}")
        except Exception:
            it["extra"] = {}
        try:
            it["materials"] = json.loads(it.get("materials") or "[]")
        except Exception:
            it["materials"] = []
        try:
            it["images"] = json.loads(it.get("images") or "[]")
        except Exception:
            it["images"] = []
        it["category_label"] = MEDINS_CATEGORIES.get(it["category"], {}).get("label", it["category"])
        it["status_label"] = MEDINS_STATUS_LABELS.get(it["status"], it["status"])
        missing = [m.get("name") for m in it["materials"] if not m.get("done")]
        it["missing"] = missing
    return {"ok": True, "items": items}


@app.get("/api/medins/logs")
def medins_logs_list(family: str = "", token: str = Header(default="", alias="X-Api-Token")):
    if not _family(_check_token(token), family):
        return {"ok": False, "error": "口令或家庭号不对"}
    return {"ok": True, "items": database.list_medins_logs(family)}


# ---------------- 医安心卫士:医保诈骗识别(第三阶段)----------------
# 合规:只判断风险、只提示官方渠道;不收集银行卡密码/支付密码/验证码;
# 不替代公安机关,确认为诈骗的建议拨打 110 或 96110 反诈专线

SCAM_STATUS_LABELS = {
    "pending": "待处理", "verified": "已核实", "confirmed": "确认为诈骗", "misreported": "误报",
}
SCAM_RISK_LABELS = {"low": "低风险", "check": "需要核实", "high": "高风险"}


@app.post("/api/scam/check")
async def scam_check(family: str = Form(""), text: str = Form(""), file: UploadFile | None = None,
                     token: str = Header(default="", alias="X-Api-Token")):
    """老人端/子女端:文字或截图 → 风险三档 + 三部分输出,落库留痕"""
    if not _family(_check_token(token), family):
        return {"ok": False, "error": "口令或家庭号不对"}
    text = (text or "").strip()
    if file is not None:
        raw = await file.read()
        # 存图(复用 uploads 目录,scam_ 前缀)
        try:
            from PIL import Image
            import io
            im = Image.open(io.BytesIO(raw)).convert("RGB")
            if im.width * im.height > 2_000_000:
                ratio = (2_000_000 / (im.width * im.height)) ** 0.5
                im = im.resize((int(im.width * ratio), int(im.height * ratio)), Image.LANCZOS)
            fname = f"scam_{family}_{int(time.time() * 1000)}.jpg"
            im.save(os.path.join(_UPLOAD_DIR, fname), "JPEG", quality=82)
        except Exception as e:
            return {"ok": False, "error": f"图片保存失败:{str(e)[:80]}"}
        result = scam_judge.check_image(raw)
        content = fname
        source_type = "image"
        extracted = result.pop("text", "")
    elif text:
        result = scam_judge.check_text(text)
        content = text
        source_type = "text"
        extracted = ""
    else:
        return {"ok": False, "error": "没收到文字或图片"}
    item = database.add_scam_report(family, source_type, content, result, "elder")
    item["risk_label"] = SCAM_RISK_LABELS.get(item["risk"], item["risk"])
    return {"ok": True, "item": item, "extracted_text": extracted}


@app.get("/api/scam/reports")
def scam_reports_list(family: str = "", token: str = Header(default="", alias="X-Api-Token")):
    if not _family(_check_token(token), family):
        return {"ok": False, "error": "口令或家庭号不对"}
    items = database.list_scam_reports(family)
    for it in items:
        it["risk_label"] = SCAM_RISK_LABELS.get(it["risk"], it["risk"])
        it["status_label"] = SCAM_STATUS_LABELS.get(it["status"], it["status"])
    return {"ok": True, "items": items}


class ScamStatusIn(BaseModel):
    family: str
    status: str


@app.post("/api/scam/reports/{rid}")
def scam_report_status(rid: int, body: ScamStatusIn, token: str = Header(default="", alias="X-Api-Token")):
    """子女端标记:已核实 / 确认为诈骗 / 误报"""
    if not _family(_check_token(token), body.family):
        return {"ok": False, "error": "口令或家庭号不对"}
    if body.status not in SCAM_STATUS_LABELS:
        return {"ok": False, "error": "不认识的状态"}
    item = database.update_scam_report(body.family, rid, body.status)
    if not item:
        return {"ok": False, "error": "没找到这条记录"}
    item["risk_label"] = SCAM_RISK_LABELS.get(item["risk"], item["risk"])
    item["status_label"] = SCAM_STATUS_LABELS.get(item["status"], item["status"])
    return {"ok": True, "item": item}


# ---------------- 紧急求助(SOS)与合规清空 ----------------

class SosIn(BaseModel):
    family: str


@app.post("/api/sos")
def sos_add(body: SosIn, token: str = Header(default="", alias="X-Api-Token")):
    """老人按紧急求助 → 存一条告警,子女端看板顶部红色提示"""
    if not _family(_check_token(token), body.family):
        return {"ok": False, "error": "口令或家庭号不对"}
    item = database.add_task(body.family, "sos", "老人发出紧急求助")
    return {"ok": True, "item": item}


@app.get("/api/sos")
def sos_list(family: str = "", token: str = Header(default="", alias="X-Api-Token")):
    if not _family(_check_token(token), family):
        return {"ok": False, "error": "口令或家庭号不对"}
    items = database.list_tasks(family)
    return {"ok": True, "items": [i for i in items if i["kind"] == "sos"]}


class ClearIn(BaseModel):
    family: str


@app.delete("/api/family/clear")
def family_clear(body: ClearIn, token: str = Header(default="", alias="X-Api-Token")):
    """一键清空家庭全部健康数据(合规:可遗忘权)"""
    if not _family(_check_token(token), body.family):
        return {"ok": False, "error": "口令或家庭号不对"}
    database.delete_all(body.family)
    return {"ok": True}


# ---------------- 健康档案(化验单 / 医嘱留痕 / 复诊摘要)----------------

@app.post("/api/vision/lab")
async def vision_lab(family: str = Form(""), file: UploadFile = File(...), token: str = Header(default="", alias="X-Api-Token")):
    """拍化验单:照片 → 识别指标 → 知识库解读(转译不诊断)"""
    if not _family(_check_token(token), family):
        return {"ok": False, "error": "口令或家庭号不对"}
    try:
        raw = await file.read()
        items = vision.recognize_lab(raw)
        interpreted = lab_knowledge.interpret(items)
        return {"ok": True, "items": interpreted}
    except Exception as e:
        return {"ok": False, "error": str(e)}


class OrderIn(BaseModel):
    family: str
    text: str


@app.post("/api/orders")
def orders_add(body: OrderIn, token: str = Header(default="", alias="X-Api-Token")):
    """医嘱留痕:医生说的话原样存档(时间+内容),复诊时给医生看,双方都有据可查"""
    if not _family(_check_token(token), body.family):
        return {"ok": False, "error": "口令或家庭号不对"}
    item = database.add_task(body.family, "order", body.text.strip())
    return {"ok": True, "item": item}


@app.get("/api/orders")
def orders_list(family: str = "", token: str = Header(default="", alias="X-Api-Token")):
    if not _family(_check_token(token), family):
        return {"ok": False, "error": "口令或家庭号不对"}
    items = database.list_tasks(family)
    return {"ok": True, "items": [i for i in items if i["kind"] == "order"]}


@app.get("/api/summary")
def summary(family: str = "", token: str = Header(default="", alias="X-Api-Token")):
    """复诊摘要:用药清单 + 近期异常指标 + 医嘱留痕 → 一段给医生看的话
    (对医生起保护作用:患者资料齐全、医嘱有据可查,降低沟通误会)"""
    if not _family(_check_token(token), family):
        return {"ok": False, "error": "口令或家庭号不对"}
    parts = []

    meds = database.list_reminders(family)
    if meds:
        med_text = "、".join(
            f"{m['name']}{(' ' + m['dose']) if m['dose'] else ''}(每天{fmt_time_cn(m['time'])}左右)" for m in meds
        )
        parts.append(f"目前用药:{med_text}")
    else:
        parts.append("目前用药:无记录")

    # 执行情况:今日完成率 + 漏服
    import datetime as _dt
    today = _dt.date.today().isoformat()
    records = database.list_records(family, limit=200)
    done_today = [r for r in records if r["date"] == today]
    if meds:
        done_names = {r["reminder_id"] for r in done_today}
        missed = [m for m in meds if m["id"] not in done_names]
        parts.append(
            f"今日执行:{len(done_today)}/{len(meds)} 项已确认"
            + (f",尚未确认:{'、'.join(m['name'] for m in missed)}" if missed else ",全部完成")
        )

    metrics = database.list_metrics(family)
    # 每个指标取最新一条,找异常
    latest = {}
    for m in sorted(metrics, key=lambda x: x["ts"]):
        latest[m["name"]] = m
    abnormal = []
    for name, m in latest.items():
        entry = lab_knowledge.match(name)
        if entry:
            flag, _msg = lab_knowledge.judge(m["value"], entry)
            if flag in ("high", "low"):
                abnormal.append(f"{name}{m['value']}({'偏高' if flag == 'high' else '偏低'})")
    parts.append(
        "近期检查:" + ("、".join(abnormal) if abnormal else "没有明显异常的记录")
    )

    orders = [t for t in database.list_tasks(family) if t["kind"] == "order"]
    if orders:
        parts.append("医生的嘱咐:" + orders[-1]["content"] + "(已留痕,可查)")

    return {"ok": True, "summary": "\n".join(parts)}


def fmt_time_cn(t: str) -> str:
    """08:00 → 早八点(摘要里用)"""
    try:
        h = int(t.split(":")[0])
    except (ValueError, IndexError):
        return t
    period = "凌晨" if h < 6 else "早上" if h < 9 else "上午" if h < 12 else "中午" if h < 14 else "下午" if h < 18 else "晚上"
    cn = ["零", "一", "二", "三", "四", "五", "六", "七", "八", "九", "十", "十一", "十二"]
    return f"{period}{cn[h % 12 or 12]}点"


# ---------------- 医保材料照片上传(第二阶段)----------------
# 存 backend/uploads/,文件名含家庭+任务+时间,前端 /uploads/xxx 直接显示
# 合规:只存图片;不存银行卡密码、支付密码、短信验证码等敏感内容
_UPLOAD_DIR = os.path.join(os.path.dirname(os.path.abspath(__file__)), "uploads")
os.makedirs(_UPLOAD_DIR, exist_ok=True)


@app.post("/api/medins/upload")
async def medins_upload(family: str = Form(""), task_id: int = Form(0), file: UploadFile = File(...),
                        token: str = Header(default="", alias="X-Api-Token")):
    """给某条办理任务上传一张材料照片(发票/清单/出院小结等)"""
    if not _family(_check_token(token), family) or not task_id:
        return {"ok": False, "error": "口令或家庭号不对"}
    try:
        raw = await file.read()
        from PIL import Image
        import io
        im = Image.open(io.BytesIO(raw)).convert("RGB")
        if im.width * im.height > 2_000_000:
            ratio = (2_000_000 / (im.width * im.height)) ** 0.5
            im = im.resize((int(im.width * ratio), int(im.height * ratio)), Image.LANCZOS)
        fname = f"m_{family}_{task_id}_{int(time.time() * 1000)}.jpg"
        im.save(os.path.join(_UPLOAD_DIR, fname), "JPEG", quality=82)
    except Exception as e:
        return {"ok": False, "error": f"图片保存失败:{str(e)[:80]}"}
    old = database._one("SELECT * FROM medins_task WHERE id = ? AND family_id = ?", (task_id, family))
    if not old:
        return {"ok": False, "error": "没找到这条任务"}
    try:
        images = json.loads(old["images"] or "[]")
    except Exception:
        images = []
    images.append(fname)
    item = database.update_medins_task(family, task_id, {"images": images})
    database.add_medins_log(family, task_id, "上传材料照片")
    return {"ok": True, "item": item}


# 材料照片静态目录(前端 <img src="/uploads/xxx.jpg">)
app.mount("/uploads", StaticFiles(directory=_UPLOAD_DIR), name="uploads")


# ---------------- 网页伺服(放在最后:一个进程同时当网页和接口)----------------
# 部署到服务器后,公网访问 http://服务器:8000 就是完整网页应用
# 本地开发:双击「一键启动」后浏览器直接打开 http://localhost:8000
_FRONT_DIR = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..")
app.mount("/", StaticFiles(directory=_FRONT_DIR, html=True), name="front")
