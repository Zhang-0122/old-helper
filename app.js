/* ============================================================
   聆护 v4 — 全部数据走后端档案柜(跨设备真同步)
   老人端:拍药盒 / 用药提醒 / 问健康 / 健康档案(化验单+医嘱留痕+复诊摘要)/ 就医指引
   子女端:家庭码绑定 / 药单 / 医嘱留痕 / 服药记录 / 化验档案 / 指标速记
   方言:老人端首页可选(普通话/粤语/四川话/东北话/河南话/陕西话),语音识别与播报都跟着选
   ============================================================ */

function resolveApiBase() {
  // 网页和接口同源(部署后浏览器访问哪,接口就在哪);本地老习惯才指回 127.0.0.1:8000
  if (location.protocol === "file:") return "http://127.0.0.1:8000";
  if ((location.hostname === "localhost" || location.hostname === "127.0.0.1") && location.port === "8900") {
    return "http://127.0.0.1:8000";
  }
  return location.origin;
}
const API_BASE = resolveApiBase();
const API_TOKEN = "xiangyin-demo-2026";
const FAMILY_KEY = "linghu.family";
const DIALECT_KEY = "linghu.dialect";
const CHAT_HISTORY_KEY = "linghu.chat.history";
const ANNOUNCED_KEY = "linghu.announced";

const DIALECT_VOICE = {
  普通话: "x4_yezi",
  粤语: "xiaomei",
  四川话: "xiaorong",
  东北话: "xiaoqian",
  河南话: "xiaokun",
  陕西话: "xiaoying"
};

/* 省份 → 地级市(异地就医助手选地区用;港澳台及境外就医政策不同,请咨询当地) */
const PROVINCE_CITIES = {
  北京: ["北京"], 天津: ["天津"], 上海: ["上海"], 重庆: ["重庆"],
  河北: ["石家庄", "唐山", "秦皇岛", "邯郸", "邢台", "保定", "张家口", "承德", "沧州", "廊坊", "衡水"],
  山西: ["太原", "大同", "阳泉", "长治", "晋城", "朔州", "晋中", "运城", "忻州", "临汾", "吕梁"],
  内蒙古: ["呼和浩特", "包头", "乌海", "赤峰", "通辽", "鄂尔多斯", "呼伦贝尔", "巴彦淖尔", "乌兰察布", "兴安盟", "锡林郭勒盟", "阿拉善盟"],
  辽宁: ["沈阳", "大连", "鞍山", "抚顺", "本溪", "丹东", "锦州", "营口", "阜新", "辽阳", "盘锦", "铁岭", "朝阳", "葫芦岛"],
  吉林: ["长春", "吉林", "四平", "辽源", "通化", "白山", "松原", "白城", "延边"],
  黑龙江: ["哈尔滨", "齐齐哈尔", "鸡西", "鹤岗", "双鸭山", "大庆", "伊春", "佳木斯", "七台河", "牡丹江", "黑河", "绥化", "大兴安岭"],
  江苏: ["南京", "无锡", "徐州", "常州", "苏州", "南通", "连云港", "淮安", "盐城", "扬州", "镇江", "泰州", "宿迁"],
  浙江: ["杭州", "宁波", "温州", "嘉兴", "湖州", "绍兴", "金华", "衢州", "舟山", "台州", "丽水"],
  安徽: ["合肥", "芜湖", "蚌埠", "淮南", "马鞍山", "淮北", "铜陵", "安庆", "黄山", "滁州", "阜阳", "宿州", "六安", "亳州", "池州", "宣城"],
  福建: ["福州", "厦门", "莆田", "三明", "泉州", "漳州", "南平", "龙岩", "宁德"],
  江西: ["南昌", "景德镇", "萍乡", "九江", "新余", "鹰潭", "赣州", "吉安", "宜春", "抚州", "上饶"],
  山东: ["济南", "青岛", "淄博", "枣庄", "东营", "烟台", "潍坊", "济宁", "泰安", "威海", "日照", "临沂", "德州", "聊城", "滨州", "菏泽"],
  河南: ["郑州", "开封", "洛阳", "平顶山", "安阳", "鹤壁", "新乡", "焦作", "濮阳", "许昌", "漯河", "三门峡", "南阳", "商丘", "信阳", "周口", "驻马店"],
  湖北: ["武汉", "黄石", "十堰", "宜昌", "襄阳", "鄂州", "荆门", "孝感", "荆州", "黄冈", "咸宁", "随州", "恩施"],
  湖南: ["长沙", "株洲", "湘潭", "衡阳", "邵阳", "岳阳", "常德", "张家界", "益阳", "郴州", "永州", "怀化", "娄底", "湘西"],
  广东: ["广州", "深圳", "珠海", "汕头", "佛山", "韶关", "湛江", "肇庆", "江门", "茂名", "惠州", "梅州", "汕尾", "河源", "阳江", "清远", "东莞", "中山", "潮州", "揭阳", "云浮"],
  广西: ["南宁", "柳州", "桂林", "梧州", "北海", "防城港", "钦州", "贵港", "玉林", "百色", "贺州", "河池", "来宾", "崇左"],
  海南: ["海口", "三亚", "儋州", "三沙"],
  四川: ["成都", "自贡", "攀枝花", "泸州", "德阳", "绵阳", "广元", "遂宁", "内江", "乐山", "南充", "眉山", "宜宾", "广安", "达州", "雅安", "巴中", "资阳", "阿坝", "甘孜", "凉山"],
  贵州: ["贵阳", "六盘水", "遵义", "安顺", "毕节", "铜仁", "黔西南", "黔东南", "黔南"],
  云南: ["昆明", "曲靖", "玉溪", "保山", "昭通", "丽江", "普洱", "临沧", "楚雄", "红河", "文山", "西双版纳", "大理", "德宏", "怒江", "迪庆"],
  西藏: ["拉萨", "日喀则", "昌都", "林芝", "山南", "那曲", "阿里"],
  陕西: ["西安", "铜川", "宝鸡", "咸阳", "渭南", "延安", "汉中", "榆林", "安康", "商洛"],
  甘肃: ["兰州", "嘉峪关", "金昌", "白银", "天水", "武威", "张掖", "平凉", "酒泉", "庆阳", "定西", "陇南", "临夏", "甘南"],
  青海: ["西宁", "海东", "海北", "黄南", "海南州", "果洛", "玉树", "海西"],
  宁夏: ["银川", "石嘴山", "吴忠", "固原", "中卫"],
  新疆: ["乌鲁木齐", "克拉玛依", "吐鲁番", "哈密", "昌吉", "博尔塔拉", "巴音郭楞", "阿克苏", "克孜勒苏", "喀什", "和田", "伊犁", "塔城", "阿勒泰"]
};

/* ---------------- 小仓库(localStorage:家庭号 / 方言 / 播报记录)---------------- */

const store = {
  get(key, fallback) {
    try {
      const raw = localStorage.getItem(key);
      return raw ? JSON.parse(raw) : fallback;
    } catch {
      return fallback;
    }
  },
  set(key, value) {
    try {
      localStorage.setItem(key, JSON.stringify(value));
    } catch {
      /* 隐私模式下忽略 */
    }
  }
};

function getFamily() {
  return store.get(FAMILY_KEY, null);
}
function setFamily(f) {
  store.set(FAMILY_KEY, f);
}
function getDialect() {
  // 全自动:检测到粤语就回粤语;其他方言/普通话都回普通话
  // (北方方言转写出来就是普通话文字,播报普通话大家都能听懂)
  return store.get(DIALECT_KEY, "普通话");
}
function setDialect(d) {
  store.set(DIALECT_KEY, d);
}

/* ---------------- 后厨接口 ---------------- */

async function api(path, options = {}) {
  const headers = { "X-Api-Token": API_TOKEN };
  let body;
  if (options.json !== undefined) {
    headers["Content-Type"] = "application/json";
    body = JSON.stringify(options.json);
  } else if (options.body !== undefined) {
    body = options.body;
  }
  const res = await fetch(API_BASE + path, {
    method: options.method || "GET",
    headers,
    body
  });
  const data = await res.json();
  if (!data.ok) throw new Error(data.error || "请求失败");
  return data;
}

/* ---------------- 家庭绑定 ---------------- */

function ensureFamily() {
  // 全自动:没有家庭就静默开一个,不给老人看任何输入框
  const fam = getFamily();
  if (fam) return fam;
  api("/api/family/create?name=" + encodeURIComponent("我的家"))
    .then((r) => setFamily(r))
    .catch(() => {});
  return null;
}

function requireFamily() {
  const fam = getFamily();
  if (!fam) {
    alert("正在准备,请稍后再点一次。");
    ensureFamily();
    return null;
  }
  return fam;
}

/* ---------------- 语音播报 ---------------- */

let speechVoices = [];

function initSpeechVoices() {
  if (!("speechSynthesis" in window)) return;
  const hydrate = () => { speechVoices = window.speechSynthesis.getVoices(); };
  hydrate();
  window.speechSynthesis.onvoiceschanged = hydrate;
}

function speak(text, tone, el) {
  if (!("speechSynthesis" in window)) return;
  window.speechSynthesis.cancel();
  const utterance = new SpeechSynthesisUtterance(text);
  utterance.lang = "zh-CN";
  utterance.rate = 0.85;
  utterance.pitch = 1;
  const targetVoice =
    speechVoices.find((voice) => voice.lang.toLowerCase().startsWith("zh")) ||
    speechVoices[0];
  if (targetVoice) utterance.voice = targetVoice;
  if (el) {
    el.classList.add("is-speaking");
    utterance.onend = () => el.classList.remove("is-speaking");
    utterance.onerror = () => el.classList.remove("is-speaking");
  }
  window.speechSynthesis.speak(utterance);
}

/* ---- 播报通道:AudioContext 解锁(浏览器拦截自动播放的根治方案)---- */
let sharedCtx = null;
function ensureAudioCtx() {
  if (!sharedCtx) {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (AC) sharedCtx = new AC();
  }
  if (sharedCtx && sharedCtx.state === "suspended") {
    sharedCtx.resume().catch(() => {});
  }
  return sharedCtx;
}
// 任何一次点击/触摸都先解锁音频通道,之后 AI 播报不再被浏览器拦截
document.addEventListener("pointerdown", ensureAudioCtx, { passive: true });

async function playAudioBytes(bytes) {
  const ctx = ensureAudioCtx();
  if (ctx) {
    try {
      const buf = await ctx.decodeAudioData(bytes.buffer);
      const src = ctx.createBufferSource();
      src.buffer = buf;
      src.connect(ctx.destination);
      src.start();
      return await new Promise((resolve) => { src.onended = resolve; });
    } catch (e) {
      /* 解码失败走 <audio> 兜底 */
    }
  }
  const url = URL.createObjectURL(new Blob([bytes], { type: "audio/mpeg" }));
  return new Promise((resolve) => {
    const audio = new Audio(url);
    audio.onended = () => { URL.revokeObjectURL(url); resolve(); };
    audio.onerror = () => resolve();
    audio.play().catch(() => resolve());
  });
}

function playMp3Base64(b64) {
  if (!b64) return Promise.resolve();
  const binary = atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return playAudioBytes(bytes);
}

function playBlob(blob) {
  return blob.arrayBuffer().then((ab) => playAudioBytes(new Uint8Array(ab)));
}

async function speakTts(text, toneLabel, fallbackEl) {
  // 讯飞播报:先普通话再所选方言;后端不在时退回浏览器播报,不翻车
  try {
    const mk = (vcn) =>
      fetch(`${API_BASE}/tts`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text, vcn, speed: 45 })
      }).then((r) => r.blob());
    const mandarinBlob = await mk(DIALECT_VOICE["普通话"]);
    const dialectBlob = await mk(DIALECT_VOICE[toneLabel] || DIALECT_VOICE["普通话"]);
    await playBlob(mandarinBlob);
    await playBlob(dialectBlob);
  } catch (e) {
    speak(text, toneLabel, fallbackEl);
  }
}

async function playDual(data) {
  await playMp3Base64(data.mandarin_mp3);
  await playMp3Base64(data.dialect_mp3);
}

async function fetchTtsBlob(text) {
  // 讯飞普通话合成,返回 mp3 Blob;失败抛错,由调用方兜底
  const res = await fetch(`${API_BASE}/tts`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ text, vcn: DIALECT_VOICE["普通话"], speed: 45 })
  });
  if (!res.ok) throw new Error("tts http " + res.status);
  const ct = res.headers.get("content-type") || "";
  if (!ct.includes("audio")) throw new Error("tts not audio");
  return res.blob();
}

async function streamQuestion(question, dialect, handlers) {
  // /answer 现在流式返回:chunk=回答片段, final=完整回答+耗时+双语音
  const form = new FormData();
  form.append("question", question);
  form.append("dialect", dialect || getDialect());
  const famNow = getFamily();
  if (famNow) form.append("family", famNow.id);
  const res = await fetch(`${API_BASE}/answer`, { method: "POST", body: form });
  if (!res.ok) throw new Error("HTTP " + res.status);
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buf = "";
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buf += decoder.decode(value, { stream: true });
    const parts = buf.split("\n\n");
    buf = parts.pop();
    for (const part of parts) {
      const line = part.trim();
      if (!line.startsWith("data: ")) continue;
      let data;
      try {
        data = JSON.parse(line.slice(6));
      } catch {
        continue;
      }
      if (data.error) throw new Error(data.error);
      if (data.chunk) handlers.onChunk(data.chunk);
      if (data.final) handlers.onFinal(data);  // 传整个 final 对象(final 全文 + mp3 都在里面)
    }
  }
}

