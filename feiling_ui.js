/* 茶楼飞花令 — 对局渲染层(依赖 ui_common.js 的 net/me/room/S) */
"use strict";

let lastBannerKey = "";
let lastLogCount = 0;
let sendLock = 0;

function badgeClass(title) {
  return title === "名票" ? "mingpiao" : title === "票友" ? "piaoyou" : "shutong";
}

window.GAME.render = function (S) {
  renderTop(S);
  renderQuestion(S);
  renderControls(S);
  renderBoard(S);
  renderLog(S);
  renderBanners(S);
};

window.GAME.onOver = function (S) {
  const rows = standingsRows(S.standings || [], {
    badge(s) { return badgeClass(s.title); },
    badgeText(s) { return s.title; },
  });
  const top = S.standings && S.standings[0];
  showOver(rows, top ? "「" + top.name + "」以 " + top.score + " 分夺魁 · 授衔「" + top.title + "」" : "积分榜 · 按分授衔", me && me.host);
  if (top) showBanner("本局魁首:" + top.name, "「" + top.title + "」· " + top.score + " 分", top.name === me.name);
};

window.GAME.onPrivate = function (p) {
  if (!p || p.kind !== "wrong") return;
  const fb = $("feedback");
  let msg = "未中,再想想 —— " + p.hint;
  if (p.attempts >= 2 && p.firstChar) msg = "未中 —— 首字「" + p.firstChar + "」· " + p.hint;
  fb.textContent = msg;
  fb.classList.remove("wrong");
  void fb.offsetWidth;
  fb.classList.add("wrong");
};

function renderTop(S) {
  $("roomTag").textContent = "房 " + (room ? room.code : "----");
  $("roundChip").textContent =
    S.phase === "over" ? "本局已结算"
    : S.phase === "idle" && S.round === 0 ? "候题 · 共 " + S.total + " 题(乱序)"
    : "第 " + S.round + " 题 / 共 " + S.total + " 题";
  const chip = $("meChip");
  const meP = S.players.find((p) => p.name === me.name);
  if (me.host) {
    chip.style.display = "";
    chip.innerHTML = '<span class="tname">出题人</span>';
  } else if (me.spectator) {
    chip.style.display = "";
    chip.innerHTML = '<span class="tname">围观中</span>';
  } else if (meP) {
    chip.style.display = "";
    chip.innerHTML = `<b>${meP.score}</b> 分 · <span class="tname">${esc(meP.title)}</span>`;
  } else {
    chip.style.display = "none";
  }
}

function renderQuestion(S) {
  const q = S.question;
  if (S.phase === "idle") {
    $("qsource").style.display = "none";
    $("qtext").innerHTML = '<span class="qlab">候题中</span>出题人正在挑题,且候片刻…';
    $("qstatus").innerHTML = S.host === me.name ? "点击下方「出题」,向全楼广播题目" : "静候出题人出题";
    return;
  }
  if (S.phase === "over") {
    $("qsource").style.display = "none";
    $("qtext").innerHTML = '<span class="qlab">本局终</span>曲终人未散,请看结算榜';
    $("qstatus").innerHTML = S.host === me.name ? "可「再来一轮」或结束离场" : "出题人正在安排";
    return;
  }
  $("qsource").style.display = "";
  $("qsource").textContent = q.source;
  $("qtext").innerHTML = '<span class="qlab">上句</span>' + esc(q.q);
  if (S.phase === "question") {
    $("qstatus").innerHTML = S.host === me.name
      ? "题目已广播 · 倒计时抢答中"
      : (me.spectator ? "抢答中 · 围观" : "抢答中 · 输入下句发送");
  } else if (S.phase === "reveal") {
    if (q.winner) {
      $("qstatus").innerHTML = '<span class="win">【' + esc(q.winner) + '】抢答成功!</span> 下句:<span class="ans">「' + esc(q.a) + '」</span>';
    } else {
      $("qstatus").innerHTML = '无人答对 · 下句:<span class="ans">「' + esc(q.a) + '」</span>';
    }
  }
}

