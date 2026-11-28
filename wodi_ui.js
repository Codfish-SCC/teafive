/* 梨园谁是卧底 — 对局渲染层(依赖 ui_common.js) */
"use strict";

let myWord = null;
let lastLogCount = 0;
let lastElimKey = "";

window.GAME.render = function (S) {
  renderWord();
  renderStatus(S);
  renderDescs(S);
  renderAction(S);
  renderPlayers(S);
  renderLog(S);
  renderElimBanner(S);
};

window.GAME.onOver = function (S) {
  const rows = standingsRows(S.standings || [], {
    badge(s) { return s.alive ? "piaoyou" : "shutong"; },
    badgeText(s) { return s.alive ? "存活" : "出局"; },
  });
  const spy = S.spyName;
  let sub = "对局结束";
  if (S.winner === "civilian") sub = "卧底【" + spy + "】被抓 · 平民获胜,每人 +2 分";
  else if (S.winner === "spy") sub = "卧底【" + spy + "】潜伏成功 +3 分";
  else sub = "本局作废";
  showOver(rows, sub, me && me.host);
  showBanner(S.winner === "civilian" ? "平民获胜!" : S.winner === "spy" ? "卧底获胜!" : "本局作废", "卧底是:" + (spy || "?"), false);
};

window.GAME.onPrivate = function (p) {
  if (!p) return;
  if (p.kind === "word") {
    myWord = p.word;
    renderWord();
  } else if (p.kind === "reject") {
    toast("⚠ " + p.msg, 3000);
  }
};

function renderWord() {
  const card = $("wordCard");
  if (!myWord || (me && me.spectator)) { card.style.display = "none"; return; }
  card.style.display = "";
  $("myWord").textContent = myWord;
  const role = $("myRole");
  role.textContent = "身份保密 · 听其言,辨其词";
  role.className = "role civ";
}

function renderStatus(S) {
  const meP = S.players.find((p) => p.name === me.name);
  let line;
  switch (S.phase) {
    case "word": line = "词语已发放 · 记住你的词,稍候开讲"; break;
    case "describe": line = "第 " + S.round + " 轮描述 · 正在描述:【" + S.turn + "】"; break;
    case "vote": line = "投票中 · " + S.votedCount + "/" + S.aliveCount + " 人已投"; break;
    case "reveal": line = "结果揭晓…"; break;
    case "over": line = "本局结束"; break;
    default: line = "…";
  }
  $("statusLine").textContent = line;
  $("roomTag").textContent = "房 " + (room ? room.code : "----");
}

function renderDescs(S) {
  const list = S.descriptions || [];
  $("descList").innerHTML = list.length
    ? list.map((d) => `<div class="descrow ${d.text ? "" : "empty"}">
        <span class="dn">${esc(d.name)}</span>
        <span class="dt">${d.text ? "「" + esc(d.text) + "」" : "(沉默)"}</span>
      </div>`).join("")
    : '<div class="descrow empty"><span class="dt">尚无描述</span></div>';
  $("descCount").textContent = list.length + " 条";
}

function renderAction(S) {
  const meP = S.players.find((p) => p.name === me.name);
  const alive = meP && meP.alive && !me.spectator;
  const myDescribeTurn = alive && S.phase === "describe" && S.turn === me.name;
  const myVoteTurn = alive && S.phase === "vote" && !meP.voted;

  $("descForm").style.display = myDescribeTurn ? "flex" : "none";
  if (myDescribeTurn) $("descInput").focus();

  const vg = $("voteGrid");
  if (myVoteTurn) {
    vg.style.display = "";
    vg.innerHTML = S.players
      .filter((p) => p.alive && p.name !== me.name)
      .map((p) => `<button class="btn" onclick="submitVote('${esc(p.name)}')">${esc(p.name)}</button>`).join("");
  } else {
    vg.style.display = "none";
    vg.innerHTML = "";
  }

  $("phaseLine").textContent =
    S.phase === "word" ? "等待进入描述…"
    : S.phase === "describe" ? (myDescribeTurn ? "轮到你描述,一句话即可(别提词)" : me.spectator ? "围观中" : alive ? "等待【" + S.turn + "】描述" : "你已出局,静观其变")
    : S.phase === "vote" ? (myVoteTurn ? "请投票:谁是卧底?" : me.spectator ? "围观中" : alive ? "已投票,等待其他人…" : "你已出局")
    : S.phase === "reveal" ? "结果揭晓…"
    : "本局结束";

  $("hostRow").style.display = me.host ? "" : "none";
}

function renderPlayers(S) {
  $("playersList").innerHTML = S.players.map((p) => {
    const st = !p.alive ? '<span class="st">出局</span>'
      : S.phase === "describe" ? (p.described ? '<span class="st done">已描述</span>' : '<span class="st">待描述</span>')
      : S.phase === "vote" ? (p.voted ? '<span class="st done">已投</span>' : '<span class="st">待投</span>')
      : "";
    return `<div class="pchip ${p.alive ? "" : "dead"}">
      <span class="dot" style="background:${p.color}"></span>
      <span class="nm">${esc(p.name)}${p.name === me.name ? " (我)" : ""}</span>
      ${st}
      <span class="score">${p.score}<i>分</i></span>
    </div>`;
  }).join("");
}

function renderLog(S) {
  const lines = S.log || [];
  $("log").innerHTML = lines.map((l) => `<div class="l">${esc(l)}</div>`).join("");
  const box = $("log");
  if (lines.length !== lastLogCount) { box.scrollTop = box.scrollHeight; lastLogCount = lines.length; }
}

function renderElimBanner(S) {
  const last = S.eliminated && S.eliminated[S.eliminated.length - 1];
  if (!last) return;
  const key = S.eliminated.length + "|" + last.name + "|" + last.role;
  if (key === lastElimKey) return;
  lastElimKey = key;
  if (last.role === "卧底") showBanner("卧底出局!", "【" + last.name + "】正是卧底", false);
  else showBanner("抓错了…", "【" + last.name + "】是平民", false);
}

function submitDesc() {
  const text = $("descInput").value.trim();
  if (!text) { toast("写一句描述吧"); return; }
  netAction("describe", { text });
  $("descInput").value = "";
}
function submitVote(target) {
  netAction("vote", { target });
}
$("descInput").addEventListener("keydown", (e) => { if (e.key === "Enter") submitDesc(); });