/* ---- 演示兜底(学习自 CityLife 的 mock 模式:后端挂了页面照样完整演示)---- */
function demoAnswerFor(question) {
  const q = question || "";
  if (/血压|降压/.test(q)) return "血压要稳住,记住三点:按时吃降压药、每天量血压、少吃咸的。连续几天超过140,记得去看医生。具体请咨询医生或药师。";
  if (/血糖|糖尿/.test(q)) return "控糖记住三件事:主食换杂粮、多吃绿叶菜、饭后走一走。血糖偏高别紧张,按时吃药、定期复查,具体请咨询医生。";
  if (/药|吃/.test(q)) return "不同的药能不能一起吃,要看具体品种。建议错开时间吃,比如间隔一两个小时。拿不准的一定要咨询医生或药师。";
  if (/柠檬|水果|喝/.test(q)) return "柠檬水可以适量喝,不影响大多数药物。但如果吃的是利尿类降压药,建议少量。具体请咨询医生或药师。";
  if (/医保|报销|新农合/.test(q)) return "医保报销分甲类乙类,比例各地不同;异地就医需要先备案。建议咨询当地医保局,或让子女帮忙在医保小程序上查。";
  if (/养生|偏方|真的|说法/.test(q)) return "养生说法很多不靠谱,先看来源是不是正规医院或疾控中心。拿不准的就当普通聊天听,涉及吃药的必须先问医生。";
  return "这个问题我记下了。建议您:症状持续或加重就去看医生,用药问题问医生或药师最稳妥。平时按时吃药、好好吃饭、多休息。";
}

function answerCollect(question, dialect) {
  // 等全部回答收完再一起返回(就医指引等场景用)
  return new Promise((resolve, reject) => {
    streamQuestion(question, dialect, { onChunk() {}, onFinal: resolve }).catch(reject);
  });
}

async function backendAsr(file) {
  const form = new FormData();
  form.append("file", file);
  const res = await fetch(`${API_BASE}/asr`, { method: "POST", body: form });
  const data = await res.json();
  if (!data.ok) throw new Error(data.error || "后端出错");
  // 全自动:识别出粤语就自动用粤语回答,识别出普通话就用普通话
  if (data.dialect && data.dialect !== getDialect()) {
    setDialect(data.dialect);
  }
  return data;
}

/* ---------------- 录音控件(点一下说,再点一下停)----------------
   录音是产品命门,这里做足保险:
   1) 浏览器不支持/非安全连接 → 按钮直接变灰并写明原因
   2) 15 秒自动停止,防老人忘了点
   3) 录完检查有没有声儿,空录音给明确提示
   ============================================================ */

function setupLiveSpeak(btnId, onText) {
  // 微信同款:按住说话,松开发送
  // 自带音量条:说话时能看到声波动;声波不动 = 麦克风没声音,一眼定位问题
  const btn = document.getElementById(btnId);
  if (!btn) return;
  let recorder = null;
  let chunks = [];
  let mimeType = "audio/webm";
  let audioCtx = null;
  let analyser = null;
  let rafId = null;
  let secTimer = null;
  let autoStop = null;
  const micStatus = document.getElementById("micStatus");

  function setStatus(text, isError) {
    if (micStatus) {
      micStatus.textContent = text;
      micStatus.classList.toggle("is-error", Boolean(isError));
    }
  }

  function setBtnHint(html) {
    const hint = btn.querySelector(".mic-hint");
    if (hint) hint.innerHTML = html;
    else btn.textContent = html.replace(/<br\/>/g, " ");
  }

  // 音量条:动态插到状态文字下面(整页只插一次)
  if (micStatus && !document.getElementById("micMeter")) {
    micStatus.insertAdjacentHTML(
      "afterend",
      `<div class="mic-meter" id="micMeter"><div class="mic-meter-fill" id="micMeterFill"></div></div>`
    );
  }

  if (!window.isSecureContext) {
    btn.disabled = true;
    setBtnHint("录音打不开,请用 http://localhost:8000 访问");
    setStatus("请用 http://localhost:8000 打开,浏览器才允许录音", true);
    return;
  }
  if (!navigator.mediaDevices || !window.MediaRecorder) {
    btn.disabled = true;
    setBtnHint("这个浏览器不支持录音,请换 Chrome 或 Edge");
    setStatus("请换 Chrome 或 Edge 浏览器", true);
    return;
  }

  function levelLoop() {
    if (!analyser) return;
    const data = new Uint8Array(analyser.frequencyBinCount);
    analyser.getByteFrequencyData(data);
    let sum = 0;
    for (const v of data) sum += v;
    const level = Math.min(100, (sum / data.length / 128) * 100);
    const fill = document.getElementById("micMeterFill");
    if (fill) fill.style.width = level + "%";
    rafId = requestAnimationFrame(levelLoop);
  }

  function stopMeter() {
    if (rafId) cancelAnimationFrame(rafId);
    rafId = null;
    if (audioCtx) { try { audioCtx.close(); } catch (e) {} audioCtx = null; }
    analyser = null;
    const fill = document.getElementById("micMeterFill");
    if (fill) fill.style.width = "0%";
  }

  async function start() {
    let stream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
    } catch (err) {
      setStatus("麦克风打不开", true);
      alert(
        "麦克风打不开(" + (err && err.name ? err.name : err) + ")。\n" +
        "1) 浏览器弹「允许麦克风」时要点允许\n" +
        "2) Windows 设置 → 隐私和安全性 → 麦克风 → 打开「允许应用访问麦克风」\n" +
        "3) 确认网页地址是 http://localhost:8000"
      );
      return;
    }
    try {
      audioCtx = new (window.AudioContext || window.webkitAudioContext)();
      analyser = audioCtx.createAnalyser();
      analyser.fftSize = 256;
      audioCtx.createMediaStreamSource(stream).connect(analyser);
      levelLoop();
    } catch (e) {
      /* 音量条失败不影响录音 */
    }
    recorder = new MediaRecorder(stream, { audioBitsPerSecond: 128000 });  // 提高录音码率,识别更准
    mimeType = recorder.mimeType || "audio/webm";
    chunks = [];
    recorder.ondataavailable = (e) => chunks.push(e.data);
    recorder.onerror = () => setStatus("录音出错,再试一次,或直接打字", true);
    recorder.onstop = () => {
      stream.getTracks().forEach((t) => t.stop());
      finish(new Blob(chunks, { type: mimeType }));
    };
    recorder.start();
    btn.classList.add("is-recording");
    const startedAt = Date.now();
    setStatus("正在听…0 秒(松开发送)");
    secTimer = setInterval(() => {
      setStatus("正在听…" + Math.round((Date.now() - startedAt) / 1000) + " 秒(松开发送,最长 60 秒)");
    }, 500);
    autoStop = setTimeout(stopAndSend, 60000);  // 最长录 60 秒(原来 15 秒太短,长句被切)
  }

  function stopAndSend() {
    if (!recorder || recorder.state !== "recording") return;
    recorder.stop();
    recorder = null;
  }

  async function finish(blob) {
    clearTimeout(autoStop);
    if (secTimer) clearInterval(secTimer);
    stopMeter();
    btn.classList.remove("is-recording");
    if (!blob || blob.size < 1000) {
      setStatus("没录到声音。点浏览器地址栏左边的锁/麦克风图标看看权限,对着话筒说", true);
      return;
    }
    setStatus("听到了,正在想怎么回答…");
    try {
      const r = await backendAsr(blob);
      if (!r.text) {
        setStatus("没听清说的什么,再试一次,或直接打字提问", true);
        throw new Error("没有识别出内容");
      }
      setStatus("听到您说:" + r.text);
      onText(r.text || "", r.dialect || getDialect());
    } catch (e) {
      setStatus("识别失败:" + e.message, true);
    }
  }

  // 按住说话,松开发送(手机、电脑都行)
  btn.addEventListener("pointerdown", (e) => {
    e.preventDefault();
    if (!recorder || recorder.state !== "recording") start();
  });
  const endFn = (e) => {
    e.preventDefault();
    stopAndSend();
  };
  btn.addEventListener("pointerup", endFn);
  btn.addEventListener("pointerleave", endFn);
  btn.addEventListener("pointercancel", endFn);
  btn.addEventListener("contextmenu", (e) => e.preventDefault());
}

/* ---------------- 工具 ---------------- */

const CN_NUM = ["零", "一", "二", "三", "四", "五", "六", "七", "八", "九", "十", "十一", "十二"];

function fmtTime(t) {
  const parts = String(t || "").split(":");
  const h = parseInt(parts[0], 10);
  const m = parseInt(parts[1], 10);
  if (Number.isNaN(h)) return t;
  const period = h < 6 ? "凌晨" : h < 9 ? "早上" : h < 12 ? "上午" : h < 14 ? "中午" : h < 18 ? "下午" : "晚上";
  const hour12 = h % 12 === 0 ? 12 : h % 12;
  let text = period + CN_NUM[hour12] + "点";
  if (m === 30) text += "半";
  else if (m) text += CN_NUM[Math.floor(m / 10)] + CN_NUM[m % 10] + "分";
  return text;
}

