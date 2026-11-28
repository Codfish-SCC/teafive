/* 脸谱连连看 — 单机 UI 与逻辑(消除算法在 llk_engine.js)。
 * 分数通过公共 MQTT 的 retained 消息存"本店高分排行榜"。 */
"use strict";

const $ = (id) => document.getElementById(id);

function esc(s) { return String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])); }
function toast(text, ms) {
  const w = $("toasts");
  const el = document.createElement("div");
  el.className = "toast";
  el.textContent = text;
  w.appendChild(el);
  requestAnimationFrame(() => el.classList.add("show"));
  setTimeout(() => { el.classList.remove("show"); setTimeout(() => el.remove(), 350); }, ms || 2600);
}

/* ---------- 12 种 Q 版京剧脸谱(瓦片脸 + 凤眼白窝 + 粗眉 + 额纹 + 鼻窝嘴纹) ---------- */
/* brow: 1柳叶眉 2剑眉 3寿眉;fore: 1竖纹 2十字 3三点 4菱纹 5横纹 6月牙 7双竖 8三角 */
const FACE_KINDS = [
  { base: "#c0392b", eye: "#f6ecd7", browC: "#2b211a", brow: 1, foreC: "#f6ecd7", fore: 1 },  // 红脸·白竖纹
  { base: "#33312d", eye: "#f6ecd7", browC: "#f6ecd7", brow: 2, foreC: "#f6ecd7", fore: 2 },  // 黑脸·白十字
  { base: "#f2e9d6", eye: "#2b211a", browC: "#2b211a", brow: 3, foreC: "#c0392b", fore: 3 },  // 白脸·红三点
  { base: "#2f5c8f", eye: "#f6ecd7", browC: "#d9a441", brow: 1, foreC: "#d9a441", fore: 4 },  // 蓝脸·金菱纹
  { base: "#d9a441", eye: "#f6ecd7", browC: "#4a3310", brow: 2, foreC: "#4a3310", fore: 5 },  // 黄脸·褐横纹
  { base: "#2f6b4f", eye: "#f6ecd7", browC: "#f6ecd7", brow: 1, foreC: "#c0392b", fore: 6 },  // 绿脸·红月牙
  { base: "#5b4a8a", eye: "#f6ecd7", browC: "#d9a441", brow: 3, foreC: "#f6ecd7", fore: 7 },  // 紫脸·白双竖
  { base: "#c7972e", eye: "#f6ecd7", browC: "#8f1f14", brow: 2, foreC: "#8f1f14", fore: 8 },  // 金脸·红三角
  { base: "#c0392b", eye: "#f6ecd7", browC: "#d9a441", brow: 2, foreC: "#d9a441", fore: 4 },  // 红脸·金菱纹
  { base: "#33312d", eye: "#f6ecd7", browC: "#c0392b", brow: 1, foreC: "#c0392b", fore: 1 },  // 黑脸·红竖纹
  { base: "#2f5c8f", eye: "#f6ecd7", browC: "#f6ecd7", brow: 2, foreC: "#f6ecd7", fore: 3 },  // 蓝脸·白三点
  { base: "#f2e9d6", eye: "#2b211a", browC: "#c0392b", brow: 1, foreC: "#c0392b", fore: 6 },  // 白脸·红月牙
];
const BROW_SHAPES = {
  1: { l: '<path d="M13,21 Q20,15 28,19 L28,24 Q20,21 14,24 Z"/>', r: '<path d="M47,21 Q40,15 32,19 L32,24 Q40,21 46,24 Z"/>' },
  2: { l: '<path d="M13,21 L28,14 L28,20 L16,25 Z"/>', r: '<path d="M47,21 L32,14 L32,20 L44,25 Z"/>' },
  3: { l: '<path d="M13,23 Q20,14 29,15 L25,21 Q20,19 16,24 Z"/>', r: '<path d="M47,23 Q40,14 31,15 L35,21 Q40,19 44,24 Z"/>' },
};
const FORE_MARKS = {
  1: '<rect x="27" y="10" width="6" height="15" rx="3"/>',
  2: '<path d="M30,10 v15 M22,17 h16" stroke-width="5" stroke-linecap="round"/>',
  3: '<circle cx="23" cy="16" r="3.2"/><circle cx="30" cy="13" r="3.2"/><circle cx="37" cy="16" r="3.2"/>',
  4: '<rect x="24" y="12" width="12" height="12" rx="1.5" transform="rotate(45 30 18)"/>',
  5: '<rect x="20" y="14" width="20" height="5" rx="2.5"/>',
  6: '<path d="M25,21 a9,9 0 0,0 10,0" stroke-width="5" fill="none" stroke-linecap="round"/>',
  7: '<rect x="22" y="10" width="5" height="15" rx="2.5"/><rect x="33" y="10" width="5" height="15" rx="2.5"/>',
  8: '<path d="M30,10 L37,22 L23,22 Z"/>',
};
function faceSvg(type) {
  const k = FACE_KINDS[type % 12];
  const b = BROW_SHAPES[k.brow];
  return `<svg viewBox="0 0 60 60" aria-hidden="true">
    <!-- 瓦片脸:上宽下收 -->
    <path d="M11,11 Q30,4 49,11 Q55,20 52,36 Q49,50 38,54 Q30,57 22,54 Q11,50 8,36 Q5,20 11,11 Z"
      fill="${k.base}" stroke="#2b211a" stroke-width="1.8" stroke-linejoin="round"/>
    <!-- 左右分离的凤眼窝:外眼角上挑,中间露出鼻梁 -->
    <path d="M28,28 Q17,20 10,16 Q7,21 10,27 Q17,32 27,35 Q29,36 28,28 Z" fill="${k.eye}"/>
    <path d="M32,28 Q43,20 50,16 Q53,21 50,27 Q43,32 33,35 Q31,36 32,28 Z" fill="${k.eye}"/>
    <!-- 粗眉 -->
    <g fill="${k.browC}">${b.l}${b.r}</g>
    <!-- 眼珠 -->
    <ellipse cx="20" cy="31" rx="3.8" ry="3" fill="#1d1813"/>
    <ellipse cx="40" cy="31" rx="3.8" ry="3" fill="#1d1813"/>
    <!-- 额头纹样 -->
    <g fill="${k.foreC}">${FORE_MARKS[k.fore]}</g>
    <!-- 鼻窝 -->
    <path d="M27,35 Q30,32 33,35 L32,41 Q30,43 28,41 Z" fill="${k.eye}" stroke="#2b211a" stroke-width="1"/>
    <!-- 嘴与下巴点 -->
    <path d="M23,45 Q30,49 37,45" fill="none" stroke="#2b211a" stroke-width="2.2" stroke-linecap="round"/>
    <circle cx="30" cy="52" r="2" fill="${k.foreC}"/>
  </svg>`;
}

