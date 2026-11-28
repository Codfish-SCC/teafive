/* 看图猜戏 — 对局渲染层(依赖 ui_common.js) */
"use strict";

let lastBannerKey = "";
let lastLogCount = 0;
let myTried = false;

window.GAME.render = function (S) {
  renderTop(S);
  renderQuestion(S);
  renderControls(S);
  renderBoard(S);
  renderLog(S);
  renderBanner(S);
};

window.GAME.onOver = function (S) {
  const rows = standingsRows(S.standings || []);
  const top = S.standings && S.standings[0];
  showOver(rows, top ? "「" + top.name + "」以 " + top.score + " 分夺魁!" : "对局结束", me && me.host);
  if (top) showBanner("本局魁首:" + top.name, top.score + " 分", top.name === me.name);
};

window.GAME.onPrivate = function (p) {
  if (!p || p.kind !== "wrong") return;
  myTried = true;
  toast("猜错了 —— " + p.hint, 2600);
};

function renderTop(S) {
  $("roomTag").textContent = "房 " + (room ? room.code : "----");
  $("roundChip").textContent =
    S.phase === "over" ? "本局已结算"
    : S.phase === "idle" && S.round === 0 ? "候题 · 共 " + S.total + " 题"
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
    chip.innerHTML = `<b>${meP.score}</b> 分 · <span class="tname">抢答手</span>`;
  } else {
    chip.style.display = "none";
  }
}

function renderQuestion(S) {
  if (S.phase === "idle" || S.phase === "over" || !S.question) {
    $("qemoji").textContent = S.phase === "over" ? "本局终" : "候题中…";
    $("qhint").textContent = S.phase === "over" ? "曲终人未散,请看结算榜" : "出题人正在挑选表情包";
    $("qopts").innerHTML = "";
    return;
  }
  const q = S.question;
  $("qemoji").textContent = q.emoji;
  const revealed = S.phase === "reveal";
  const iTried = q.triedNames.indexOf(me.name) >= 0;
  myTried = iTried;
  if (revealed && q.winner) {
    $("qhint").innerHTML = '<span class="tname">【' + esc(q.winner) + '】抢答成功!</span> 答案:「' + esc(q.options[q.ans]) + '」';
  } else if (revealed) {
    $("qhint").textContent = "无人答对 · 答案:「" + q.options[q.ans] + "」";
  } else if (iTried) {
    $("qhint").textContent = "你已经猜过了,且看他人";
  } else {
    $("qhint").textContent = "点击选项抢答,每题只有一次机会";
  }
  $("qopts").innerHTML = q.options.map((o, i) => {
    const cls = [];
    if (revealed && i === q.ans) cls.push("correct");
    if (iTried && i !== q.ans) cls.push("locked");
    const disabled = revealed || iTried || me.host || me.spectator;
    return `<button class="btn ${cls.join(" ")}" ${disabled ? "disabled" : ""} onclick="pick(${i})"><b>${"ABCD"[i]}.</b> ${esc(o)}</button>`;
  }).join("");
}

function renderControls(S) {
  $("hostPanel").style.display = me.host ? "" : "none";
  $("answerPanel").style.display = me.host ? "none" : "";
  $("answerPanel").textContent = me.spectator
    ? "围观中 · 静赏即可"
    : S.phase === "question" ? "抢答中 · 点上面的选项!" : "静候出题人出题";
  if (!me.host) return;
  const isQ = S.phase === "question";
  const isR = S.phase === "reveal";
  const isLast = S.round >= S.total;
  $("btnAsk").style.display = S.phase === "idle" ? "" : "none";
  $("btnReveal").style.display = isQ ? "" : "none";
  $("btnNext").style.display = isR ? "" : "none";
  $("btnNext").textContent = isLast ? "查看结算" : "下一题";
  $("btnEnd").style.display = S.phase === "over" ? "none" : "";
  $("hostLine").textContent =
    S.phase === "idle" ? (S.round === 0 ? "点击「出题」,向全楼广播表情包" : "点击「出题」继续,或「结束本局」")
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
      <span class="score">${p.score}<i>分</i></span>
    </div>`;
  }).join("");
  $("board").innerHTML = rows || '<div class="brow"><span class="nm" style="color:var(--ink-faint)">暂无茶客入席</span></div>';
  $("boardCount").textContent = S.players.length + " 位";
}

function renderLog(S) {
  const lines = S.log || [];
  $("log").innerHTML = lines.map((l) => {
    const win = l.indexOf("秒答") >= 0 || l.indexOf("抢答") >= 0 && l.indexOf("成功") >= 0;
    return `<div class="l${win ? " win" : ""}">${esc(l)}</div>`;
  }).join("");
  const box = $("log");
  if (lines.length !== lastLogCount) { box.scrollTop = box.scrollHeight; lastLogCount = lines.length; }
}

function renderBanner(S) {
  if (S.phase !== "reveal" || !S.question) return;
  const key = S.round + "|" + S.question.winner;
  if (key === lastBannerKey) return;
  lastBannerKey = key;
  if (S.question.winner) {
    const isMe = S.question.winner === me.name;
    showBanner(isMe ? "恭喜!秒答成功" : "【" + S.question.winner + "】抢答成功!", "答案:「" + S.question.options[S.question.ans] + "」· +10 分", isMe);
  } else {
    showBanner("时辰到 · 无人答对", "答案:「" + S.question.options[S.question.ans] + "」", false);
  }
}

function pick(idx) {
  if (!S || S.phase !== "question") { toast("此刻不在抢答时间"); return; }
  netAction("pick", { idx });
}
function toggleAuto(on) { netAction("auto", { on }); }

/* 倒计时团扇 */
setInterval(() => {
  const ring = $("cdRing");
  if (!S || S.phase !== "question" || !S.deadline) {
    if (ring && ring.style.display !== "none") ring.style.display = "none";
    return;
  }
  const total = EMOJI_SECONDS * 1000;
  const remain = Math.max(0, S.deadline - Date.now());
  const pct = Math.min(100, remain / total * 100);
  ring.style.display = "";
  ring.style.setProperty("--p", pct.toFixed(2));
  $("cdNum").textContent = Math.ceil(remain / 1000);
  ring.classList.toggle("urgent", remain <= 5000);
}, 200);