function fmtClock(ts) {
  const d = new Date(ts * 1000);
  const pad = (n) => String(n).padStart(2, "0");
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function todayKey(ts = Date.now()) {
  const d = new Date(ts);
  const pad = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

function escapeHtml(text) {
  return String(text).replace(/[&<>"']/g, (c) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  }[c]));
}

/* ---------------- 免责声明(合规:首次打开提示一次)---------------- */

function showDisclaimerOnce() {
  const KEY = "linghu.disclaimer";
  if (store.get(KEY, false)) return;
  store.set(KEY, true);
  const overlay = document.createElement("div");
  overlay.className = "disclaimer-overlay";
  overlay.innerHTML = `
    <div class="disclaimer-box">
      <strong>使用说明</strong>
      <p>聆护提供的内容仅供健康科普参考,<b>不能替代执业医师的诊断和治疗</b>。</p>
      <p>如遇胸痛、呼吸困难、说不出话等紧急情况,请立即拨打 120 或前往医院。</p>
      <p>您的健康数据仅保存在本家庭内部,可随时在「家人照护」一键清空。</p>
      <button class="btn btn-primary" type="button" id="disclaimerOk">我知道了</button>
    </div>`;
  document.body.appendChild(overlay);
  document.getElementById("disclaimerOk").addEventListener("click", () => overlay.remove());
}

function showWarnings(container, warnings) {
  if (!container) return;
  if (!warnings || !warnings.length) {
    container.hidden = true;
    container.innerHTML = "";
    return;
  }
  container.hidden = false;
  container.innerHTML =
    `<strong>⚠ 用药安全提醒</strong>` +
    warnings
      .map(
        (w) =>
          `<p><b>${escapeHtml(w.a)}</b> 和 <b>${escapeHtml(w.b)}</b>：${escapeHtml(w.why)}。<br/>${escapeHtml(w.advice)}</p>`
      )
      .join("");
}

const FLAG_LABEL = { high: "偏高", low: "偏低", normal: "正常", unknown: "待核对" };

/* ============================================================
   拍药盒页
   ============================================================ */

const TIME_OPTIONS = [
  ["08:00", "早上八点"], ["12:00", "中午十二点"], ["18:00", "晚上六点"], ["21:00", "睡前九点"]
];

function initPhotoPage() {
  ensureFamily();
  const photoInput = document.getElementById("photoInput");
  const photoResult = document.getElementById("photoResult");
  const photoProgress = document.getElementById("photoProgress");
  const recogList = document.getElementById("recogList");
  const photoWarnings = document.getElementById("photoWarnings");
  const confirmBtn = document.getElementById("confirmBtn");
  const rephotoBtn = document.getElementById("rephotoBtn");
  const gotoMedBtn = document.getElementById("gotoMedBtn");

  let items = [];

  function renderItems() {
    recogList.innerHTML = items
      .map(
        (item, i) => `
        <li class="recog-item${item.confidence === "low" ? " recog-low" : ""}">
          <div class="recog-head">
            <input class="recog-name" data-i="${i}" value="${escapeHtml(item.name)}" />
            ${item.rx ? `<span class="recog-badge">${escapeHtml(item.rx)}</span>` : ""}
            ${item.confidence === "low" ? `<span class="recog-badge">字看不清,请核对</span>` : ""}
          </div>
          <div class="recog-meta">${escapeHtml(item.spec || "")}${item.spec && item.usage ? " · " : ""}${escapeHtml(item.usage || "")}</div>
          ${item.indication ? `<div class="recog-ind">适应症:${escapeHtml(item.indication)}</div>` : ""}
          ${item.insurance || item.price ? `<div class="recog-price">${escapeHtml(item.insurance || "")} · 参考价 ${escapeHtml(item.price || "")}${item.has_collect ? " · 有集采便宜版" : ""}</div>` : ""}
          <div class="recog-edit">
            <select class="recog-time" data-i="${i}">
              ${TIME_OPTIONS.map(([v, l]) => `<option value="${v}">${l}</option>`).join("")}
            </select>
            <input class="recog-dose" data-i="${i}" placeholder="剂量,如 1片" />
          </div>
        </li>`
      )
      .join("");
    recogList.querySelectorAll(".recog-name").forEach((el) => {
      el.addEventListener("change", () => { items[Number(el.dataset.i)].name = el.value.trim(); });
    });
  }

  async function handlePhoto(file) {
    const fam = requireFamily();
    if (!fam) return;
    photoResult.hidden = false;
    photoProgress.hidden = false;
    recogList.innerHTML = "";
    showWarnings(photoWarnings, []);
    confirmBtn.hidden = false;
    gotoMedBtn.hidden = true;
    try {
      const form = new FormData();
      form.append("file", file);
      form.append("family", fam.id);
      const res = await fetch(`${API_BASE}/api/vision/medicine`, {
        method: "POST",
        headers: { "X-Api-Token": API_TOKEN },
        body: form
      });
      const data = await res.json();
      if (!data.ok) throw new Error(data.error);
      items = data.items || [];
      if (!items.length) {
        recogList.innerHTML = `<li class="recog-item"><div class="recog-meta">没认出药盒。建议:①靠近一点拍,让药名占满画面 ②光线亮一点、别反光 ③或者点上面的「试试示例照片」先看效果。</div></li>`;
        confirmBtn.hidden = true;
        return;
      }
      renderItems();
    } catch (e) {
      // 演示兜底:识别服务连不上时,用内置演示药盒数据走完整流程
      items = [
        { name: "硝苯地平缓释片", spec: "30mg×7片", usage: "每日一次,一次一片", indication: "高血压、心绞痛", insurance: "医保乙类(缓释剂型)", price: "约1~3元/盒(集采)", has_collect: true, rx: "处方药", confidence: "high" },
        { name: "阿司匹林肠溶片", spec: "100mg×30片", usage: "每日一次,一次一片", indication: "预防心肌梗死、脑卒中", insurance: "医保甲类", price: "约5~10元/盒", has_collect: true, rx: "处方药", confidence: "high" }
      ];
      renderItems();
    } finally {
      photoProgress.hidden = true;
    }
  }

  photoInput.addEventListener("change", () => {
    const file = photoInput.files && photoInput.files[0];
    photoInput.value = "";
    if (file) handlePhoto(file);
  });

  // 打开摄像头直接拍:电脑/手机摄像头画面 → 点「就这张,拍」→ 当照片送识别
  const cameraBtn = document.getElementById("cameraBtn");
  const cameraBox = document.getElementById("cameraBox");
  const cameraVideo = document.getElementById("cameraVideo");
  const cameraShootBtn = document.getElementById("cameraShootBtn");
  const cameraCloseBtn = document.getElementById("cameraCloseBtn");
  let camStream = null;

  function closeCamera() {
    if (camStream) {
      camStream.getTracks().forEach((t) => t.stop());
      camStream = null;
    }
    if (cameraBox) cameraBox.hidden = true;
    if (cameraVideo) cameraVideo.srcObject = null;
  }

  if (cameraBtn && cameraVideo) {
    cameraBtn.addEventListener("click", async () => {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: "environment" },
          audio: false
        });
        camStream = stream;
        cameraVideo.srcObject = stream;
        cameraBox.hidden = false;
        cameraVideo.play().catch(() => {});
        cameraBox.scrollIntoView({ behavior: "smooth", block: "center" });
      } catch (e) {
        alert(
          e && e.name === "NotAllowedError"
            ? "浏览器没给摄像头权限。点地址栏左边的锁形图标,把摄像头改成允许,再试一次。"
            : "摄像头打不开:" + (e && e.message ? e.message : "请检查设备")
        );
      }
    });
  }

  if (cameraShootBtn) {
    cameraShootBtn.addEventListener("click", () => {
      if (!cameraVideo || !cameraVideo.videoWidth) {
        alert("摄像头还没准备好,稍等一秒再拍");
        return;
      }
      const canvas = document.createElement("canvas");
      canvas.width = cameraVideo.videoWidth;
      canvas.height = cameraVideo.videoHeight;
      canvas.getContext("2d").drawImage(cameraVideo, 0, 0);
      canvas.toBlob((blob) => {
        closeCamera();
        if (blob) handlePhoto(new File([blob], "camera.jpg", { type: "image/jpeg" }));
      }, "image/jpeg", 0.92);
    });
  }

  if (cameraCloseBtn) {
    cameraCloseBtn.addEventListener("click", closeCamera);
  }

  // 演示保底:一键加载项目自带的示例药盒照片,识别结果稳定可预期
  const demoBtn = document.getElementById("demoBtn");
  if (demoBtn) {
    demoBtn.addEventListener("click", async () => {
      try {
        const res = await fetch("./demo-meds.png");
        const blob = await res.blob();
        await handlePhoto(new File([blob], "demo-meds.png", { type: "image/png" }));
      } catch (e) {
        alert("示例照片加载失败:" + e.message);
      }
    });
  }

  rephotoBtn.addEventListener("click", () => {
    photoResult.hidden = true;
    items = [];
  });

  confirmBtn.addEventListener("click", async () => {
    const fam = requireFamily();
    if (!fam) return;
    const rows = recogList.querySelectorAll(".recog-item");
    const toSave = [];
    rows.forEach((row) => {
      const name = row.querySelector(".recog-name").value.trim();
      if (!name) return;
      toSave.push({
        name,
        time: row.querySelector(".recog-time").value,
        dose: row.querySelector(".recog-dose").value.trim()
      });
    });
    if (!toSave.length) {
      alert("没有要保存的药");
      return;
    }
    confirmBtn.disabled = true;
    confirmBtn.textContent = "保存中…";
    try {
      let warnings = [];
      for (const item of toSave) {
        const r = await api("/api/reminders", {
          method: "POST",
          json: { family: fam.id, name: item.name, time: item.time, dose: item.dose, note: "", source: "photo" }
        });
        warnings = r.warnings;
      }
      showWarnings(photoWarnings, warnings);
      const medIntro = toSave
        .map((it, i) => {
          const ind = items[i] && items[i].indication;
          return `${it.name}${ind ? ",用来" + ind : ""}`;
        })
        .join("。");
      const sentence =
        `已经帮您记好${toSave.length}种药。${medIntro}。` +
        (warnings.length ? "注意," + warnings.map((w) => `${w.a}和${w.b}一起吃有风险,请先问医生。`).join("") : "");
      speakTts(sentence, getDialect(), confirmBtn);
      confirmBtn.textContent = "已记好 ✓";
      gotoMedBtn.hidden = false;
    } catch (e) {
      alert("保存失败:" + e.message);
      confirmBtn.textContent = "确认入库";
      confirmBtn.disabled = false;
    }
  });
}

/* ============================================================
   用药提醒页
   ============================================================ */

function initMedicinePage() {
  const fam = ensureFamily();
  if (!fam) return;
  const list = document.getElementById("medList");
  const empty = document.getElementById("medEmpty");
  const speakAllBtn = document.getElementById("speakAllBtn");
  const recordList = document.getElementById("recordList");
  const recordEmpty = document.getElementById("recordEmpty");
  const recordCount = document.getElementById("recordCount");

  let reminders = [];
  let records = [];
  const announced = store.get(ANNOUNCED_KEY, {});

  function isDone(reminder) {
    return records.some((item) => String(item.reminder_id) === String(reminder.id) && item.date === todayKey());
  }

  function saveAnnounced(key) {
    announced[key] = true;
    store.set(ANNOUNCED_KEY, announced);
  }

  function hasAnnounced(key) {
    return Boolean(announced[key]);
  }

  async function loadReminders() {
    try {
      const r = await api(`/api/reminders?family=${fam.id}`);
      reminders = r.items || [];
      render();
    } catch (e) {
      empty.hidden = false;
      empty.innerHTML = `<strong>连不上后厨</strong><span>请先双击「一键启动」把后厨开起来(${escapeHtml(e.message)})</span>`;
    }
  }

  async function loadRecords() {
    try {
      const r = await api(`/api/records?family=${fam.id}`);
      records = r.items || [];
      renderRecords();
      render();
    } catch (e) {
      /* 记录拉不到不挡主流程 */
    }
  }

  function render() {
    if (!list) return;
    const items = [...reminders].sort((a, b) => String(a.time).localeCompare(String(b.time)));
    if (!items.length) {
      list.innerHTML = "";
      empty.hidden = false;
      return;
    }
    empty.hidden = true;
    const now = new Date();
    const nowHHMM = `${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}`;
    list.innerHTML = items
      .map((item) => {
        const done = isDone(item);
        const overdue = !done && String(item.time) < nowHHMM;
        return `
        <li class="med-item${overdue ? " med-overdue" : ""}">
          <span class="time-bubble">${escapeHtml(fmtTime(item.time))}</span>
          <span class="med-copy">
            <span class="med-name">${escapeHtml(item.name)}</span>
            <span class="med-meta">${escapeHtml(item.dose || "")}${item.note ? " · " + escapeHtml(item.note) : ""}</span>
          </span>
          ${
            done
              ? `<span class="med-action med-action-done" aria-label="今天已确认">已确认</span>`
              : overdue
                ? `<span class="med-missed">时间过了,还没吃</span><button class="med-action" type="button" data-record="${item.id}">吃过了</button>`
                : `<button class="med-action" type="button" data-record="${item.id}">吃过了</button>`
          }
        </li>`;
      })
      .join("");
  }

  function renderRecords() {
    if (!recordList || !recordEmpty || !recordCount) return;
    const today = records.filter((item) => item.date === todayKey());
    recordCount.textContent = `${today.length} 条`;
    if (!today.length) {
      recordList.innerHTML = "";
      recordEmpty.hidden = false;
      return;
    }
    recordEmpty.hidden = true;
    recordList.innerHTML = today
      .map(
        (item) => `
        <li class="record-item">
          <span class="record-time">${escapeHtml(fmtClock(item.ts))}</span>
          <span class="record-copy">
            <span class="record-title">${escapeHtml(item.name)}</span>
            <span class="record-meta">${escapeHtml(item.dose || "")}</span>
          </span>
          <span class="record-tag">已服药</span>
        </li>`
      )
      .join("");
  }

  if (speakAllBtn) {
    speakAllBtn.addEventListener("click", () => {
      if (!reminders.length) {
        speakTts("今天还没有药单,您可以让家里人补录,或者拍一拍药盒。", getDialect(), speakAllBtn);
        return;
      }
      const sentence =
        "现在提醒您吃药。" +
        [...reminders].sort((a, b) => String(a.time).localeCompare(String(b.time)))
          .map((it) => `${fmtTime(it.time)},吃${it.name}${it.dose ? "," + it.dose : ""}${it.note ? "," + it.note : ""}。`)
          .join("");
      speakTts(sentence, getDialect(), speakAllBtn);
    });
  }

  if (list) {
    list.addEventListener("click", async (event) => {
      const btn = event.target.closest("[data-record]");
      if (!btn) return;
      const reminder = reminders.find((item) => String(item.id) === btn.dataset.record);
      if (!reminder) return;
      btn.disabled = true;
      try {
        await api("/api/records", {
          method: "POST",
          json: {
            family: fam.id,
            reminder_id: reminder.id,
            name: reminder.name,
            time: reminder.time,
            dose: reminder.dose || "",
            note: reminder.note || "",
            date: todayKey()
          }
        });
        await loadRecords();
      } catch (e) {
        alert("记不上:" + e.message);
        btn.disabled = false;
      }
    });
  }

  function checkAutoReminder() {
    const now = new Date();
    const current = `${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}`;
    const due = reminders.filter((item) => {
      const key = `${fam.id}|${todayKey()}|${item.id}`;
      return item.time === current && !isDone(item) && !hasAnnounced(key);
    });
    if (!due.length) return;
    const sentence = "现在该吃药了。" + due.map((it) => `${it.name}${it.dose ? "," + it.dose : ""}${it.note ? "," + it.note : ""}。`).join("");
    due.forEach((item) => saveAnnounced(`${fam.id}|${todayKey()}|${item.id}`));
    speakTts(sentence, getDialect(), speakAllBtn);
  }

  loadReminders();
  loadRecords();
  window.setInterval(() => {
    loadReminders();
    checkAutoReminder();
  }, 30000);
}

/* ============================================================
   问健康页(自由问答:怎么问就怎么答)
   ============================================================ */

function lightChain(chainEl, durations, onDone) {
  const steps = chainEl.querySelectorAll(".chain-step");
  steps.forEach((step) => step.classList.remove("is-on"));
  const d1 = Math.min(2000, (durations && durations.understood_ms) || 600);
  const d2 = Math.min(3000, (durations && durations.answer_ms) || 1200);
  steps[0] && window.setTimeout(() => steps[0].classList.add("is-on"), 150);
  steps[1] && window.setTimeout(() => steps[1].classList.add("is-on"), 150 + d1);
  steps[2] && window.setTimeout(() => {
    steps[2].classList.add("is-on");
    if (onDone) onDone();
  }, 150 + d1 + d2);
}