/* ---------- 对局 ---------- */
let game = new LlkGame();
let sel = null;
let timerHandle = null;

function renderGrid() {
  const grid = $("grid");
  grid.innerHTML = "";
  for (let r = 0; r < ROWS; r++) {
    for (let c = 0; c < COLS; c++) {
      const t = game.board[r][c];
      const cell = document.createElement("div");
      cell.className = "cell";
      cell.dataset.r = r; cell.dataset.c = c;
      if (t >= 0) cell.innerHTML = faceSvg(t);
      else cell.classList.add("gone");
      if (sel && sel.r === r && sel.c === c) cell.classList.add("sel");
      cell.onclick = () => onCell(r, c);
      grid.appendChild(cell);
    }
  }
}

function cellEl(r, c) {
  return document.querySelector(`.cell[data-r="${r}"][data-c="${c}"]`);
}

let lastFailToast = 0;
function flashFail(a, b) {
  const ea = cellEl(a.r, a.c), eb = cellEl(b.r, b.c);
  if (ea) { ea.classList.add("fail"); setTimeout(() => ea.classList.remove("fail"), 450); }
  if (eb) { eb.classList.add("fail"); setTimeout(() => eb.classList.remove("fail"), 450); }
  const now = Date.now();
  if (now - lastFailToast > 1200) {
    lastFailToast = now;
    toast("这两张脸谱连不上 · 中间要空路或最多拐两个弯", 2200);
  }
}

function onCell(r, c) {
  if (game.over || game.board[r][c] < 0) return;
  if (!sel) { sel = { r, c }; renderGrid(); return; }
  if (sel.r === r && sel.c === c) { sel = null; renderGrid(); return; }
  const first = sel;
  const ok = game.remove(first, { r, c });
  if (ok) {
    const a = cellEl(first.r, first.c), b = cellEl(r, c);
    if (a) a.classList.add("removing");
    if (b) b.classList.add("removing");
    sel = null;
    setTimeout(() => { renderGrid(); updateStat(); checkEnd(); }, 260);
  } else {
    // 连不上:给玩家明确反馈,并把选中移到新点的那张
    flashFail(first, { r, c });
    sel = { r, c };
    renderGrid();
  }
}