function renderControls(S) {
  $("hostPanel").style.display = me.host ? "" : "none";
  $("answerPanel").style.display = (!me.host && !me.spectator) ? "flex" : "none";
  $("feedback").textContent = me.spectator && !me.host ? "围观中 · 静赏即可" : "";
  if (!me.host) {
    const active = S.phase === "question" && S.question && !S.question.winner;
    $("ansInput").disabled = !active;
    $("btnSend").disabled = !active;
    if (!active) $("ansInput").placeholder = S.phase === "idle" ? "候题中…" : "已揭晓,静候下一题…";
    else $("ansInput").placeholder = "输入下句…";
    return;
  }
  const isQ = S.phase === "question";
  const isR = S.phase === "reveal";
  const isLast = S.round >= S.total;
  $("btnAsk").style.display = S.phase === "idle" ? "" : "none";
  $("btnReveal").style.display = isQ ? "" : "none";
  $("btnNext").style.display = isR ? "" : "none";
  $("btnNext").textContent = isLast ? "查看结算" : "下一题";
  $("btnEnd").style.display = S.phase === "over" ? "none" : "";
  $("hostLine").textContent =
    S.phase === "idle" ? (S.round === 0 ? "点击「出题」,向全楼广播题目" : "点击「出题」继续,或「结束本局」结算")
    : isQ ? "抢答倒计时中,可提前「揭晓答案」"
    : "点击「下一题」继续";
  const box = $("autoAsk");
  if (box.checked !== !!S.autoAsk) box.checked = !!S.autoAsk;
}

function renderBoard(S) {
  const rows = S.players.map((p, i) => {
    const top = i === 0 ? " top1" : i === 1 ? " top2" : i === 2 ? " top3" : "";
    return `<div class="brow${top} ${p.name === me.name ? "me" : ""}">
      <span class="rank">${i + 1}</span>
      <span class="nm">${esc(p.name)}${p.name === me.name ? ' <span class="me-mark">·我</span>' : ""}</span>
      <span class="badge ${badgeClass(p.title)}">${esc(p.title)}</span>
      <span class="score">${p.score}<i>分</i></span>
    </div>`;
  }).join("");
  $("board").innerHTML = rows || '<div class="brow"><span class="nm" style="color:var(--ink-faint)">暂无茶客入席</span></div>';
  $("boardCount").textContent = S.players.length + " 位";
}

function renderLog(S) {
  const lines = S.log || [];
  $("log").innerHTML = lines.map((l) => {
    const win = l.indexOf("抢答成功") >= 0;
    return `<div class="l${win ? " win" : ""}">${esc(l)}</div>`;
  }).join("");
  const box = $("log");
  if (lines.length !== lastLogCount) { box.scrollTop = box.scrollHeight; lastLogCount = lines.length; }
}

function renderBanners(S) {
  if (!S || S.phase !== "reveal" || !S.question) return;
  const key = S.round + "|" + S.question.winner + "|" + S.question.a;
  if (key === lastBannerKey) return;
  lastBannerKey = key;
  if (S.question.winner) {
    const isMe = S.question.winner === me.name;
    showBanner(
      isMe ? "恭喜!抢答成功" : "【" + S.question.winner + "】抢答成功!",
      "下句「" + S.question.a + "」· +1 分",
      isMe
    );
    if (isMe) toast("得 1 分!当前头衔:" + (S.players.find((p) => p.name === me.name) || {}).title);
  } else {
    showBanner("时辰到 · 无人答对", "答案:「" + S.question.a + "」", false);
  }
}

/* ---------------- 答题 ---------------- */
function sendAnswer() {
  const inp = $("ansInput");
  const text = inp.value.trim();
  if (!text) return;
  if (!S || S.phase !== "question") { toast("此刻不在抢答时间"); return; }
  if (Date.now() < sendLock) return;
  sendLock = Date.now() + 400;
  netAction("answer", { text });
  $("feedback").textContent = "已提交「" + text.slice(0, 12) + (text.length > 12 ? "…" : "") + "」,等待判定…";
  $("feedback").classList.remove("wrong");
}
function toggleAuto(on) { netAction("auto", { on }); }

$("ansInput").addEventListener("keydown", (e) => { if (e.key === "Enter") sendAnswer(); });

/* 倒计时团扇 */
setInterval(() => {
  const ring = $("cdRing");
  if (!S || S.phase !== "question" || !S.deadline) {
    if (ring && ring.style.display !== "none") ring.style.display = "none";
    return;
  }
  const total = QUESTION_SECONDS * 1000;
  const remain = Math.max(0, S.deadline - Date.now());
  const pct = Math.min(100, remain / total * 100);
  ring.style.display = "";
  ring.style.setProperty("--p", pct.toFixed(2));
  $("cdNum").textContent = Math.ceil(remain / 1000);
  ring.classList.toggle("urgent", remain <= 5000);
}, 200);
