/* 茶楼飞花令 · 联机游戏共享 UI 层。
 * 页面需在加载本文件前定义:
 *   window.GAME = { type:"feiling", title:"茶楼飞花令", sub:"…", minPlayers:2,
 *                   render(state), onPrivate(pending), onOver(state)?(可选) }
 *   window.ENGINES = { feiling: FeilingEngine, … }
 * 页面需包含的元素: #splash/#splashStatus、#connbar、#entryView(#nick/#codeInput)、
 * #roomView(#roomCode/#roomHint/#seatgrid/#specrow/#btnStart)、#gameView、
 * #banner(#bannerText/#bannerSub)、#overOverlay(#overCard/#overRows/#overSub/#btnAgain/#btnBack)、#toasts。
 */
"use strict";

const $ = (id) => document.getElementById(id);

let net = null;
let me = null;
let room = null;
let S = null;
let firstConnDone = false;
let overShown = false;

/* ---------------- 工具 ---------------- */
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
function setSplashStatus(text) { const el = $("splashStatus"); if (el) el.textContent = text; }
function hideSplash() {
  const sp = $("splash");
  if (!sp) return;
  sp.classList.add("hide");
  setTimeout(() => { sp.remove(); }, 600);
}
function showConnBar(text) { const b = $("connbar"); b.textContent = text; b.style.display = "block"; }
function hideConnBar() { $("connbar").style.display = "none"; }
function showBanner(b1, b2, isMe) {
  const b = $("banner");
  $("bannerText").textContent = b1;
  $("bannerSub").textContent = b2 || "";
  b.classList.toggle("me-win", !!isMe);
  b.classList.add("show");
  clearTimeout(showBanner._t);
  showBanner._t = setTimeout(() => b.classList.remove("show"), 2800);
}
function showOver(rowsHtml, subText, showAgain) {
  $("overRows").innerHTML = rowsHtml;
  $("overSub").textContent = subText;
  $("btnAgain").style.display = showAgain ? "" : "none";
  $("overOverlay").classList.add("on");
}
/* 关闭结算弹层 / 再来一局(先关弹层再发动作) */
function hideOverNow() {
  const o = $("overOverlay");
  if (o) o.classList.remove("on");
}
function againGame() {
  hideOverNow();
  netAction("again");
}
function standingsRows(list, opts) {
  opts = opts || {};
  return list.map((s, i) => {
    const top = i === 0 ? " top1" : i === 1 ? " top2" : i === 2 ? " top3" : "";
    const extra = opts.extra ? opts.extra(s) : "";
    return `<div class="brow${top}">
      <span class="rank">${i + 1}</span>
      <span class="nm">${esc(s.name)}</span>
      ${opts.badge ? `<span class="badge ${opts.badge(s)}">${esc(opts.badgeText ? opts.badgeText(s) : "")}</span>` : ""}
      ${extra}
      <span class="score">${opts.score ? opts.score(s) : s.score}<i>分</i></span>
    </div>`;
  }).join("");
}

/* ---------------- 连接 ---------------- */
function ensureNet() {
  if (net) return;
  net = new ChalouNet({
    engines: window.ENGINES,
    onMessage: handle,
    onConn() {
      hideConnBar();
      if (!firstConnDone) {
        firstConnDone = true;
        setSplashStatus("已入楼");
        hideSplash();
        const saved = JSON.parse(localStorage.getItem("chalou_net") || "{}");
        // 只自动回到同一游戏的房间,避免跨游戏串房
        if (saved && saved.code && saved.name && saved.game === window.GAME.type) {
          net.join(saved.code, saved.name, !!saved.spectator);
        }
      }
    },
    onDrop() {
      if (me) showConnBar("与茶楼的连接断了,正在重连…");
      else setSplashStatus("正在重连…");
    },
  });
}