/* 提示:高亮一对可消除的脸谱(每局限 2 次) */
let hintCount = 2;
function doHint() {
  if (game.over || hintCount <= 0) return;
  const pair = findOnePair(game.board);
  if (!pair) { toast("现在没有能连的一对,试试洗牌"); return; }
  hintCount--;
  $("btnHint").textContent = "提示(" + hintCount + ")";
  if (hintCount <= 0) $("btnHint").disabled = true;
  const a = cellEl(pair[0].r, pair[0].c), b = cellEl(pair[1].r, pair[1].c);
  if (a) { a.classList.add("hint"); setTimeout(() => a.classList.remove("hint"), 1400); }
  if (b) { b.classList.add("hint"); setTimeout(() => b.classList.remove("hint"), 1400); }
}

function updateStat() {
  $("scoreNum").textContent = game.score;
  $("pairNum").textContent = game.pairs;
  $("shufNum").textContent = game.reshuffles;
  $("btnShuffle").disabled = game.reshuffles <= 0 || game.over;
}

function doShuffle() {
  if (game.over || game.reshuffles <= 0) return;
  game.reshuffles--;
  reshuffle(game.board);
  sel = null;
  renderGrid();
  updateStat();
  toast("脸谱重新洗过一遍");
}

function checkEnd() {
  if (!game.over) return;
  clearInterval(timerHandle);
  updateStat();
  const fin = game.finalScore();
  $("overScore").textContent = fin + " 分";
  $("overNote").textContent = game.finished
    ? "全部消除!时间奖励 " + game.timeLeft + " 秒 ×2 = +" + game.timeLeft * 2 + " 分"
    : game.timeLeft <= 0 ? "时间到"
    : "无牌可连(洗牌次数用尽)";
  $("lbName").value = localStorage.getItem("chalou_name") || "";
  $("overOverlay").classList.add("on");
}

function restartGame() {
  $("overOverlay").classList.remove("on");
  game = new LlkGame();
  sel = null;
  hintCount = 2;
  $("btnHint").textContent = "提示(2)";
  $("btnHint").disabled = false;
  clearInterval(timerHandle);
  startTimer();
  renderGrid();
  updateStat();
}

function startTimer() {
  timerHandle = setInterval(() => {
    game.tick(1);
    $("timeChip").textContent = game.timeLeft + " 秒";
    if (game.over) checkEnd();
  }, 1000);
}

/* ---------- 本店排行榜(MQTT retained) ---------- */
const LB_TOPIC = "chalou/v1/llk/board";
let lbClient = null, lbList = [];

function lbInit() {
  try {
    lbClient = mqtt.connect("wss://broker-cn.emqx.io:8084/mqtt", {
      clientId: "llk-" + Math.random().toString(36).slice(2, 10),
    });
    lbClient.on("message", (t, p) => {
      if (t !== LB_TOPIC) return;
      try {
        const o = JSON.parse(new TextDecoder().decode(p));
        if (o && Array.isArray(o.scores)) { lbList = o.scores; renderLb(); }
      } catch (e) {}
    });
    lbClient.on("connect", () => lbClient.subscribe(LB_TOPIC, { qos: 0 }));
    lbClient.on("error", () => {});
  } catch (e) {
    $("lbStatus").textContent = "排行榜暂不可用";
  }
}

function renderLb() {
  $("lbStatus").textContent = lbList.length ? "共 " + lbList.length + " 位" : "虚位以待";
  $("lbList").innerHTML = lbList.length
    ? lbList.map((s, i) => {
        const top = i === 0 ? " top1" : i === 1 ? " top2" : i === 2 ? " top3" : "";
        return `<div class="brow${top}">
          <span class="rank">${i + 1}</span>
          <span class="nm">${esc(s.name)}</span>
          <span class="score">${s.score}<i>分</i></span>
        </div>`;
      }).join("")
    : '<div class="brow"><span class="nm" style="color:var(--ink-faint)">还没有人挂榜</span></div>';
}

function submitScore() {
  const name = $("lbName").value.trim() || "无名茶客";
  const score = game.finalScore();
  const entry = { name, score, date: new Date().toISOString().slice(0, 10) };
  const merged = lbList.filter((s) => s.name !== entry.name).concat([entry]);
  merged.sort((a, b) => b.score - a.score);
  const top = merged.slice(0, 12);
  try {
    lbClient.publish(LB_TOPIC, JSON.stringify({ scores: top, ts: Date.now() }), { qos: 1, retain: true });
    $("submitNote").textContent = "已挂榜!稍候本店榜更新";
    $("btnSubmit").disabled = true;
    setTimeout(() => { $("overOverlay").classList.remove("on"); }, 1200);
  } catch (e) {
    $("submitNote").textContent = "挂榜失败,稍后再试";
  }
}

/* ---------- 启动 ---------- */
startTimer();
renderGrid();
updateStat();
lbInit();