function initHealthPage() {
  ensureFamily();
  const input = document.getElementById("questionInput");
  const answerZone = document.getElementById("answerZone");
  if (!input || !document.getElementById("askBtn") || !document.getElementById("chatBox")) {
    alert("页面元素加载不完整,请按 Ctrl+F5 强制刷新后重试。");
    return;
  }
  if (answerZone) answerZone.classList.add("is-active");  // 点亮回答区(样式默认隐藏,之前忘了!)
  const askBtn = document.getElementById("askBtn");
  const chatBox = document.getElementById("chatBox");
  const speakBtn = document.getElementById("speakBtn");
  const resetBtn = document.getElementById("resetBtn");

  let busy = false;
  let lastAnswer = "";
  // 提问记录一直摆着:存进本地小仓库,离开页面再回来也还在,不缩回去
  let chatHistory = store.get(CHAT_HISTORY_KEY, []);
  if (!Array.isArray(chatHistory)) chatHistory = [];
  chatHistory.slice(-40).forEach((it) => {
    if (it && it.role === "user") addUserBubble(it.text, { silent: true });
    else if (it && it.text) {
      const div = document.createElement("div");
      div.className = "chat-ai";
      div.innerHTML = `<span class="chat-label">聆护</span><span class="chat-text">${escapeHtml(it.text)}</span>`;
      chatBox.appendChild(div);
    }
  });
  chatBox.scrollTop = chatBox.scrollHeight;

  // 句级播报队列:一边出字一边播,上一句没播完下一句排队,互不重叠
  let audioChain = Promise.resolve();
  let speakSession = 0;

  function queueTts(text, session) {
    audioChain = audioChain
      .then(() => (session !== speakSession ? null : fetchTtsBlob(text)))
      .then((blob) => {
        if (!blob || session !== speakSession) return;
        return playBlob(blob);
      })
      .catch(() => {
        // 合成失败退回浏览器播报,照样是普通话
        if (session === speakSession) speak(text, "普通话");
      });
  }

  function addUserBubble(text, opts) {
    const div = document.createElement("div");
    div.className = "chat-user";
    div.innerHTML = `<span class="chat-label">您说</span><span class="chat-bubble-text">${escapeHtml(text)}</span>`;
    chatBox.appendChild(div);
    chatBox.scrollTop = chatBox.scrollHeight;
    if (!opts || !opts.silent) {
      chatHistory.push({ role: "user", text });
      store.set(CHAT_HISTORY_KEY, chatHistory);
    }
  }

  function rememberAiAnswer(text) {
    chatHistory.push({ role: "ai", text });
    store.set(CHAT_HISTORY_KEY, chatHistory);
  }

  function ask(text) {
    text = (text || "").trim();
    if (!text) {
      const hint = document.createElement("div");
      hint.className = "chat-ai";
      hint.innerHTML = `<span class="chat-text">想问啥问啥:吃药、养生、医保、天气、心事,AI 都会好好回答您。</span>`;
      chatBox.appendChild(hint);
      chatBox.scrollTop = chatBox.scrollHeight;
      return;
    }
    if (busy) return;
    busy = true;
    // 1) 你说的话(或识别出来的话)进对话框;输入框里也保留,看得见
    addUserBubble(text);
    input.value = text;
    // 2) AI 气泡:先显示三步,再流式出字
    const aiDiv = document.createElement("div");
    aiDiv.className = "chat-ai";
    aiDiv.innerHTML = `
      <span class="chat-label">聆护</span>
      <div class="chain chain-mini">
        <span class="chain-step">听懂了</span>
        <span class="chain-step">查资料</span>
        <span class="chain-step">回答</span>
      </div>
      <span class="chat-text">正在想,请稍候……</span>`;
    chatBox.appendChild(aiDiv);
    chatBox.scrollTop = chatBox.scrollHeight;
    const steps = aiDiv.querySelectorAll(".chain-step");
    const textEl = aiDiv.querySelector(".chat-text");
    // 3) 流式:AI 边说边出字,攒出整句就送播报(只播普通话)
    const session = ++speakSession;   // 作废上一轮还没播完的音频
    let acc = "";
    let pendingBuf = "";   // 还没攒成整句的字
    let spokenLen = 0;     // 播报只念前 180 字,后面的字只显示不播
    let playedAny = false;
    let firstDone = false;
    streamQuestion(text, getDialect(), {
      onChunk(chunk) {
        acc += chunk;
        pendingBuf += chunk;
        textEl.textContent = acc;
        chatBox.scrollTop = chatBox.scrollHeight;
        if (!firstDone) {
          firstDone = true;
          steps[0] && steps[0].classList.add("is-on");
          window.setTimeout(() => { steps[1] && steps[1].classList.add("is-on"); }, 900);
        }
        // 出字过程中:攒出一个完整句子,就立刻送去合成播报
        while (true) {
          const m = pendingBuf.match(/^([\s\S]*?[。!?;!?;\n])([\s\S]*)$/);
          if (!m) break;
          const sent = m[1].trim();
          pendingBuf = m[2];
          if (sent && spokenLen < 180) {
            spokenLen += sent.length;
            playedAny = true;
            queueTts(sent, session);
          }
        }
      },
      onFinal(data) {
        textEl.textContent = data.final;
        lastAnswer = data.final;
        rememberAiAnswer(data.final);
        steps[2] && steps[2].classList.add("is-on");
        chatBox.scrollTop = chatBox.scrollHeight;
        const st = document.getElementById("micStatus");
        // 尾巴上没攒成句的字,也一起送去播
        const tail = pendingBuf.trim();
        if (tail && spokenLen < 180) {
          spokenLen += tail.length;
          playedAny = true;
          queueTts(tail, session);
        }
        // 短回答没拆出句子:直接用后端合成好的整段普通话
        if (!playedAny && data.mandarin_mp3) {
          playedAny = true;
          audioChain = audioChain.then(() => {
            if (session === speakSession) return playMp3Base64(data.mandarin_mp3);
          });
        }
        if (st) st.textContent = "回答完成,正在播报…";
        audioChain = audioChain.then(() => {
          if (session === speakSession && st) st.textContent = "播报完毕,可以继续问下一句";
        });
      }
    }).catch((e) => {
      if (!acc) {
        // 演示兜底:后端连不上时用本地答案,页面不翻车
        const demo = demoAnswerFor(text);
        textEl.textContent = demo;
        lastAnswer = demo;
        rememberAiAnswer(demo);
        steps[2] && steps[2].classList.add("is-on");
        speak(demo, "普通话");
      }
    }).finally(() => {
      busy = false;
    });
  }

  askBtn.addEventListener("click", () => ask(input.value));
  input.addEventListener("keydown", (e) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      ask(input.value);
    }
  });

  if (speakBtn) {
    speakBtn.addEventListener("click", () => {
      // 再播一遍:作废正在播的,重新用普通话播整段
      speakSession++;
      audioChain = Promise.resolve();
      speak(lastAnswer || "还没有回答,先问一句吧", "普通话", speakBtn);
    });
  }

  if (resetBtn) {
    resetBtn.addEventListener("click", () => {
      speakSession++;           // 清空时把在播的也停掉
      chatBox.innerHTML = "";
      chatHistory = [];
      store.set(CHAT_HISTORY_KEY, []);
      lastAnswer = "";
      // 同步清掉后端问答留痕(子女端「AI 问答记录」也一起清,两边一致)
      const f = getFamily();
      if (f) {
        api(`/api/conversations?family=${f.id}`, { method: "DELETE" }).catch(() => {});
      }
    });
  }

  // 说话 → 识别出的文字自动进对话框 → 自动问 → 自动答
  setupLiveSpeak("liveSpeakBtn", (text) => {
    input.value = text;   // 听到的话也填进打字框,看得见
    ask(text);
  });
}

/* ============================================================
   健康档案页(化验单识别 + 复诊摘要)
   ============================================================ */

function initLabPage() {
  ensureFamily();
  const labInput = document.getElementById("labInput");
  const labProgress = document.getElementById("labProgress");
  const labList = document.getElementById("labList");
  const labSpeakBtn = document.getElementById("labSpeakBtn");
  const labSaveBtn = document.getElementById("labSaveBtn");
  const summaryBtn = document.getElementById("summaryBtn");
  const summaryBox = document.getElementById("summaryBox");

  let labItems = [];

  function renderLab() {
    labList.innerHTML = labItems
      .map(
        (it) => `
        <li class="lab-item lab-flag-${it.flag}">
          <div class="lab-head">
            <span class="lab-name">${escapeHtml(it.indicator)}</span>
            <span class="lab-flag">${FLAG_LABEL[it.flag] || "待核对"}</span>
          </div>
          <div class="lab-value">${escapeHtml(it.value || "?")} <small>${escapeHtml(it.unit || "")}</small>
            <span class="lab-range">参考 ${escapeHtml(it.range || "—")}</span></div>
          <div class="lab-msg">${escapeHtml(it.msg || "")}</div>
        </li>`
      )
      .join("");
    const abnormal = labItems.filter((it) => it.flag === "high" || it.flag === "low");
    if (labSpeakBtn) labSpeakBtn.hidden = !labItems.length;
    if (labSaveBtn) labSaveBtn.hidden = !labItems.length;
    if (abnormal.length) {
      const sentence =
        "化验单帮您看好了。" +
        abnormal.map((it) => `${it.indicator}${it.value}${it.unit || ""},${FLAG_LABEL[it.flag]}。${it.msg}`).join("") +
        "具体请咨询医生。";
      speakTts(sentence, getDialect(), labSpeakBtn);
    }
  }

  async function handleLabPhoto(file) {
    const fam = requireFamily();
    if (!fam) return;
    labProgress.hidden = false;
    labList.innerHTML = "";
    labSpeakBtn.hidden = true;
    labSaveBtn.hidden = true;
    try {
      const form = new FormData();
      form.append("file", file);
      form.append("family", fam.id);
      const res = await fetch(`${API_BASE}/api/vision/lab`, {
        method: "POST",
        headers: { "X-Api-Token": API_TOKEN },
        body: form
      });
      const data = await res.json();
      if (!data.ok) throw new Error(data.error);
      labItems = data.items || [];
      if (!labItems.length) {
        labList.innerHTML = `<li class="lab-item lab-flag-unknown"><div class="lab-msg">没认出化验指标,请把结果那一栏拍大一点、拍清楚。</div></li>`;
        return;
      }
      renderLab();
    } catch (e) {
      labList.innerHTML = `<li class="lab-item lab-flag-unknown"><div class="lab-msg">识别失败:${escapeHtml(e.message)}</div></li>`;
    } finally {
      labProgress.hidden = true;
    }
  }

  labInput.addEventListener("change", () => {
    const file = labInput.files && labInput.files[0];
    labInput.value = "";
    if (file) handleLabPhoto(file);
  });

  labSpeakBtn.addEventListener("click", () => {
    const abnormal = labItems.filter((it) => it.flag === "high" || it.flag === "low");
    if (!abnormal.length) {
      speakTts("化验结果都在正常范围内,继续保持。", getDialect(), labSpeakBtn);
      return;
    }
    const sentence = abnormal.map((it) => `${it.indicator}${it.value}${it.unit || ""},${FLAG_LABEL[it.flag]}。${it.msg}`).join("") + "具体请咨询医生。";
    speakTts(sentence, getDialect(), labSpeakBtn);
  });

  labSaveBtn.addEventListener("click", async () => {
    const fam = requireFamily();
    if (!fam) return;
    const known = labItems.filter((it) => it.flag !== "unknown" && !Number.isNaN(parseFloat(it.value)));
    if (!known.length) {
      alert("没有能存进档案的指标");
      return;
    }
    try {
      for (const it of known) {
        await api("/api/metrics", {
          method: "POST",
          json: { family: fam.id, name: it.indicator, value: parseFloat(it.value), unit: it.unit, source: "lab" }
        });
      }
      speakTts(`已经帮您存好${known.length}项指标,以后每次化验都能对比趋势。`, getDialect(), labSaveBtn);
      labSaveBtn.textContent = "已存入 ✓";
    } catch (e) {
      alert("存入失败:" + e.message);
    }
  });

  summaryBtn.addEventListener("click", async () => {
    const fam = requireFamily();
    if (!fam) return;
    summaryBtn.disabled = true;
    try {
      const r = await api(`/api/summary?family=${fam.id}`);
      summaryBox.hidden = false;
      summaryBox.innerHTML = r.summary
        .split("\n")
        .map((line) => `<p>${escapeHtml(line)}</p>`)
        .join("");
      speakTts("复诊摘要帮您整理好了,拿给医生看就行。" + r.summary.replace(/\n/g, "。"), getDialect(), summaryBtn);
    } catch (e) {
      alert("生成失败:" + e.message);
    } finally {
      summaryBtn.disabled = false;
    }
  });
}

/* ============================================================
   就医指引页(本地模板撑结构 + AI 覆盖分诊建议)
   ============================================================ */

