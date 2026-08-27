# ============================================================
# 乡音康伴 · 讯飞"嘴巴":在线语音合成(文字 → 方言语音)
# 基于讯飞官方 WebAPI demo 改写
# ============================================================
import base64
import hashlib
import hmac
import json
from datetime import datetime
from time import mktime
from urllib.parse import urlencode
from wsgiref.handlers import format_date_time

import websocket  # websocket-client

import config


def text_to_speech(text: str, vcn: str = "x4_yezi", speed: int = 50) -> bytes:
    """调讯飞在线语音合成,返回音频文件内容(mp3)。

    vcn = 发音人代号(已实测可用):
      普通话:x4_yezi(叶子)、aisjiuxu(许久)
      方言:xiaorong(四川话) / xiaomei(粤语) / xiaoqian(东北话) /
            xiaokun(河南话) / xiaoying(陕西话)
    """
    host = "tts-api.xfyun.cn"
    url = "wss://tts-api.xfyun.cn/v2/tts"

    # ---- 生成 HMAC-SHA256 签名鉴权 URL(官方标准流程)----
    date = format_date_time(mktime(datetime.now().timetuple()))
    signature_origin = f"host: {host}\ndate: {date}\nGET /v2/tts HTTP/1.1"
    signature_sha = base64.b64encode(
        hmac.new(config.XF_API_SECRET.encode(), signature_origin.encode(), digestmod=hashlib.sha256).digest()
    ).decode()
    authorization_origin = (
        f'api_key="{config.XF_API_KEY}", algorithm="hmac-sha256", '
        f'headers="host date request-line", signature="{signature_sha}"'
    )
    authorization = base64.b64encode(authorization_origin.encode()).decode()
    url = url + "?" + urlencode({"authorization": authorization, "date": date, "host": host})

    payload = {
        "common": {"app_id": config.XF_APPID},
        "business": {
            "aue": "lame",          # 返回 mp3 音频
            "sfl": 1,
            "auf": "audio/L16;rate=16000",
            "vcn": vcn,             # 发音人
            "tte": "utf8",
            "speed": speed,         # 语速,50 为标准,老人用可以调 35~40
        },
        "data": {"status": 2, "text": base64.b64encode(text.encode("utf-8")).decode()},
    }

    ws = websocket.WebSocket()
    try:
        ws.connect(url)
        ws.send(json.dumps(payload))
        audio_chunks = []
        while True:
            msg = ws.recv()
            try:
                m = json.loads(msg)
            except Exception:
                continue
            if m.get("code") != 0:
                raise RuntimeError(f"讯飞TTS错误 code={m.get('code')}: {m.get('message')}")
            d = m.get("data", {})
            if "audio" in d:
                audio_chunks.append(base64.b64decode(d["audio"]))
            if d.get("status") == 2:
                break
    finally:
        try:
            ws.close()
        except Exception:
            pass
    return b"".join(audio_chunks)
