# ============================================================
# 拍药盒(多模态识别):照片 → 药名/规格/用法用量
# 走 OpenAI 兼容的 chat/completions 接口,换供应商只改 config.py
# 推荐供应商(免费/学生友好):
#   ① 智谱 GLM-4V-Flash:https://open.bigmodel.cn  模型 glm-4v-flash(免费)
#   ② 硅基流动:https://api.siliconflow.cn/v1      模型 Qwen/Qwen2.5-VL-72B-Instruct
#   ③ 通义 DashScope 兼容模式:模型 qwen-vl-max
# ⚠️ 识别结果仅供人工核对后使用,系统不做全自动入库
# ============================================================
import base64
import time
import json
import re

import httpx

import config

_PROMPT = (
    "你是药品识别助手。请识别照片中出现的所有药品盒/药瓶,提取关键信息。"
    "要求:1)只输出 JSON 数组,不要任何解释文字;"
    "2)每个元素格式:{\"name\":\"药品通用名\",\"spec\":\"规格,如5mg×14片\","
    "\"usage\":\"用法用量,如每日一次,一次一片\","
    "\"indication\":\"适应症或功能主治(盒子上印了就照抄,没印就留空字符串)\","
    "\"confidence\":\"high或low\"};"
    "3)文字模糊、看不清、不认识的条目 confidence 填 low;"
    "4)没有识别到任何药品时输出 [];"
    "5)只基于照片内容,不要编造。"
)

_LAB_PROMPT = (
    "你是化验单识别助手。请识别照片中化验单/检验报告里的所有检验指标。"
    "要求:1)只输出 JSON 数组,不要任何解释文字;"
    "2)每个元素格式:{\"indicator\":\"指标中文名,如空腹血糖\",\"value\":\"数值,如6.8\","
    "\"unit\":\"单位,如mmol/L\",\"range\":\"报告上写的参考范围,如3.9-6.1\",\"flag\":\"high或low或normal\"};"
    "3)箭头向上↑算 high,向下↓算 low,没有箭头算 normal;"
    "4)看不清的指标不要编造,直接跳过;"
    "5)没有识别到任何指标时输出 [];"
    "6)只基于照片内容。"
)


def _prep_image(image_bytes: bytes, max_pixels: int = 1_000_000) -> bytes:
    """手机照片动辄几百万像素,超过模型上限会报错。压缩到 100 万像素以内
    (80 万压太狠,药盒小字会糊;100 万平衡清晰度和模型上限)。
    顺带解决格式问题:iPhone 的 HEIC 照片转成 JPEG;PIL 不认识就原样发。"""
    try:
        from PIL import Image
        import io

        try:
            import pillow_heif
            pillow_heif.register_heif_opener()
        except ImportError:
            pass  # 没装 HEIC 支持就不转,原样发出去让模型自己看(多半失败)

        im = Image.open(io.BytesIO(image_bytes)).convert("RGB")
        if im.width * im.height > max_pixels:
            ratio = (max_pixels / (im.width * im.height)) ** 0.5
            im = im.resize((int(im.width * ratio), int(im.height * ratio)), Image.LANCZOS)
        buf = io.BytesIO()
        im.save(buf, format="JPEG", quality=88)
        return buf.getvalue()
    except Exception:
        return image_bytes  # 图片处理不了就原样发


def _call_vision(prompt: str, image_bytes: bytes) -> list:
    """通用多模态调用:提示词 + 照片 → JSON 数组"""
    if not config.VISION_API_KEY:
        raise RuntimeError("未配置多模态识别服务(config.py 里填 VISION_API_KEY)")

    image_bytes = _prep_image(image_bytes)
    b64 = base64.b64encode(image_bytes).decode()
    payload = {
        "model": config.VISION_MODEL,
        "messages": [
            {
                "role": "user",
                "content": [
                    {"type": "text", "text": prompt},
                    {
                        "type": "image_url",
                        "image_url": {"url": f"data:image/jpeg;base64,{b64}"},
                    },
                ],
            }
        ],
        "temperature": 0.1,
    }
    url = config.VISION_BASE_URL.rstrip("/") + "/chat/completions"
    last_err = None
    for attempt in range(2):
        # 模型服务偶发 5xx/429,重试一次保演示
        try:
            resp = httpx.post(
                url,
                headers={"Authorization": f"Bearer {config.VISION_API_KEY}"},
                json=payload,
                timeout=120,
            )
            if resp.status_code == 200:
                content = resp.json()["choices"][0]["message"]["content"]
                return _parse_json_list(content)
            last_err = RuntimeError(f"识别服务返回 {resp.status_code}: {resp.text[:200]}")
        except Exception as e:
            last_err = e
        time.sleep(2)
    raise last_err


def recognize_medicine(image_bytes: bytes) -> list:
    """药盒照片 → [{name, spec, usage, indication, confidence}](同名同规格自动去重)"""
    items = _call_vision(_PROMPT, image_bytes)
    cleaned = [
        {
            "name": str(item.get("name", "")).strip(),
            "spec": str(item.get("spec", "")).strip(),
            "usage": str(item.get("usage", "")).strip(),
            "indication": str(item.get("indication", "")).strip(),
            "confidence": str(item.get("confidence", "low")).strip().lower(),
        }
        for item in items
        if item.get("name")
    ]
    return _dedupe(cleaned)


def recognize_lab(image_bytes: bytes) -> list:
    """化验单照片 → 原始指标条目 [{indicator, value, unit, range, flag}]"""
    return _call_vision(_LAB_PROMPT, image_bytes)


_ORDER_PROMPT = (
    "你是医嘱识别助手。请识别照片中处方/病历/出院小结上的医嘱(用药)信息。"
    "要求:1)只输出 JSON 数组,不要任何解释文字;"
    "2)每个元素格式:{\"medicine_name\":\"药品名\",\"dose\":\"每次剂量,如1片\","
    "\"frequency\":\"每日次数,如每日1次\",\"time_rule\":\"服用时间,如早饭后半小时\","
    "\"notes\":\"注意事项,没有就留空\",\"confidence\":\"high或medium或low\"};"
    "3)看不清的内容字段留空字符串,confidence 填 low;"
    "4)没有识别到任何医嘱时输出 [];"
    "5)只基于照片内容,不要编造。"
)


def recognize_order(image_bytes: bytes) -> list:
    """处方/病历照片 → 结构化医嘱条目(全部待确认,不直接生效)"""
    return _call_vision(_ORDER_PROMPT, image_bytes)


def _dedupe(items: list) -> list:
    """同名同规格的药只保留一条(拍了一排同款药,药单里也只该有一条)"""
    seen, result = set(), []
    for item in items:
        key = (item.get("name"), item.get("spec"))
        if key in seen:
            continue
        seen.add(key)
        result.append(item)
    return result


def _parse_json_list(content: str) -> list:
    """模型可能输出 ```json ... ``` 包裹,先剥壳再解析;字段原样保留"""
    content = (content or "").strip()
    m = re.search(r"\[[\s\S]*\]", content)
    if not m:
        return []
    try:
        data = json.loads(m.group(0))
    except Exception:
        return []
    if not isinstance(data, list):
        return []
    return [item for item in data if isinstance(item, dict)]
