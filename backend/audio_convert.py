# ============================================================
# 乡音康伴 · 音频转换:任意格式(mp3/wav/m4a 等)→ 讯飞要的 16k PCM
# 使用 pip 自带的 ffmpeg 二进制(imageio-ffmpeg),无需另装软件
# ============================================================
import os
import subprocess

import imageio_ffmpeg

_TMP_DIR = os.path.join(os.path.dirname(os.path.abspath(__file__)), "tmp_audio")


def to_pcm(audio_bytes: bytes) -> bytes:
    """任意格式音频 → 16k / 16bit / 单声道 PCM(s16le)"""
    os.makedirs(_TMP_DIR, exist_ok=True)
    src = os.path.join(_TMP_DIR, "in.bin")
    dst = os.path.join(_TMP_DIR, "out.pcm")
    with open(src, "wb") as f:
        f.write(audio_bytes)
    ffmpeg = imageio_ffmpeg.get_ffmpeg_exe()
    subprocess.run(
        [ffmpeg, "-y", "-i", src,
         "-f", "s16le", "-acodec", "pcm_s16le", "-ac", "1", "-ar", "16000", dst],
        check=True, capture_output=True,
    )
    with open(dst, "rb") as f:
        return f.read()