/* ---------------- 消息入口 ---------------- */
function handle(msg) {
  switch (msg.t) {
    case "welcome": me = msg.you; renderRoom(); break;
    case "room": room = msg.room; renderRoom(); break;
    case "state":
      S = msg.state;
      enterGameView();
      if (window.GAME.render) window.GAME.render(S);
      if (S.phase !== "over") overShown = false;   // 每局结束后允许再次弹结算
      if (S.phase === "over" && window.GAME.onOver && !overShown) { overShown = true; window.GAME.onOver(S); }
      break;
    case "private":
      if (window.GAME.onPrivate) window.GAME.onPrivate(msg.pending);
      break;
    case "err": toast("⚠ " + msg.msg, 3000); break;
    case "hostgone":
      hideOverNow();
      showBanner("房主已离场", "房间解散 · 请另开一局", false);
      toast("房主已离场,房间解散", 3200);
      localStorage.removeItem("chalou_net");
      me = null; room = null; S = null;
      if (net) net.detach();
      renderRoom();
      break;
  }
}

/* ---------------- 进房 / 房间 ---------------- */
function myName() {
  const v = $("nick").value.trim();
  return v || ("茶客" + Math.floor(Math.random() * 1000));
}
function createRoom() {
  const name = myName();
  localStorage.setItem("chalou_name", name);
  localStorage.removeItem("chalou_net");
  ensureNet();
  net.create(name, window.GAME.type);
}
function joinRoom(spectate) {
  const code = $("codeInput").value.trim();
  if (!/^\d{4}$/.test(code)) { toast("请输入 4 位房号"); return; }
  const name = myName();
  localStorage.setItem("chalou_name", name);
  localStorage.setItem("chalou_net", JSON.stringify({ code, name, spectator: spectate, game: window.GAME.type }));
  ensureNet();
  net.join(code, name, spectate);
}
function startRoom() { if (net) net.act({ a: "start" }); }
function leaveRoom() {
  localStorage.removeItem("chalou_net");
  me = null; room = null; S = null;
  if (net) { try { net.leave(); } catch (e) {} }
  setTimeout(() => location.reload(), 400);
}
function netAction(a, extra) {
  if (!net) return;
  const obj = { a };
  if (extra) Object.assign(obj, extra);
  net.act(obj);
}

function renderRoom() {
  const inRoom = !!(me && room);
  $("entryView").style.display = inRoom ? "none" : "";
  $("roomView").style.display = inRoom ? "" : "none";
  $("gameView").style.display = "none";
  if (!inRoom) {
    if (localStorage.getItem("chalou_name")) $("nick").value = localStorage.getItem("chalou_name");
    return;
  }
  $("roomCode").textContent = room.code;
  const isHost = me.host;
  $("roomHint").textContent = isHost
    ? "将此房号告知同席。人齐后开局。"
    : "等待房主开局…";
  let seats = "";
  for (const p of room.players) {
    seats += `<div class="seat ${p.name === me.name ? "me" : ""} ${p.online ? "" : "offline"}">
      <span class="dot" style="background:${p.color}"></span>
      <span class="nm">${esc(p.name)}</span>
      ${p.name === room.host ? '<span class="tag">房主</span>' : ""}</div>`;
  }
  for (const s of room.spectators) {
    seats += `<div class="seat ${s.name === me.name ? "me" : ""}">
      <span class="dot" style="background:#8a8577"></span>
      <span class="nm">${esc(s.name)}</span><span class="tag">围观</span></div>`;
  }
  $("seatgrid").innerHTML = seats || '<div class="seat"><span class="nm" style="color:var(--ink-faint)">虚位以待…</span></div>';
  $("specrow").textContent = "茶客 " + room.players.length + " 位 · 围观 " + room.spectators.length + " 位";
  const min = (window.GAME && window.GAME.minPlayers) || 2;
  const ready = !room.started && room.players.length >= min;
  const btn = $("btnStart");
  btn.disabled = !(isHost && ready);
  btn.textContent = room.started
    ? "对局进行中"
    : ready ? "开局" : "开局(需 " + min + " 人)";
}

function enterGameView() {
  $("entryView").style.display = "none";
  $("roomView").style.display = "none";
  $("gameView").style.display = "";
}

/* ---------------- 启动 ---------------- */
if (typeof bootLog === "function") bootLog("ui_common.js loaded");
// 点击弹层空白处可关闭结算弹层
if (typeof document !== "undefined" && document.getElementById("overOverlay")) {
  document.getElementById("overOverlay").addEventListener("click", function (e) {
    if (e.target && e.target.id === "overOverlay") hideOverNow();
  });
}
try {
  ensureNet();
} catch (e) {
  showConnBar("⚠ " + (e && e.message ? e.message : e));
  hideSplash();
}
