# ============================================================
# 乡音康伴 · 讯飞"耳朵":实时语音转写大模型(语音 → 文字)
# lang=autodialect:中英 + 202 种方言全自动识别,不用预先选方言
# 基于讯飞官方 rtasr_llm demo 改写(边发音频边收消息)
# ============================================================
import base64
import hashlib
import hmac
import json
import threading
import time
import urllib.parse
import uuid
from datetime import datetime, timedelta, timezone

import websocket  # websocket-client

import config

BASE_WS_URL = "wss://office-api-ast-dx.iflyaisol.com/ast/communicate/v1"
AUDIO_FRAME_SIZE = 1280   # 16k、16bit、40ms 一帧 = 1280 字节
FRAME_INTERVAL_MS = 15    # 完整文件上传:15ms/帧 ≈ 2.7 倍速(原 40ms 太慢;2~8ms 会被服务端掐断)


def _auth_params():
    """签名参数:字典序排序 → URL编码拼接 → HMAC-SHA1 → Base64"""
    params = {
        "accessKeyId": config.XF_API_KEY,
        "appId": config.XF_APPID,
        "uuid": uuid.uuid4().hex,
        "utc": datetime.now(timezone(timedelta(hours=8))).strftime("%Y-%m-%dT%H:%M:%S%z"),
        "audio_encode": "pcm_s16le",
        "lang": "autodialect",
        "samplerate": "16000",
    }
    base_str = "&".join(
        f"{urllib.parse.quote(k, safe='')}={urllib.parse.quote(v, safe='')}"
        for k, v in sorted(params.items())
    )
    signature = hmac.new(
        config.XF_API_SECRET.encode(), base_str.encode(), hashlib.sha1
    ).digest()
    params["signature"] = base64.b64encode(signature).decode()
    return params


def audio_to_text(pcm_data: bytes, timeout_extra: int = 10, debug: bool = False):
    """16k/16bit/单声道 PCM → (识别文字, 识别语言)
    带一次自动重试:识别为空/被掐断就重跑一遍,保证稳定"""
    text, language = _audio_to_text_once(pcm_data, timeout_extra, debug)
    if text.strip():
        return text, language
    time.sleep(0.5)
    return _audio_to_text_once(pcm_data, timeout_extra, debug)


def _audio_to_text_once(pcm_data: bytes, timeout_extra: int = 10, debug: bool = False):
    """单次识别"""
    url = BASE_WS_URL + "?" + urllib.parse.urlencode(_auth_params())

    state = {"session_id": None, "last_text": "", "final_delta": "", "language": None, "finished": False, "msgs": []}

    def on_message(ws, message):
        if not isinstance(message, str):
            return
        try:
            m = json.loads(message)
        except Exception:
            return
        if debug:
            state["msgs"].append(message[:300])
        if m.get("msg_type") == "action":
            state["session_id"] = (m.get("data") or {}).get("sessionId")
            return
        if m.get("msg_type") != "result":
            return
        data = m.get("data") or {}
        # 识别文字藏在 cn.st.rt[].ws[].cw[].w 嵌套结构里
        cn = data.get("cn") or {}
        st = cn.get("st") or {}
        words = []
        for rt in st.get("rt") or []:
            for ws_item in rt.get("ws") or []:
                for cw in ws_item.get("cw") or []:
                    w = cw.get("w")
                    if isinstance(w, str):
                        words.append(w)
        seg_text = "".join(words)
        # 协议真相:普通消息=到目前为止的累计全文;最后一条(ls=true)只带句尾增量(如"?"),
        # 必须拼起来,不能直接覆盖
        if data.get("ls") or m.get("res_type") == "final":
            state["final_delta"] = seg_text
            state["finished"] = True
        elif seg_text and len(seg_text) > len(state["last_text"]):
            state["last_text"] = seg_text
        # 语言信息(若有)
        for key in ("language", "recognized_language", "dialect"):
            v = data.get(key)
            if isinstance(v, str) and v.strip():
                state["language"] = v

    def send_all(ws):
        # 关键:连接一建立(OPEN)就立刻发音频;睡一下再发会被服务端掐断
        start = time.time() * 1000
        sent = 0
        total = len(pcm_data)
        try:
            while sent < total:
                chunk = pcm_data[sent:sent + AUDIO_FRAME_SIZE]
                expected = start + (sent // AUDIO_FRAME_SIZE) * FRAME_INTERVAL_MS
                diff = expected - time.time() * 1000
                if diff > 0.1:
                    time.sleep(diff / 1000)
                ws.send(chunk, opcode=websocket.ABNF.OPCODE_BINARY)
                sent += len(chunk)
            end_msg = {"end": True}
            if state["session_id"]:
                end_msg["sessionId"] = state["session_id"]
            ws.send(json.dumps(end_msg, ensure_ascii=False))
        except Exception:
            pass  # 连接中途被掐:把收到的部分带回去

    def on_open(ws):
        threading.Thread(target=send_all, args=(ws,), daemon=True).start()

    ws = websocket.WebSocketApp(url, on_open=on_open, on_message=on_message)
    recv_thread = threading.Thread(target=ws.run_forever, kwargs={"sslopt": {"cert_reqs": __import__("ssl").CERT_NONE}}, daemon=True)
    recv_thread.start()

    try:
        # ---- 等结果 ----
        deadline = time.time() + timeout_extra + 15
        while not state["finished"] and time.time() < deadline:
            time.sleep(0.2)
    finally:
        try:
            ws.close()
        except Exception:
            pass

    # 拼接:累计全文 + 句尾增量;若句尾消息本身已含全文,直接用句尾
    best = (state["last_text"] or "").strip()
    delta = (state["final_delta"] or "").strip()
    if delta and len(delta) > len(best):
        text = delta
    else:
        text = (best + delta).strip()
    if debug and state["msgs"]:
        print("【原始消息】")
        for m in state["msgs"]:
            print(m)
    return text, state["language"]


# 南方方言的转写文字有独有特征字(北方方言转写为标准普通话文字)
_CANTONESE_MARKS = set("唔嘅咁係喺呢哋乜嘢睇食冇啲嚟去咗返樣話俾幫點解而家聽朝揾煲嚿")


def detect_dialect(text: str) -> str:
    """从识别文字判断方言。北方系方言转写为普通话文字,默认为普通话(其使用者能听懂普通话)。"""
    if not text:
        return "普通话"
    hits = sum(1 for ch in text if ch in _CANTONESE_MARKS)
    if hits >= 2:
        return "粤语"
    return "普通话"