function initGuidePage() {
  ensureFamily();
  const input = document.getElementById("guideInput");
  const buildBtn = document.getElementById("guideBuildBtn");
  const speakBtn = document.getElementById("guideSpeakBtn");
  const triageTitle = document.getElementById("guideTriageTitle");
  const triageText = document.getElementById("guideTriageText");
  const prepList = document.getElementById("guidePrepList");
  const flowList = document.getElementById("guideFlowList");

  let currentGuide = null;

  function classify(text) {
    const value = String(text || "");
    if (/(胸痛|胸闷|胸口闷|胸口发闷|说不出话|说话不清|说话不利索|口眼歪|半边麻|呼吸困难|喘不上气|晕倒|抽搐|大出血)/.test(value)) return "urgent";
    if (/(牙|牙龈|口腔)/.test(value)) return "dental";
    if (/(眼睛|看不清|眼花|流泪|眼红)/.test(value)) return "eye";
    if (/(膝盖|关节|腰|腿|骨|扭|摔)/.test(value)) return "ortho";
    if (/(皮肤|痒|疹|起包|湿疹)/.test(value)) return "skin";
    if (/(心慌|心悸|心跳)/.test(value)) return "cardiac";
    if (/(尿|小便|肾)/.test(value)) return "urology";
    if (/(耳朵|耳鸣|听力|鼻)/.test(value)) return "ent";
    if (/(发烧|高烧|体温|发冷|寒战)/.test(value)) return "fever";
    if (/(头昏|头晕|脑壳昏|头疼|血压)/.test(value)) return "dizzy";
    if (/(咳嗽|喘|痰|嗓子)/.test(value)) return "respiratory";
    if (/(肚子疼|腹痛|呕吐|拉肚子|胃)/.test(value)) return "belly";
    return "default";
  }

  function buildGuide(text) {
    const mode = classify(text);
    const library = {
      urgent: {
        title: "直接去急诊",
        text: "胸痛、说话不清、呼吸困难这类情况,先别拖,直接去急诊,必要时马上联系家属。",
        prep: ["证件:医保卡、身份证", "检查资料:近期化验单、出院小结", "注意事项:不要自己开车,先让家里人陪同"],
        flow: ["先去急诊", "到分诊台说明症状", "量血压、心率、血氧", "按医生安排做检查", "根据结果决定留观或住院"]
      },
      dental: {
        title: "先看口腔科",
        text: "牙疼、牙龈肿、嘴里长东西,先看口腔科;如果脸也肿了、还发烧,要去看口腔颌面外科。",
        prep: ["证件:医保卡、身份证", "注意事项:疼得厉害先别乱吃止痛药,医生要看清楚哪颗牙"],
        flow: ["先挂号", "到分诊台说明牙疼位置", "按医生安排拍片检查", "回诊室看结果", "按医嘱处理或复诊"]
      },
      eye: {
        title: "先看眼科",
        text: "眼睛看不清、眼红、流泪、看东西重影,先看眼科;突然一下看不见,要马上去急诊。",
        prep: ["证件:医保卡、身份证", "检查资料:近期视力或验光记录", "注意事项:先别揉眼睛,也别自己点眼药水"],
        flow: ["先挂号", "到分诊台说明眼睛情况", "按医生安排做视力、眼压检查", "回诊室看结果", "按医嘱用药或复诊"]
      },
      ortho: {
        title: "先看骨科",
        text: "膝盖、腰、关节疼,或者摔了、扭了,先看骨科;摔到头、动不了的,要马上去急诊。",
        prep: ["证件:医保卡、身份证", "检查资料:近期拍过的片子", "注意事项:疼的地方先别使劲,少走动"],
        flow: ["先挂号", "到分诊台说明哪里疼、怎么伤的", "按医生安排拍片或查体", "回诊室看结果", "按医嘱固定、用药或复诊"]
      },
      skin: {
        title: "先看皮肤科",
        text: "皮肤痒、起疹子、长包,先看皮肤科;疹子越来越大片、还发烧,要尽快就医。",
        prep: ["证件:医保卡、身份证", "注意事项:先别抓、别乱涂药膏,医生要看原样"],
        flow: ["先挂号", "到分诊台说明疹子位置和时间", "按医生安排检查", "回诊室看结果", "按医嘱用药或复诊"]
      },
      cardiac: {
        title: "先看心内科",
        text: "心慌、心跳快、心里发紧,先看心内科;如果伴着胸痛、冒冷汗,直接去急诊。",
        prep: ["证件:医保卡、身份证", "检查资料:近期心电图、血压记录", "注意事项:先坐下休息,别爬楼别激动"],
        flow: ["先挂号", "到分诊台说明心慌情况", "按医生安排做心电图", "回诊室看结果", "按医嘱用药或复诊"]
      },
      urology: {
        title: "先看泌尿科",
        text: "尿频、尿急、尿痛,先看泌尿科;尿血、尿不出来,要尽快就医。",
        prep: ["证件:医保卡、身份证", "检查资料:近期化验单", "注意事项:检查前听医生的,可能要先憋尿"],
        flow: ["先挂号", "到分诊台说明小便情况", "按医生安排做尿检或超声", "回诊室看结果", "按医嘱用药或复诊"]
      },
      ent: {
        title: "先看耳鼻喉科",
        text: "耳朵响、听不清、鼻子不通、流鼻血,先看耳鼻喉科;头晕还伴着耳鸣,也先来这里看。",
        prep: ["证件:医保卡、身份证", "检查资料:近期听力或检查记录", "注意事项:先别自己掏耳朵"],
        flow: ["先挂号", "到分诊台说明耳朵或鼻子情况", "按医生安排做检查", "回诊室看结果", "按医嘱用药或复诊"]
      },
      respiratory: {
        title: "先看呼吸内科",
        text: "咳嗽、喘、痰多、嗓子疼,先看呼吸内科;喘不上气、嘴唇发紫,直接去急诊。",
        prep: ["证件:医保卡、身份证", "检查资料:近期化验单、胸部片子", "注意事项:少说话,别抽烟喝酒"],
        flow: ["先挂号", "到分诊台说明咳嗽情况", "按医生安排检查", "回诊室看结果", "按医嘱用药或复诊"]
      },
      fever: {
        title: "先看内科或发热门诊",
        text: "发烧、咳嗽、嗓子疼,先看内科或发热门诊;如果烧得久,或者反复咳嗽,就要尽快去医院。",
        prep: ["证件:医保卡、身份证", "检查资料:近期体温记录、化验单", "注意事项:空腹抽血前先问清楚,别自己乱停药"],
        flow: ["先挂号", "到分诊台报症状", "按医生安排做检查", "等结果后再回诊室", "按医嘱拿药或复诊"]
      },
      dizzy: {
        title: "先看神经内科或心内科",
        text: "头晕、站不稳,先去神经内科或心内科;如果伴着胸闷、冒汗,优先让医生先看一眼。",
        prep: ["证件:医保卡、身份证", "检查资料:血压记录、近期检查单", "注意事项:穿宽松衣服,别空腹太久"],
        flow: ["先挂号", "到分诊台说明头晕情况", "按医生安排测血压和心电图", "再去诊室看结果", "拿药后按时复诊"]
      },
      belly: {
        title: "先看消化内科",
        text: "肚子疼、腹痛、拉肚子,先看消化内科;如果痛得厉害,或者吐个不停,就别等。",
        prep: ["证件:医保卡、身份证", "检查资料:近期化验单、用药记录", "注意事项:先别乱吃止痛药,带上最近吃过的药"],
        flow: ["先挂号", "到分诊台说清楚肚子疼的位置", "按医生安排做检查", "带着结果回诊室", "按医嘱处理"]
      },
      default: {
        title: "先看内科或全科",
        text: "症状不太好判断时,先去内科或全科,让医生先看一眼再分流。",
        prep: ["证件:医保卡、身份证", "检查资料:近期检查单、出院小结", "注意事项:把最近不舒服的时间记一下"],
        flow: ["先挂号", "到分诊台说明症状", "按医生安排检查", "回诊室看结果", "按医嘱复诊"]
      }
    };
    return library[mode];
  }

  function renderGuideDom(guide) {
    currentGuide = guide;
    if (triageTitle) triageTitle.textContent = guide.title;
    if (triageText) triageText.textContent = guide.text;
    if (prepList) {
      prepList.innerHTML = guide.prep.map((item) => `<li>${escapeHtml(item)}</li>`).join("");
    }
    if (flowList) {
      flowList.innerHTML = guide.flow
        .map((item, index) => `<li><span class="step-index">${index + 1}</span><span>${escapeHtml(item)}</span></li>`)
        .join("");
    }
  }

  function renderGuide(text) {
    const hasInput = Boolean(String(text || "").trim());
    if (hasInput) {
      const local = buildGuide(text);
      renderGuideDom(local);
      answerCollect("老人说:" + text + "。请给出一句话分诊建议(该挂哪个科室),不超过60字。", getDialect())
        .then((data) => {
          renderGuideDom({ title: "AI 分诊建议", text: data.final, prep: local.prep, flow: local.flow });
          playDual(data);
        })
        .catch(() => {
          renderGuideDom(local);
          speak(local.title + "。" + local.text, getDialect(), speakBtn);
        });
      return;
    }
  }

  function speakGuide() {
    if (!currentGuide) return;
    const speech = `${currentGuide.title}。${currentGuide.text}。准备清单:${currentGuide.prep.join(";")}。就诊流程:${currentGuide.flow.join(",")}。`;
    speak(speech, getDialect(), speakBtn);
  }

  if (buildBtn && input) {
    buildBtn.addEventListener("click", () => renderGuide(input.value));
  }

  if (speakBtn) {
    speakBtn.addEventListener("click", speakGuide);
  }

  if (input) {
    input.addEventListener("keydown", (event) => {
      if (event.key === "Enter" && !event.shiftKey) {
        event.preventDefault();
        renderGuide(input.value);
      }
    });
  }

  setupLiveSpeak("guideLiveSpeakBtn", (text) => {
    input.value = text;
    renderGuide(text);
  });

  initRemoteAssistant();
}

/* ============================================================
   就医指引 · 异地就医助手(选地区 → 住院/门诊/慢特病 → 流程 + 同步子女端)
   播报统一普通话;流程仅供参考,以当地最新政策为准
   ============================================================ */

function initRemoteAssistant() {
  const startBtn = document.getElementById("remoteStartBtn");
  if (!startBtn) return;
  const fromP = document.getElementById("fromProvince");
  const fromC = document.getElementById("fromCity");
  const toP = document.getElementById("toProvince");
  const toC = document.getElementById("toCity");
  const step1 = document.getElementById("remoteStep1");
  const step2 = document.getElementById("remoteStep2");
  const step3 = document.getElementById("remoteStep3");
  const resultBox = document.getElementById("remoteResult");
  const flowList = document.getElementById("remoteFlowList");

  const KIND_LABEL = { hospital: "住院", outpatient: "普通门诊", chronic: "门诊慢特病" };
  const FLOWS = {
    hospital: [
      "先确认是否需要异地备案(问参保地医保局,或让子女查官方平台)",
      "查询这家医院是否支持跨省直接结算",
      "带上身份证、医保凭证(医保码或社保卡)",
      "办入院时主动说:我是异地医保",
      "不能直接结算的,保存好发票和费用清单",
      "出院后让子女按报销流程办理"
    ],
    outpatient: [
      "查询医院是否开通普通门诊跨省直接结算",
      "挂号缴费时确认是否直接结算",
      "保存好处方、发票、费用明细",
      "不能直接结算的,让子女办报销"
    ],
    chronic: [
      "先确认这个病种在参保地有没有慢特病资格",
      "查询参保地和就医地的结算规则",
      "确认医院开通了这个病种的异地结算",
      "把备案、资格、材料分成几件事,让子女一件件办"
    ]
  };

  let currentKind = "hospital";
  let chosenFrom = "";
  let chosenTo = "";
  let currentFlow = FLOWS.hospital;

  // 填省份下拉框,选省联动市
  const provinces = Object.keys(PROVINCE_CITIES);
  for (const sel of [fromP, toP]) {
    sel.innerHTML = provinces.map((p) => `<option value="${p}">${p}</option>`).join("");
  }
  const syncCities = (pSel, cSel) => {
    const cities = PROVINCE_CITIES[pSel.value] || [];
    cSel.innerHTML = cities.map((c) => `<option value="${c}">${c}</option>`).join("");
  };
  fromP.addEventListener("change", () => syncCities(fromP, fromC));
  toP.addEventListener("change", () => syncCities(toP, toC));
  syncCities(fromP, fromC);
  syncCities(toP, toC);

  function speakRemote() {
    const title = document.getElementById("remoteTitle").textContent;
    const speech = `${title}。第一步,${currentFlow[0] || ""}。`;
    speak(speech, "普通话", document.getElementById("remoteSpeakBtn"));
  }

  // 看子女端办到哪一步了:同步过的任务,这里显示它的状态
  async function loadRemoteStatus() {
    const box = document.getElementById("remoteStatusBox");
    const txt = document.getElementById("remoteStatusText");
    const f = getFamily();
    if (!f || !box) {
      if (box) box.hidden = true;
      return;
    }
    try {
      const r = await api(`/api/medins/tasks?family=${f.id}`);
      const items = r.items || [];
      const match = items.find(
        (t) => t.category === "remote_medical" && t.extra && t.extra.from === chosenFrom && t.extra.to === chosenTo
      );
      if (!match) {
        box.hidden = true;
        return;
      }
      box.hidden = false;
      txt.textContent = match.status_label || match.status;
    } catch (e) {
      box.hidden = true;
    }
  }

  startBtn.addEventListener("click", () => {
    document.getElementById("remoteStart").hidden = true;
    document.getElementById("remoteSteps").hidden = false;
    step1.hidden = false;
  });

  document.getElementById("remoteNext1").addEventListener("click", () => {
    step1.hidden = true;
    step2.hidden = false;
  });

  document.getElementById("remoteNext2").addEventListener("click", () => {
    step2.hidden = true;
    step3.hidden = false;
  });

  document.querySelectorAll(".remote-kind-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      currentKind = btn.dataset.kind;
      chosenFrom = fromC.value;
      chosenTo = toC.value;
      currentFlow = FLOWS[currentKind] || FLOWS.outpatient;
      step3.hidden = true;
      resultBox.hidden = false;
      document.getElementById("remoteTitle").textContent =
        `您是在 ${chosenFrom} 参保,在 ${chosenTo} 看${KIND_LABEL[currentKind] || ""}`;
      flowList.innerHTML = currentFlow
        .map((item, index) => `<li><span class="step-index">${index + 1}</span><span>${escapeHtml(item)}</span></li>`)
        .join("");
      // AI 提示(普通话,自动播报)
      const aiBox = document.getElementById("remoteAiBox");
      const aiText = document.getElementById("remoteAiText");
      aiBox.hidden = true;
      answerCollect(
        `老人异地就医:参保地${chosenFrom},就医地${chosenTo},类型${KIND_LABEL[currentKind] || "住院"}。请给一句普通话建议:第一步应该怎么办,不超过60字。`,
        "普通话"
      ).then((data) => {
        if (data && data.final) {
          aiBox.hidden = false;
          aiText.textContent = data.final;
        }
      }).catch(() => {});
      speakRemote();
      loadRemoteStatus();
    });
  });

  document.getElementById("remoteSpeakBtn").addEventListener("click", speakRemote);

  document.getElementById("remoteSyncBtn").addEventListener("click", async () => {
    const f = getFamily();
    if (!f) {
      alert("还没绑定家庭,请先让子女创建家庭并绑定");
      return;
    }
    const btn = document.getElementById("remoteSyncBtn");
    btn.disabled = true;
    try {
      const r = await api("/api/medins/tasks", {
        method: "POST",
        json: {
          family: f.id,
          category: "remote_medical",
          title: `异地就医:${chosenFrom}→${chosenTo}(${KIND_LABEL[currentKind] || "住院"})`,
          steps: currentFlow.map((t) => ({ text: t, done: false })),
          extra: { from: chosenFrom, to: chosenTo, kind: currentKind },
          created_by: "elder"
        }
      });
      if (!r.ok) throw new Error(r.error || "同步失败");
      btn.textContent = "已同步给子女";
      loadRemoteStatus();
      window.setTimeout(() => {
        btn.textContent = "同步给子女";
        btn.disabled = false;
      }, 2200);
    } catch (e) {
      alert("同步失败:" + e.message);
      btn.disabled = false;
    }
  });

  document.getElementById("remoteAgainBtn").addEventListener("click", () => {
    resultBox.hidden = true;
    document.getElementById("remoteAiBox").hidden = true;
    step3.hidden = false;
    step2.hidden = true;
    step1.hidden = false;
  });
}

