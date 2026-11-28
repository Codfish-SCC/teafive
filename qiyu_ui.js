/* 茶楼奇遇记 — 对局渲染层(依赖 ui_common.js) */
"use strict";

const TILE_LABEL = { start: "大厅", end: "VIP包厢", quiz: "戏台", card: "后厨", rent: "掌柜", tea: "茶点", blank: "空" };
const TILE_ICON = { start: "🏮", end: "👑", quiz: "🎭", card: "🍵", rent: "💰", tea: "🥮", blank: "🀄" };

let lastLogCount = 0;
let lastDiceKey = "";

window.GAME.render = function (S) {
  renderTop(S);
  renderBoard(S);
  renderQuiz(S);
  renderEvent(S);
  renderControls(S);
  renderRank(S);
  renderLog(S);
  renderDiceBanner(S);
};

window.GAME.onOver = function (S) {
  const rows = standingsRows(S.standings || [], {
    extra(s) { return `<span class="badge">第 ${s.pos + 1} 格</span>`; },
  });
  const top = S.standings && S.standings[0];
  showOver(rows, S.winner ? "「" + S.winner + "」拔得头筹!" : "对局结束", me && me.host);
  if (top && S.winner) showBanner("本局魁首:" + S.winner, top.score + " 曲豆", S.winner === me.name);
};

function renderTop(S) {
  $("roomTag").textContent = "房 " + (room ? room.code : "----");
  $("turnName").textContent = S.turn || "—";
  const meP = S.players.find((p) => p.name === me.name);
  $("meChip").innerHTML = me.spectator
    ? '<span class="tname">围观中</span>'
    : meP ? `<b>${meP.score}</b> 曲豆 · 第 ${meP.pos + 1} 格` : "";
  const die = $("dieBox");
  if (S.phase === "move" && S.dice) {
    die.style.display = "";
    die.textContent = S.dice;
  } else if (S.phase === "roll") {
    die.style.display = "";
    die.textContent = "?";
  } else {
    die.style.display = "none";
  }
}

function renderBoard(S) {
  const grid = $("boardgrid");
  let html = "";
  for (let i = 0; i < S.boardSize; i++) {
    const t = TILE_TYPES[i];
    const rc = tileRC(i);
    const here = S.players.filter((p) => p.pos === i);
    html += `<div class="tile ${t}" data-idx="${i}">
      <span class="idx">${i + 1}</span>
      <span class="ti">${TILE_ICON[t]}</span>
      <span>${TILE_LABEL[t]}</span>
      <div class="tokens">${here.map((p) => `<span class="tok" style="background:${p.color}">${esc(p.name[0])}</span>`).join("")}</div>
    </div>`;
  }
  grid.innerHTML = html;
}

function renderQuiz(S) {
  const card = $("quizCard");
  if (S.phase !== "quiz" || !S.question) { card.style.display = "none"; return; }
  card.style.display = "";
  $("quizText").textContent = S.question.q;
  const myTurn = S.turn === me.name && !me.spectator;
  $("quizOpts").innerHTML = myTurn
    ? S.question.options.map((o, i) =>
        `<button class="btn" onclick="netAction('pick', { idx: ${i} })"><b>${"ABCD"[i]}.</b> ${esc(o)}</button>`).join("")
    : `<div class="phase-line">【${esc(S.turn)}】正在答题,诸位且看…</div>`;
}

function renderEvent(S) {
  const card = $("eventCard");
  if (S.phase === "card" && S.card) {
    card.style.display = "";
    $("eventTitle").textContent = "后厨 · 「" + S.card.name + "」";
    $("eventSub").textContent = S.turn + " 抽中特调,曲豆 +" + S.card.gain;
    return;
  }
  if (S.phase === "event") {
    card.style.display = "";
    $("eventTitle").textContent = "事件结算…";
    $("eventSub").textContent = "轮到下一位";
    return;
  }
  card.style.display = "none";
}

function renderControls(S) {
  const myTurn = S.turn === me.name && !me.spectator;
  $("btnRoll").style.display = myTurn && S.phase === "roll" ? "" : "none";
  $("btnEnd").style.display = me.host && S.phase !== "over" ? "" : "none";
  $("phaseLine").textContent =
    S.phase === "over" ? "本局已结算"
    : S.phase === "roll" ? (myTurn ? "轮到你掷骰子" : "等待【" + S.turn + "】掷骰子")
    : S.phase === "move" ? "【" + S.turn + "】移动中…"
    : S.phase === "quiz" ? "戏台答题中"
    : S.phase === "card" ? "后厨抽卡中"
    : "事件结算中…";
}

function renderRank(S) {
  const sorted = [...S.players].sort((a, b) => b.score - a.score || b.pos - a.pos);
  $("rankList").innerHTML = sorted.map((p, i) => {
    const top = i === 0 ? " top1" : i === 1 ? " top2" : i === 2 ? " top3" : "";
    return `<div class="brow${top} ${p.name === me.name ? "me" : ""}">
      <span class="rank">${i + 1}</span>
      <span class="nm">${esc(p.name)}${p.name === me.name ? ' <span class="me-mark">·我</span>' : ""}</span>
      <span class="badge">第 ${p.pos + 1} 格</span>
      <span class="score">${p.score}<i>曲豆</i></span>
    </div>`;
  }).join("");
}

function renderLog(S) {
  const lines = S.log || [];
  $("log").innerHTML = lines.map((l) => `<div class="l">${esc(l)}</div>`).join("");
  const box = $("log");
  if (lines.length !== lastLogCount) { box.scrollTop = box.scrollHeight; lastLogCount = lines.length; }
}

function renderDiceBanner(S) {
  if (S.phase === "over") return;
  if (S.phase === "quiz" && S.question && S.turn === me.name) {
    // 静默:题目在卡片里
    return;
  }
}
