# ============================================================
# 医安心卫士:医保诈骗识别(第三阶段)
# 文字 → DeepSeek 判断;截图 → 视觉模型读字+判断;都失败 → 本地规则兜底
# 合规:只判断风险、只提示官方渠道,不收集密码/验证码,不替代公安机关
# ============================================================
import json
import re

import httpx

import config

_TEXT_PROMPT = (
    "你是医保防诈骗助手。用户会发来一段收到的短信、微信消息或电话内容转述,请判断医保诈骗风险。"
    "要求:1)只输出 JSON,不要任何解释文字;"
    "2)格式:{\"risk\":\"low|check|high\",\"why\":\"为什么可疑,不超过60字\","
    "\"dont\":\"现在不要做什么,不超过40字\",\"verify\":\"通过什么官方渠道核实,不超过40字\"};"
    "3)risk 判定:low=没有明显诈骗特征;check=有可疑内容,建议核实;"
    "high=疑似诈骗(索要验证码、要求点击链接、转账、银行卡操作、账户异常要缴费等)。"
)

_IMG_PROMPT = (
    "你是医保防诈骗助手。这是一张短信或聊天截图。请:1)先完整读出图中的文字;2)再判断医保诈骗风险。"
    "要求:1)只输出 JSON,不要任何解释文字;"
    "2)格式:{\"text\":\"图中文字\",\"risk\":\"low|check|high\",\"why\":\"为什么可疑,不超过60字\","
    "\"dont\":\"现在不要做什么,不超过40字\",\"verify\":\"通过什么官方渠道核实,不超过40字\"};"
    "3)risk 判定:low=没有明显诈骗特征;check=有可疑内容,建议核实;"
    "high=疑似诈骗(索要验证码、要求点击链接、转账、银行卡操作、账户异常要缴费等)。"
)


def _parse_json(content: str) -> dict | None:
    content = (content or "").strip()
    m = re.search(r"\{[\s\S]*\}", content)
    if not m:
        return None
    try:
        data = json.loads(m.group(0))
    except Exception:
        return None
    return data if isinstance(data, dict) else None


def _call_llm(prompt: str, text: str) -> dict | None:
    try:
        resp = httpx.post(
            config.LLM_BASE_URL.rstrip("/") + "/chat/completions",
            headers={"Authorization": f"Bearer {config.LLM_API_KEY}"},
            json={
                "model": config.LLM_MODEL,
                "messages": [
                    {"role": "system", "content": prompt},
                    {"role": "user", "content": text},
                ],
                "temperature": 0.1,
                "max_tokens": 400,
            },
            timeout=60,
        )
        if resp.status_code != 200:
            return None
        return _parse_json(resp.json()["choices"][0]["message"]["content"])
    except Exception:
        return None


def _call_vision(image_bytes: bytes) -> dict | None:
    try:
        import base64
        import vision
        b64 = base64.b64encode(vision._prep_image(image_bytes)).decode()
        resp = httpx.post(
            config.VISION_BASE_URL.rstrip("/") + "/chat/completions",
            headers={"Authorization": f"Bearer {config.VISION_API_KEY}"},
            json={
                "model": config.VISION_MODEL,
                "messages": [
                    {
                        "role": "user",
                        "content": [
                            {"type": "text", "text": _IMG_PROMPT},
                            {"type": "image_url", "image_url": {"url": f"data:image/jpeg;base64,{b64}"}},
                        ],
                    }
                ],
                "temperature": 0.1,
            },
            timeout=120,
        )
        if resp.status_code != 200:
            return None
        return _parse_json(resp.json()["choices"][0]["message"]["content"])
    except Exception:
        return None


# 本地规则兜底:AI 连不上也能给个稳当的判断(宁可按"需要核实"处理)
_HIGH_WORDS = ["验证码", "点击链接", "点开链接", "点链接", "转账", "缴费后", "账户被盗",
               "账户异常", "退款", "补贴", "保证金", "远程操作", "银行卡号", "过期作废"]
_CHECK_WORDS = ["医保局", "社保", "医保卡", "医保账户", "长护险", "报销", "补贴金", "通知"]


def local_judge(text: str) -> dict:
    text = text or ""
    if any(w in text for w in _HIGH_WORDS):
        return {
            "risk": "high",
            "why": "内容索要验证码、要求点链接或转账,是典型诈骗话术",
            "dont": "不要转账、不要点链接、不要把验证码告诉任何人",
            "verify": "拨打参保地医保部门官方电话,或让家人用官方渠道核实",
        }
    if any(w in text for w in _CHECK_WORDS):
        return {
            "risk": "check",
            "why": "涉及医保社保说法,但没有官方凭证,建议核实",
            "dont": "先不要按对方说的操作,也不要提供个人信息",
            "verify": "通过参保地医保部门官方渠道或家人帮忙核实",
        }
    return {
        "risk": "low",
        "why": "暂未发现明显诈骗特征",
        "dont": "正常使用即可,不用紧张",
        "verify": "以后有拿不准的,随时来问我或让家人看看",
    }


def _polish(result: dict) -> dict:
    """统一字段、兜底缺失、风险值白名单"""
    risk = str(result.get("risk", "check")).strip().lower()
    if risk not in ("low", "check", "high"):
        risk = "check"
    return {
        "risk": risk,
        "why": str(result.get("why", "")).strip() or "内容可疑,建议核实",
        "dont": str(result.get("dont", "")).strip() or "先不要按对方说的操作",
        "verify": str(result.get("verify", "")).strip() or "通过官方医保渠道或让家人帮忙核实",
    }


def check_text(text: str) -> dict:
    """文字 → {risk, why, dont, verify}(AI 优先,本地规则兜底)"""
    result = _call_llm(_TEXT_PROMPT, text)
    if result:
        return _polish(result)
    return local_judge(text)


def check_image(image_bytes: bytes) -> dict:
    """截图 → 视觉模型读字+判断;失败退回纯文字兜底"""
    result = _call_vision(image_bytes)
    if result:
        out = _polish(result)
        out["text"] = str(result.get("text", "")).strip()
        return out
    return {"text": "", **local_judge("")}