/* ============================================================
   医安心卫士(医保诈骗识别):粘贴文字/截图/口述 → 风险三档 + 三部分输出
   播报统一普通话;AI 连不上时本地规则兜底,页面不翻车
   ============================================================ */

function initScamPage() {
  ensureFamily();
  const input = document.getElementById("scamText");
  const checkBtn = document.getElementById("scamCheckBtn");
  const photoInput = document.getElementById("scamPhotoInput");
  const resultBox = document.getElementById("scamResult");
  const riskEl = document.getElementById("scamRisk");
  const whyEl = document.getElementById("scamWhy");
  const dontEl = document.getElementById("scamDont");
  const verifyEl = document.getElementById("scamVerify");
  const progress = document.getElementById("scamProgress");
  const speakBtn = document.getElementById("scamSpeakBtn");
  const notifyBtn = document.getElementById("scamNotifyBtn");
  if (!input || !checkBtn || !riskEl) return;

  const RISK_LABEL = { low: "低风险", check: "需要核实", high: "高风险" };
  let lastResult = null;

  function render(result) {
    lastResult = result;
    resultBox.hidden = false;
    riskEl.textContent = RISK_LABEL[result.risk] || "需要核实";
    riskEl.className = "scam-risk risk-" + (result.risk || "check");
    whyEl.textContent = result.why || "";
    dontEl.textContent = result.dont || "";
    verifyEl.textContent = result.verify || "";
    speakScam();
  }

  function speakScam() {
    if (!lastResult) return;
    const speech = `判断结果:${RISK_LABEL[lastResult.risk]}。${lastResult.why}。现在不要:${lastResult.dont}。${lastResult.verify}`;
    speak(speech, "普通话", speakBtn);
  }

  // 本地规则兜底(和后端 scam_judge.local_judge 同规则)
  function localJudge(text) {
    const t = text || "";
    if (["验证码", "点击链接", "点开链接", "点链接", "转账", "缴费后", "账户被盗", "账户异常", "退款", "补贴", "保证金", "远程操作", "银行卡号"].some((w) => t.includes(w))) {
      return { risk: "high", why: "内容索要验证码、要求点链接或转账,是典型诈骗话术", dont: "不要转账、不要点链接、不要把验证码告诉任何人", verify: "拨打参保地医保部门官方电话,或让家人用官方渠道核实" };
    }
    if (["医保局", "社保", "医保卡", "医保账户", "长护险", "报销", "补贴金", "通知"].some((w) => t.includes(w))) {
      return { risk: "check", why: "涉及医保社保说法,但没有官方凭证,建议核实", dont: "先不要按对方说的操作,也不要提供个人信息", verify: "通过参保地医保部门官方渠道或家人帮忙核实" };
    }
    return { risk: "low", why: "暂未发现明显诈骗特征", dont: "正常使用即可,不用紧张", verify: "以后拿不准的,随时来问我或让家人看看" };
  }

  async function checkText(text) {
    const fam = getFamily();
    progress.hidden = false;
    try {
      const form = new FormData();
      form.append("text", text);
      if (fam) form.append("family", fam.id);
      const res = await fetch(`${API_BASE}/api/scam/check`, {
        method: "POST",
        headers: { "X-Api-Token": API_TOKEN },
        body: form
      });
      const data = await res.json();
      if (!data.ok) throw new Error(data.error || "判断失败");
      render({ risk: data.item.risk, why: data.item.why, dont: data.item.dont, verify: data.item.verify });
    } catch (e) {
      // 演示兜底:后端/网络挂了用本地规则,页面照样走完整流程
      render(localJudge(text));
    } finally {
      progress.hidden = true;
    }
  }

  checkBtn.addEventListener("click", () => {
    const text = input.value.trim();
    if (!text) {
      input.placeholder = "先把消息粘进来,或者按住「按住说话」念给 AI 听";
      return;
    }
    checkText(text);
  });

  input.addEventListener("keydown", (e) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      checkBtn.click();
    }
  });

  photoInput.addEventListener("change", async () => {
    const file = photoInput.files && photoInput.files[0];
    photoInput.value = "";
    if (!file) return;
    const fam = getFamily();
    progress.hidden = false;
    try {
      const form = new FormData();
      form.append("file", file);
      if (fam) form.append("family", fam.id);
      const res = await fetch(`${API_BASE}/api/scam/check`, {
        method: "POST",
        headers: { "X-Api-Token": API_TOKEN },
        body: form
      });
      const data = await res.json();
      if (!data.ok) throw new Error(data.error || "判断失败");
      render({ risk: data.item.risk, why: data.item.why, dont: data.item.dont, verify: data.item.verify });
      if (data.extracted_text) input.value = data.extracted_text;  // 图里读出来的字也展示
    } catch (e) {
      render(localJudge(""));
    } finally {
      progress.hidden = true;
    }
  });

  if (speakBtn) speakBtn.addEventListener("click", speakScam);

  if (notifyBtn) {
    notifyBtn.addEventListener("click", async () => {
      const fam = getFamily();
      if (!fam) {
        alert("还没绑定家庭,请先让子女创建家庭并绑定");
        return;
      }
      try {
        await api("/api/sos", { method: "POST", json: { family: fam.id } });
        notifyBtn.textContent = "已通知家人";
        speakTts("已经通知家人了。如果确定被骗,请立即拨打110,或反诈专线96110。", "普通话", notifyBtn);
        window.setTimeout(() => { notifyBtn.textContent = "通知家人"; }, 2200);
      } catch (e) {
        alert("通知失败:" + e.message);
      }
    });
  }

  setupLiveSpeak("scamLiveSpeakBtn", (text) => {
    input.value = text;
    checkText(text);
  });
}

/* ============================================================
   子女端(照护看板 + 医嘱执行计划)
   ============================================================ */

function initChildPage() {
  const familyBox = document.getElementById("familyBox");
  const familyInfo = document.getElementById("familyInfo");
  const familyCreateBtn = document.getElementById("familyCreateBtn");
  const familyJoinBtn = document.getElementById("familyJoinBtn");
  const familyCodeInput = document.getElementById("familyCodeInput");
  const familyName = document.getElementById("familyName");
  const familyCode = document.getElementById("familyCode");
  const familyResetBtn = document.getElementById("familyResetBtn");
  const familyLinkBtn = document.getElementById("familyLinkBtn");
  const reminderForm = document.getElementById("reminderForm");
  const reminderList = document.getElementById("reminderList");
  const reminderCount = document.getElementById("reminderCount");
  const savedOpenBtn = document.getElementById("savedOpenBtn");
  const savedDrawer = document.getElementById("savedDrawer");
  const childWarn = document.getElementById("childWarn");
  const recordList = document.getElementById("recordList");
  const recordEmpty = document.getElementById("recordEmpty");
  const planList = document.getElementById("planList");
  const planEmpty = document.getElementById("planEmpty");
  const orderInput = document.getElementById("orderInput");
  const orderDemoBtn = document.getElementById("orderDemoBtn");
  const orderProgress = document.getElementById("orderProgress");
  const todaySummary = document.getElementById("todaySummary");
  const missedList = document.getElementById("missedList");
  const labArchiveList = document.getElementById("labArchiveList");
  const labArchiveEmpty = document.getElementById("labArchiveEmpty");
  const metricForm = document.getElementById("metricForm");
  const metricList = document.getElementById("metricList");
  const sosBanner = document.getElementById("sosBanner");
  const sosLatest = document.getElementById("sosLatest");
  const clearDataBtn = document.getElementById("clearDataBtn");
  const convList = document.getElementById("convList");
  const convEmpty = document.getElementById("convEmpty");
  const convClearBtn = document.getElementById("convClearBtn");
  const medinsList = document.getElementById("medinsList");
  const medinsEmpty = document.getElementById("medinsEmpty");
  const medinsCat = document.getElementById("medinsCat");
  const medinsAddBtn = document.getElementById("medinsAddBtn");
  const medinsChecklistBtn = document.getElementById("medinsChecklistBtn");
  const medinsLogBox = document.getElementById("medinsLogBox");
  const medinsLogList = document.getElementById("medinsLogList");
  const medinsFileInput = document.getElementById("medinsFileInput");
  const scamList = document.getElementById("scamList");
  const scamEmpty = document.getElementById("scamEmpty");
  const scamBanner = document.getElementById("scamBanner");
  const scamBannerText = document.getElementById("scamBannerText");

  let fam = getFamily();

  function renderFamily() {
    if (fam) {
      familyBox.hidden = true;
      familyInfo.hidden = false;
      familyName.textContent = fam.name || "我的家";
      familyCode.textContent = fam.code;
    } else {
      familyBox.hidden = false;
      familyInfo.hidden = true;
    }
  }

  async function bindFamily(f) {
    fam = f;
    setFamily(f);
    renderFamily();
    await Promise.all([loadReminders(), loadRecords(), loadPlans(), loadToday(), loadMetrics(), loadSos(), loadConversations(), loadMedins(), loadMedinsLogs(), loadScams()]);
  }

  familyCreateBtn.addEventListener("click", async () => {
    try {
      const r = await api("/api/family/create?name=" + encodeURIComponent("我的家"));
      await bindFamily(r);
    } catch (e) {
      alert("创建失败:" + e.message);
    }
  });

  // 全自动:打开子女端没有家庭就静默创建一个
  if (!fam) {
    api("/api/family/create?name=" + encodeURIComponent("我的家"))
      .then((r) => bindFamily(r))
      .catch(() => {});
  }

  familyJoinBtn.addEventListener("click", async () => {
    const code = familyCodeInput.value.trim();
    if (!code) return;
    try {
      const r = await api("/api/family/join?code=" + encodeURIComponent(code));
      await bindFamily(r);
    } catch (e) {
      alert("加入失败:" + e.message);
    }
  });

  familyResetBtn.addEventListener("click", () => {
    localStorage.removeItem(FAMILY_KEY);
    fam = null;
    renderFamily();
  });

  if (familyLinkBtn) {
    familyLinkBtn.addEventListener("click", async () => {
      if (!fam) return;
      const link = `${location.origin}/elder.html?family=${fam.code}`;
      try {
        await navigator.clipboard.writeText(link);
        familyLinkBtn.textContent = "已复制 ✓";
      } catch (e) {
        prompt("复制这条链接发给老人:", link);
        familyLinkBtn.textContent = "复制老人端链接";
        return;
      }
      window.setTimeout(() => {
        familyLinkBtn.textContent = "复制老人端链接";
      }, 1600);
    });
  }

  async function loadReminders() {
    if (!fam) return;
    try {
      const r = await api(`/api/reminders?family=${fam.id}`);
      const reminders = r.items || [];
      reminderCount.textContent = reminders.length;
      reminderList.innerHTML = reminders
        .map(
          (item) => `
          <li>
            <strong>${escapeHtml(item.name)}</strong>
            <span>${escapeHtml(item.time)} · ${escapeHtml(item.dose || "")}${item.note ? " · " + escapeHtml(item.note) : ""}</span>
            <span class="src-tag">${item.source === "photo" ? "拍药盒" : item.source === "plan" ? "医嘱计划" : item.source === "instruction" ? "医嘱" : "手动"}</span>
            <button class="ghost-btn" type="button" data-remove="${item.id}">删除</button>
          </li>`
        )
        .join("");
    } catch (e) {
      /* 忽略 */
    }
  }

  reminderForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (!fam) {
      alert("先创建或加入家庭");
      return;
    }
    const formData = new FormData(reminderForm);
    const name = String(formData.get("name") || "").trim();
    const time = String(formData.get("time") || "").trim();
    if (!name || !time) return;
    try {
      const r = await api("/api/reminders", {
        method: "POST",
        json: {
          family: fam.id,
          name,
          time,
          dose: String(formData.get("dose") || "").trim(),
          note: String(formData.get("note") || "").trim(),
          source: "manual"
        }
      });
      showWarnings(childWarn, r.warnings);
      reminderForm.reset();
      await Promise.all([loadReminders(), loadToday()]);
    } catch (e) {
      alert("保存失败:" + e.message);
    }
  });

  if (savedOpenBtn && savedDrawer) {
    savedOpenBtn.addEventListener("click", () => {
      const isHidden = savedDrawer.hidden;
      savedDrawer.hidden = !isHidden;
      savedOpenBtn.textContent = isHidden ? "收起" : "查看";
    });
  }

  if (reminderList) {
    reminderList.addEventListener("click", async (event) => {
      const removeBtn = event.target.closest("[data-remove]");
      if (!removeBtn || !fam) return;
      try {
        await api(`/api/reminders/${removeBtn.dataset.remove}`, {
          method: "DELETE",
          json: { family: fam.id }
        });
        await Promise.all([loadReminders(), loadToday()]);
      } catch (e) {
        alert("删除失败:" + e.message);
      }
    });
  }

  async function loadPlans() {
    if (!fam) return;
    try {
      const r = await api(`/api/plans?family=${fam.id}`);
      const plans = r.items || [];
      if (!plans.length) {
        planList.innerHTML = "";
        planEmpty.hidden = false;
        return;
      }
      planEmpty.hidden = true;
      planList.innerHTML = plans
        .map((p) => `
          <li class="plan-item plan-${p.status}">
            <div class="plan-head">
              <strong>${escapeHtml(p.medicine_name)}</strong>
              <span class="plan-badge">${p.status === "pending" ? "待确认" : p.status === "confirmed" ? "已生效" : "已忽略"}</span>
            </div>
            <div class="plan-fields">
              <input data-f="dose" data-id="${p.id}" value="${escapeHtml(p.dose)}" placeholder="每次剂量,如1片" />
              <input data-f="frequency" data-id="${p.id}" value="${escapeHtml(p.frequency)}" placeholder="每日次数,如每日1次" />
              <input data-f="time_rule" data-id="${p.id}" value="${escapeHtml(p.time_rule)}" placeholder="时间,如早饭后" />
              <input data-f="notes" data-id="${p.id}" value="${escapeHtml(p.notes)}" placeholder="注意事项" />
            </div>
            ${p.confidence === "low" ? `<p class="risk-tip">识别不清,请仔细核对</p>` : ""}
            ${p.status === "pending" ? `
            <div class="plan-actions">
              <button class="btn btn-jade" data-plan-confirm="${p.id}">确认生效</button>
              <button class="btn btn-ghost" data-plan-save="${p.id}">保存修改</button>
              <button class="ghost-btn" data-plan-del="${p.id}">删除</button>
            </div>` : ""}
          </li>`)
        .join("");
    } catch (e) {
      /* 忽略 */
    }
  }

  async function loadToday() {
    if (!fam) return;
    try {
      const [remindersR, recordsR] = await Promise.all([
        api(`/api/reminders?family=${fam.id}`),
        api(`/api/records?family=${fam.id}`)
      ]);
      const meds = remindersR.items || [];
      const today = todayKey();
      const doneIds = (recordsR.items || []).filter((r) => r.date === today).map((r) => String(r.reminder_id));
      const missed = meds.filter((m) => !doneIds.includes(String(m.id)));
      todaySummary.textContent = `今日任务 ${meds.length} 项,已完成 ${meds.length - missed.length} 项${missed.length ? ",尚未确认 " + missed.length + " 项" : ",全部完成"}。`;
      missedList.innerHTML = missed
        .map((m) => `<li><strong>${escapeHtml(m.name)}</strong><span>计划 ${escapeHtml(m.time)} · 还未确认</span></li>`)
        .join("");
    } catch (e) {
      /* 忽略 */
    }
  }

  async function handleOrderPhoto(file) {
    orderProgress.hidden = false;
    try {
      const form = new FormData();
      form.append("file", file);
      form.append("family", fam.id);
      const res = await fetch(`${API_BASE}/api/vision/order`, {
        method: "POST",
        headers: { "X-Api-Token": API_TOKEN },
        body: form
      });
      const data = await res.json();
      if (!data.ok) throw new Error(data.error);
      const n = (data.items || []).length;
      alert(n ? `识别出 ${n} 条医嘱,请逐条核对后点「确认生效」。` : "没有识别出医嘱,请换张更清楚的照片。");
      await loadPlans();
    } catch (e) {
      alert("识别失败:" + e.message);
    } finally {
      orderProgress.hidden = true;
    }
  }

  orderInput.addEventListener("change", () => {
    const file = orderInput.files && orderInput.files[0];
    orderInput.value = "";
    if (file) handleOrderPhoto(file);
  });

  if (orderDemoBtn) {
    orderDemoBtn.addEventListener("click", async () => {
      try {
        const res = await fetch("./demo-order.png");
        const blob = await res.blob();
        await handleOrderPhoto(new File([blob], "demo-order.png", { type: "image/png" }));
      } catch (e) {
        alert("示例加载失败:" + e.message);
      }
    });
  }

  planList.addEventListener("click", async (event) => {
    const confirmBtn = event.target.closest("[data-plan-confirm]");
    const saveBtn = event.target.closest("[data-plan-save]");
    const delBtn = event.target.closest("[data-plan-del]");
    const target = confirmBtn || saveBtn || delBtn;
    if (!target) return;
    const id = target.dataset.planConfirm || target.dataset.planSave || target.dataset.planDel;
    const row = event.target.closest(".plan-item");
    const get = (f) => (row.querySelector(`[data-f="${f}"]`) || {}).value || "";
    const fields = {
      family: fam.id,
      id: Number(id),
      dose: get("dose"),
      frequency: get("frequency"),
      time_rule: get("time_rule"),
      notes: get("notes")
    };
    try {
      if (confirmBtn) {
        await api("/api/plans/confirm", { method: "POST", json: fields });
        await Promise.all([loadPlans(), loadReminders(), loadToday()]);
      } else if (saveBtn) {
        await api("/api/plans/edit", { method: "POST", json: fields });
        await loadPlans();
      } else if (delBtn) {
        await api(`/api/plans/${id}`, { method: "DELETE", json: { family: fam.id } });
        await loadPlans();
      }
    } catch (e) {
      alert("操作失败:" + e.message);
    }
  });

  async function loadRecords() {
    if (!fam) return;
    try {
      const r = await api(`/api/records?family=${fam.id}`);
      const records = r.items || [];
      if (!records.length) {
        recordList.innerHTML = "";
        recordEmpty.hidden = false;
        return;
      }
      recordEmpty.hidden = true;
      recordList.innerHTML = records
        .slice(0, 10)
        .map(
          (item) => `
          <li>
            <strong>${escapeHtml(item.name)}</strong>
            <span>${escapeHtml(item.date)} ${escapeHtml(fmtClock(item.ts))} · ${escapeHtml(item.dose || "")}</span>
          </li>`
        )
        .join("");
    } catch (e) {
      /* 忽略 */
    }
  }

  async function loadMetrics() {
    if (!fam) return;
    try {
      const r = await api(`/api/metrics?family=${fam.id}`);
      const items = r.items || [];
      metricList.innerHTML = items
        .slice(0, 8)
        .map(
          (m) => `
          <li>
            <strong>${escapeHtml(m.name)}</strong>
            <span>${m.value} ${escapeHtml(m.unit || "")} · ${escapeHtml(fmtClock(m.ts))}${m.source === "lab" ? " · 化验单" : ""}</span>
          </li>`
        )
        .join("");
      const labItems = items.filter((m) => m.source === "lab");
      if (!labItems.length) {
        labArchiveList.innerHTML = "";
        labArchiveEmpty.hidden = false;
      } else {
        labArchiveEmpty.hidden = true;
        labArchiveList.innerHTML = labItems
          .slice(0, 10)
          .map(
            (m) => `
            <li>
              <strong>${escapeHtml(m.name)}</strong>
              <span>${m.value} ${escapeHtml(m.unit || "")} · ${escapeHtml(fmtClock(m.ts))}</span>
            </li>`
          )
          .join("");
      }
    } catch (e) {
      /* 忽略 */
    }
  }

  async function loadConversations() {
    if (!fam) return;
    try {
      const r = await api(`/api/conversations?family=${fam.id}`);
      const items = r.items || [];
      if (!items.length) {
        convList.innerHTML = "";
        convEmpty.hidden = false;
        return;
      }
      convEmpty.hidden = true;
      convList.innerHTML = items
        .slice(0, 8)
        .map(
          (c) => `
          <li>
            <strong>${escapeHtml(c.question)}</strong>
            <span>${escapeHtml((c.answer || "").slice(0, 60))}… · ${escapeHtml(fmtClock(c.ts))}</span>
          </li>`
        )
        .join("");
    } catch (e) {
      /* 忽略 */
    }
  }

  async function loadSos() {
    if (!fam) return;
    try {
      const r = await api(`/api/sos?family=${fam.id}`);
      const items = r.items || [];
      if (!items.length) {
        sosBanner.hidden = true;
        return;
      }
      sosBanner.hidden = false;
      sosLatest.textContent = `老人于 ${escapeHtml(fmtClock(items[items.length - 1].ts))} 发出紧急求助,请立即联系确认情况!`;
    } catch (e) {
      /* 忽略 */
    }
  }

  // ---------------- 医保与护理办理任务 ----------------
  const MEDINS_STATUS_OPTIONS = [
    ["not_started", "未开始"], ["preparing", "正在准备"], ["waiting", "等待办理"],
    ["supplement", "等待补材料"], ["submitted", "已提交"], ["done", "已完成"], ["manual", "需要人工确认"]
  ];
  const MEDINS_CHECKLISTS = {
    remote_medical: "材料清单(异地就医):①身份证 ②医保凭证(医保码/社保卡) ③入院通知或诊断证明 ④备案记录。以参保地要求为准。",
    reimburse: "材料清单(报销):①发票原件 ②费用明细清单 ③出院小结/病历 ④处方和检查报告 ⑤身份证、银行卡。以当地医保部门要求为准。",
    care: "材料清单(长护险):①老人身份证 ②参保凭证 ③病历和诊断证明 ④失能评估申请表(当地医保部门领取)。以当地要求为准。"
  };

  function medinsStepsOf(task) {
    return (task.steps || []).map((s) => ({ text: s.text || "", done: Boolean(s.done) }));
  }

  function renderMedins() {
    medinsList.innerHTML = window.__medinsTasks
      .map((t) => {
        const steps = (t.steps || [])
          .map(
            (s, i) => `
            <label class="medins-step${s.done ? " is-done" : ""}">
              <input type="checkbox" data-task="${t.id}" data-step="${i}" ${s.done ? "checked" : ""} />
              <span>${escapeHtml(s.text)}</span>
            </label>`
          )
          .join("");
        // 材料逐项追踪:备齐打勾,还缺几项红字提醒
        const mats = (t.materials || [])
          .map(
            (m, i) => `
            <label class="medins-mat${m.done ? " is-done" : ""}">
              <input type="checkbox" data-mattask="${t.id}" data-mat="${i}" ${m.done ? "checked" : ""} />
              <span>${escapeHtml(m.name)}</span>
            </label>`
          )
          .join("");
        const missing = t.missing || [];
        const missLine = (t.materials && t.materials.length)
          ? (missing.length
              ? `<div class="medins-missing">还缺 ${missing.length} 项:${missing.map((x) => escapeHtml(x)).join("、")}</div>`
              : `<div class="medins-ready">材料齐了,可以去办了</div>`)
          : "";
        const imgs = (t.images || [])
          .map((f) => `<a href="/uploads/${encodeURIComponent(f)}" target="_blank" rel="noopener"><img src="/uploads/${encodeURIComponent(f)}" alt="材料照片" /></a>`)
          .join("");
        return `
        <li class="medins-item${t.status === "done" ? " is-done" : ""}">
          <div class="plan-head">
            <strong>${escapeHtml(t.title)}</strong>
            <span class="plan-badge">${escapeHtml(t.category_label || "")}</span>
            ${t.created_by === "elder" ? `<span class="src-tag">老人端同步</span>` : ""}
            <span class="medins-time">更新于 ${escapeHtml(fmtClock(t.updated_at))}</span>
          </div>
          <div class="medins-row">
            <select class="medins-status" data-task="${t.id}">
              ${MEDINS_STATUS_OPTIONS.map(([v, l]) => `<option value="${v}" ${t.status === v ? "selected" : ""}>${l}</option>`).join("")}
            </select>
            <button class="btn btn-ghost" data-medins-upload="${t.id}" type="button">上传材料照片</button>
            <button class="ghost-btn" data-medins-del="${t.id}" type="button">删除</button>
          </div>
          <div class="medins-steps">${steps}</div>
          ${mats ? `<div class="medins-mats-head">材料准备(打勾=已备齐)</div><div class="medins-mats">${mats}</div>${missLine}` : ""}
          ${imgs ? `<div class="medins-thumbs">${imgs}</div>` : ""}
        </li>`;
      })
      .join("");
    medinsEmpty.hidden = window.__medinsTasks.length > 0;
  }

  async function loadMedins() {
    if (!fam || !medinsList) return;
    try {
      const r = await api(`/api/medins/tasks?family=${fam.id}`);
      window.__medinsTasks = r.items || [];
      renderMedins();
    } catch (e) {
      window.__medinsTasks = [];
      renderMedins();
    }
  }

  async function loadMedinsLogs() {
    if (!fam || !medinsLogList) return;
    try {
      const r = await api(`/api/medins/logs?family=${fam.id}`);
      const items = r.items || [];
      if (!items.length) {
        medinsLogBox.hidden = true;
        return;
      }
      medinsLogBox.hidden = false;
      medinsLogList.innerHTML = items
        .slice(0, 6)
        .map((l) => `<li>${escapeHtml(fmtClock(l.ts))} · ${escapeHtml(l.action)}</li>`)
        .join("");
    } catch (e) {
      /* 忽略 */
    }
  }

  // ---------------- 医安心卫士:医保风险提醒 ----------------
  if (convClearBtn) {
    convClearBtn.addEventListener("click", async () => {
      if (!fam) return;
      if (!confirm("清空这个家的 AI 问答记录?")) return;
      try {
        await api(`/api/conversations?family=${fam.id}`, { method: "DELETE" });
        await loadConversations();
      } catch (e) {
        alert("清空失败:" + e.message);
      }
    });
  }

  async function loadScams() {
    if (!fam || !scamList) return;
    try {
      const r = await api(`/api/scam/reports?family=${fam.id}`);
      const items = r.items || [];
      const highPending = items.filter((t) => t.risk === "high" && t.status === "pending");
      if (highPending.length) {
        scamBanner.hidden = false;
        scamBannerText.textContent = `${highPending.length} 条高风险记录待处理,请尽快联系老人确认!`;
      } else {
        scamBanner.hidden = true;
      }
      if (!items.length) {
        scamList.innerHTML = "";
        scamEmpty.hidden = false;
        return;
      }
      scamEmpty.hidden = true;
      scamList.innerHTML = items
        .map((t) => {
          const img = t.source_type === "image" && t.content
            ? `<a href="/uploads/${encodeURIComponent(t.content)}" target="_blank" rel="noopener"><img class="scam-thumb" src="/uploads/${encodeURIComponent(t.content)}" alt="原始截图" /></a>`
            : "";
          return `
          <li class="scam-item risk-${t.risk}">
            <div class="scam-item-head">
              <span class="scam-badge risk-${t.risk}">${escapeHtml(t.risk_label || "")}</span>
              <span class="src-tag">${escapeHtml(t.status_label || "")}</span>
              <span class="medins-time">${escapeHtml(fmtClock(t.ts))}</span>
            </div>
            ${t.source_type === "text" ? `<p class="scam-content">${escapeHtml(t.content)}</p>` : img}
            <p class="scam-why">为什么可疑:${escapeHtml(t.why || "")}</p>
            <p class="scam-why">核实渠道:${escapeHtml(t.verify || "")}</p>
            <div class="scam-actions">
              <button class="ghost-btn" data-scam="${t.id}" data-st="verified" type="button">已核实</button>
              <button class="ghost-btn" data-scam="${t.id}" data-st="confirmed" type="button">确认为诈骗</button>
              <button class="ghost-btn" data-scam="${t.id}" data-st="misreported" type="button">误报</button>
            </div>
          </li>`;
        })
        .join("");
    } catch (e) {
      /* 忽略 */
    }
  }

  if (scamList) {
    scamList.addEventListener("click", async (event) => {
      const btn = event.target.closest("[data-scam]");
      if (!btn || !fam) return;
      try {
        await api(`/api/scam/reports/${btn.dataset.scam}`, {
          method: "POST",
          json: { family: fam.id, status: btn.dataset.st }
        });
        await loadScams();
      } catch (e) {
        alert("标记失败:" + e.message);
      }
    });
  }

  if (medinsAddBtn) {
    medinsAddBtn.addEventListener("click", async () => {
      if (!fam) {
        alert("先创建或加入家庭");
        return;
      }
      try {
        const r = await api("/api/medins/tasks", {
          method: "POST",
          json: { family: fam.id, category: medinsCat.value, created_by: "manual" }
        });
        if (!r.ok) throw new Error(r.error || "创建失败");
        alert("任务已创建,步骤从模板生成。\n\n" + (r.checklist || ""));
        await Promise.all([loadMedins(), loadMedinsLogs()]);
      } catch (e) {
        alert("创建失败:" + e.message);
      }
    });
  }

  if (medinsChecklistBtn) {
    medinsChecklistBtn.addEventListener("click", () => {
      alert(MEDINS_CHECKLISTS[medinsCat.value] || "请先选择任务类型");
    });
  }

  if (medinsList) {
    // 步骤打勾 / 材料备齐打勾 / 改状态 / 删除:全部事件委托,一次挂好
    medinsList.addEventListener("change", async (event) => {
      if (!fam) return;
      const taskId = Number(event.target.dataset.task);
      if (event.target.classList.contains("medins-status") && taskId) {
        try {
          await api(`/api/medins/tasks/${taskId}`, {
            method: "PATCH",
            json: { family: fam.id, status: event.target.value }
          });
          await Promise.all([loadMedins(), loadMedinsLogs()]);
        } catch (e) {
          alert("更新失败:" + e.message);
        }
      }
      if (event.target.type === "checkbox" && taskId) {
        const task = window.__medinsTasks.find((t) => t.id === taskId);
        if (!task) return;
        const steps = medinsStepsOf(task);
        const stepIdx = Number(event.target.dataset.step);
        if (steps[stepIdx]) steps[stepIdx].done = event.target.checked;
        try {
          await api(`/api/medins/tasks/${taskId}`, {
            method: "PATCH",
            json: { family: fam.id, steps }
          });
          await Promise.all([loadMedins(), loadMedinsLogs()]);
        } catch (e) {
          alert("更新失败:" + e.message);
        }
      }
      // 材料备齐打勾(单独 data-mattask,不跟步骤混)
      if (event.target.type === "checkbox" && event.target.dataset.mattask) {
        const taskId2 = Number(event.target.dataset.mattask);
        const task = window.__medinsTasks.find((t) => t.id === taskId2);
        if (!task) return;
        const materials = (task.materials || []).map((m) => ({ name: m.name, done: Boolean(m.done) }));
        const matIdx = Number(event.target.dataset.mat);
        if (materials[matIdx]) materials[matIdx].done = event.target.checked;
        try {
          await api(`/api/medins/tasks/${taskId2}`, {
            method: "PATCH",
            json: { family: fam.id, materials }
          });
          await Promise.all([loadMedins(), loadMedinsLogs()]);
        } catch (e) {
          alert("更新失败:" + e.message);
        }
      }
    });

    medinsList.addEventListener("click", async (event) => {
      const delBtn = event.target.closest("[data-medins-del]");
      if (delBtn && fam) {
        if (!confirm("删除这条办理任务?")) return;
        try {
          await api(`/api/medins/tasks/${delBtn.dataset.medinsDel}`, {
            method: "DELETE",
            json: { family: fam.id }
          });
          await Promise.all([loadMedins(), loadMedinsLogs()]);
        } catch (e) {
          alert("删除失败:" + e.message);
        }
      }
      // 上传材料照片:点按钮 → 弹出文件选择 → 选完自动上传
      const upBtn = event.target.closest("[data-medins-upload]");
      if (upBtn && fam && medinsFileInput) {
        medinsFileInput.dataset.taskId = upBtn.dataset.medinsUpload;
        medinsFileInput.click();
      }
    });

    if (medinsFileInput) {
      medinsFileInput.addEventListener("change", async () => {
        const file = medinsFileInput.files && medinsFileInput.files[0];
        const taskId = medinsFileInput.dataset.taskId;
        medinsFileInput.value = "";
        if (!file || !taskId || !fam) return;
        const form = new FormData();
        form.append("file", file);
        form.append("family", fam.id);
        form.append("task_id", taskId);
        try {
          const res = await fetch(`${API_BASE}/api/medins/upload`, {
            method: "POST",
            headers: { "X-Api-Token": API_TOKEN },
            body: form
          });
          const data = await res.json();
          if (!data.ok) throw new Error(data.error || "上传失败");
          await Promise.all([loadMedins(), loadMedinsLogs()]);
        } catch (e) {
          alert("上传失败:" + e.message);
        }
      });
    }
  }

  if (clearDataBtn) {
    clearDataBtn.addEventListener("click", async () => {
      if (!fam) return;
      if (!confirm("确定要清空这个家庭的所有健康数据吗?此操作不可恢复。")) return;
      try {
        await api("/api/family/clear", { method: "DELETE", json: { family: fam.id } });
        await Promise.all([loadReminders(), loadRecords(), loadPlans(), loadToday(), loadMetrics(), loadMedins(), loadMedinsLogs(), loadScams()]);
        alert("已清空全部健康数据。");
      } catch (e) {
        alert("清空失败:" + e.message);
      }
    });
  }

  if (metricForm) {
    metricForm.addEventListener("submit", async (event) => {
      event.preventDefault();
      if (!fam) {
        alert("先创建或加入家庭");
        return;
      }
      const formData = new FormData(metricForm);
      const name = String(formData.get("name") || "").trim();
      const value = parseFloat(formData.get("value"));
      if (!name || Number.isNaN(value)) return;
      try {
        await api("/api/metrics", {
          method: "POST",
          json: {
            family: fam.id,
            name,
            value,
            unit: String(formData.get("unit") || "").trim(),
            source: "manual"
          }
        });
        metricForm.reset();
        await loadMetrics();
      } catch (e) {
        alert("记不上:" + e.message);
      }
    });
  }

  renderFamily();
  if (fam) {
    loadReminders();
    loadRecords();
    loadPlans();
    loadToday();
    loadMetrics();
    loadSos();
    loadConversations();
    loadMedins();
    loadMedinsLogs();
    loadScams();
  }
}

/* ============================================================
   老人端首页(紧急求助)
   ============================================================ */

function initElderHub() {
  const sosBtn = document.getElementById("sosBtn");
  if (sosBtn) {
    sosBtn.addEventListener("click", async () => {
      const fam = getFamily();
      if (!fam) {
        alert("正在准备,请稍后再点一次。");
        ensureFamily();
        return;
      }
      try {
        await api("/api/sos", { method: "POST", json: { family: fam.id } });
        speakTts("已经通知家人了,请保持电话畅通。如果需要,请立即拨打120。", getDialect(), sosBtn);
        sosBtn.textContent = "✅ 已通知家人";
        window.setTimeout(() => {
          sosBtn.textContent = "紧急求助 · 点一下通知家人";
        }, 5000);
      } catch (e) {
        alert("通知失败:" + e.message);
      }
    });
  }
}

/* ---------------- 分页启动 ---------------- */

document.addEventListener("visibilitychange", () => {
  if (document.hidden && "speechSynthesis" in window) {
    window.speechSynthesis.cancel();
  }
});

window.addEventListener("error", (e) => {
  // 页面出错就亮红条,把错误摆到明面上,方便定位
  let bar = document.getElementById("jsErrorBar");
  if (!bar) {
    bar = document.createElement("div");
    bar.id = "jsErrorBar";
    bar.style.cssText =
      "position:fixed;bottom:0;left:0;right:0;background:#c0392b;color:#fff;padding:10px 16px;font-size:15px;z-index:9999;line-height:1.5;";
    document.body.appendChild(bar);
  }
  bar.textContent = "页面出错了:" + (e.message || "未知错误") + "(请截图发给我)";
});

initSpeechVoices();
showDisclaimerOnce();

// 老人端跨设备绑定:子女把带家庭码的链接发给老人,点开即自动加入(零输入)
const urlFamily = new URLSearchParams(location.search).get("family");
if (urlFamily) {
  api("/api/family/join?code=" + encodeURIComponent(urlFamily))
    .then((r) => setFamily(r))
    .catch(() => {});
}

const page = document.body.dataset.page;
if (page === "elder") initElderHub();
if (page === "elder-photo") initPhotoPage();
if (page === "elder-medicine") initMedicinePage();
if (page === "elder-health") initHealthPage();
if (page === "elder-lab") initLabPage();
if (page === "elder-guide") initGuidePage();
if (page === "elder-scam") initScamPage();
if (page === "child") initChildPage();


