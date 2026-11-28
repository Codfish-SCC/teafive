/* UI 冒烟测试:用 DOM 桩在 Node 里跑通 5 个游戏各自的渲染路径
 * (进房/房间/对局各阶段/结算),确认无运行时异常。运行:node test_ui_smoke.js */
"use strict";

const vm = require("vm");
const fs = require("fs");
const path = require("path");

let failures = 0;
function ok(cond, label) {
  if (cond) console.log("  ✓", label);
  else { failures++; console.error("  ✗ FAIL:", label); }
}

/* ---- DOM 桩 ---- */
function makeSandbox() {
  const els = {};
  function makeEl(id) {
    return {
      id,
      style: {},
      dataset: {},
      children: [],
      _html: "",
      textContent: "",
      offsetWidth: 0, offsetHeight: 0,
      scrollTop: 0, scrollHeight: 0,
      classList: {
        _set: new Set(),
        add(c) { this._set.add(c); },
        remove(c) { this._set.delete(c); },
        toggle(c, on) {
          const want = on === undefined ? !this._set.has(c) : !!on;
          want ? this._set.add(c) : this._set.delete(c);
          return want;
        },
        contains(c) { return this._set.has(c); },
      },
      addEventListener() {},
      appendChild(c) { this.children.push(c); },
      remove() {},
      focus() {},
      onclick: null,
      set innerHTML(v) { this._html = String(v); },
      get innerHTML() { return this._html; },
    };
  }
  const allEls = [];
  const document = {
    getElementById(id) { if (!els[id]) els[id] = makeEl(id); return els[id]; },
    createElement() { const e = makeEl("anon-" + allEls.length); allEls.push(e); return e; },
    querySelector(sel) {
      // 支持 [data-r="x"][data-c="y"] 与 .class 查询
      const m = sel.match(/\[data-r="(\d+)"\]\[data-c="(\d+)"\]/);
      if (m) return allEls.find((e) => e.dataset.r === m[1] && e.dataset.c === m[2]) || null;
      return null;
    },
  };
  const store = {};
  const sandbox = {
    document,
    localStorage: {
      getItem(k) { return store[k] || null; },
      setItem(k, v) { store[k] = String(v); },
      removeItem(k) { delete store[k]; },
    },
    requestAnimationFrame(fn) { fn(); return 0; },
    setInterval() { return 0; },
    clearInterval() {},
    clearTimeout() {},
    location: { reload() {} },
    console,
    TextDecoder, TextEncoder,
    Date, Math, JSON, Promise, Set, Map, Object, Array, String, Number, Boolean, RegExp, Error,
    setTimeout, clearTimeout,
  };
  sandbox.window = sandbox;
  sandbox.self = sandbox;
  sandbox.globalThis = sandbox;
  return { sandbox, document, els };
}

function freshGame(files, globals) {
  const { sandbox } = makeSandbox();
  // 注入游戏代码依赖
  sandbox.ChalouNet = require("./net.js");
  sandbox.FeilingEngine = require("./feiling_engine.js").FeilingEngine;
  sandbox.QiyuEngine = require("./qiyu_engine.js").QiyuEngine;
  sandbox.EmojiEngine = require("./emoji_engine.js").EmojiEngine;
  sandbox.WodiEngine = require("./wodi_engine.js").WodiEngine;
  sandbox.QUESTION_SECONDS = require("./feiling_engine.js").QUESTION_SECONDS;
  sandbox.EMOJI_SECONDS = require("./emoji_engine.js").EMOJI_SECONDS;
  sandbox.TILE_TYPES = require("./qiyu_engine.js").TILE_TYPES;
  sandbox.tileRC = require("./qiyu_engine.js").tileRC;
  sandbox.LlkGame = require("./llk_engine.js").LlkGame;
  sandbox.reshuffle = require("./llk_engine.js").reshuffle;
  sandbox.COLS = 6; sandbox.ROWS = 8; sandbox.TYPES = 12; sandbox.TOTAL_TIME = 240;
  sandbox.mqtt = { connect() { return { on() { return this; }, subscribe() {}, publish() {}, end() {} }; } };
  Object.assign(sandbox, globals || {});
  const ctx = vm.createContext(sandbox);
  for (const f of files) {
    vm.runInContext(fs.readFileSync(path.join(__dirname, f), "utf8"), ctx, { filename: f });
  }
  return ctx;
}
function push(ctx, msg) { vm.runInContext("handle(" + JSON.stringify(msg) + ")", ctx); }

function gameBase(extra) {
  return Object.assign({
    phase: "idle", host: "房主", round: 0, total: 50, autoAsk: false,
    deadline: null, question: null,
    players: [{ name: "茶客甲", color: "#b03a2e", score: 2, title: "书童" }],
    log: [], standings: null,
  }, extra || {});
}

/* ============ 1. 飞花令 ============ */
console.log("[1] 飞花令 UI");
{
  const ctx = freshGame(["ui_common.js", "feiling_ui.js"], {
    GAME: { type: "feiling", minPlayers: 2 },
  });
  push(ctx, { t: "welcome", you: { name: "房主", seat: 0, spectator: false, host: true, color: "#b03a2e" } });
  push(ctx, { t: "room", room: { code: "2046", host: "房主", players: [{ name: "房主", seat: 0, color: "#b03a2e", online: true }], spectators: [], started: false } });
  push(ctx, { t: "state", state: gameBase() });
  push(ctx, { t: "state", state: gameBase({ phase: "question", round: 1, deadline: Date.now() + 30000, question: { q: "良辰美景奈何天", source: "《牡丹亭·惊梦》", a: null, winner: null } }) });
  push(ctx, { t: "state", state: gameBase({ phase: "reveal", round: 1, question: { q: "良辰美景奈何天", source: "《牡丹亭·惊梦》", a: "赏心乐事谁家院", winner: "茶客甲" }, players: [{ name: "茶客甲", color: "#b03a2e", score: 3, title: "书童" }] }) });
  push(ctx, { t: "state", state: gameBase({ phase: "over", standings: [{ name: "茶客甲", score: 6, title: "书童" }] }) });
  push(ctx, { t: "err", msg: "测试" });
  ok(true, "房主/茶客各阶段渲染无异常");
  // 修复回归:第一局结束后弹层能再次弹出(overShown 复位)
  vm.runInContext(
    "var overCount = 0; var _origOver = window.GAME.onOver; window.GAME.onOver = function (S) { overCount++; _origOver(S); };",
    ctx
  );
  push(ctx, { t: "state", state: gameBase({ phase: "idle", round: 0, standings: null }) });
  push(ctx, { t: "state", state: gameBase({ phase: "over", standings: [{ name: "茶客甲", score: 7, title: "书童" }] }) });
  const overCount = vm.runInContext("overCount", ctx);
  ok(overCount === 1, "第二局结束再次弹出结算(overShown 已复位)");
  // 修复回归:房主离场提示处理
  push(ctx, { t: "hostgone" });
  ok(vm.runInContext("me === null && room === null", ctx), "房主离场后回到大厅(me/room 已清空)");
}

/* ============ 2. 茶楼奇遇记 ============ */
console.log("[2] 茶楼奇遇记 UI");
{
  const ctx = freshGame(["ui_common.js", "qiyu_ui.js"], {
    GAME: { type: "qiyu", minPlayers: 2 },
  });
  const base = {
    phase: "roll", turn: "P1", host: "P1", boardSize: 36, endTile: 35, winScore: 100,
    dice: null, question: null, card: null, winner: null,
    players: [{ name: "P1", color: "#b03a2e", pos: 0, score: 0 }, { name: "P2", color: "#2f6b4f", pos: 0, score: 0 }],
    log: [], standings: null,
  };
  push(ctx, { t: "welcome", you: { name: "P1", seat: 0, spectator: false, host: true, color: "#b03a2e" } });
  push(ctx, { t: "room", room: { code: "2046", host: "P1", players: [{ name: "P1", seat: 0, color: "#b03a2e", online: true }], spectators: [], started: false } });
  push(ctx, { t: "state", state: base });
  push(ctx, { t: "state", state: Object.assign({}, base, { phase: "move", dice: 4, players: [{ name: "P1", color: "#b03a2e", pos: 4, score: 0 }, { name: "P2", color: "#2f6b4f", pos: 0, score: 0 }] }) });
  push(ctx, { t: "state", state: Object.assign({}, base, { phase: "quiz", question: { q: "《牡丹亭》的作者是?", options: ["关汉卿", "汤显祖", "孔尚任", "洪昇"], ans: 1 }, players: [{ name: "P1", color: "#b03a2e", pos: 6, score: 0 }, { name: "P2", color: "#2f6b4f", pos: 0, score: 0 }] }) });
  push(ctx, { t: "state", state: Object.assign({}, base, { phase: "card", card: { name: "桂花乌龙冷萃", gain: 5 }, players: [{ name: "P1", color: "#b03a2e", pos: 7, score: 5 }, { name: "P2", color: "#2f6b4f", pos: 0, score: 0 }] }) });
  push(ctx, { t: "state", state: Object.assign({}, base, { phase: "over", winner: "P1", standings: [{ name: "P1", pos: 35, score: 40 }, { name: "P2", pos: 20, score: 30 }] }) });
  ok(true, "掷骰/移动/戏台/后厨/结算渲染无异常");
}

/* ============ 3. 看图猜戏 ============ */
console.log("[3] 看图猜戏 UI");
{
  const ctx = freshGame(["ui_common.js", "emoji_ui.js"], {
    GAME: { type: "emoji", minPlayers: 2 },
  });
  const base = {
    phase: "idle", host: "房主", round: 0, total: 20, autoAsk: false,
    deadline: null, question: null,
    players: [{ name: "茶客甲", color: "#b03a2e", score: 0 }],
    log: [], standings: null,
  };
  push(ctx, { t: "welcome", you: { name: "茶客甲", seat: 1, spectator: false, host: false, color: "#b03a2e" } });
  push(ctx, { t: "room", room: { code: "2046", host: "房主", players: [{ name: "房主", seat: 0, color: "#2f6b4f", online: true }, { name: "茶客甲", seat: 1, color: "#b03a2e", online: true }], spectators: [], started: true } });
  push(ctx, { t: "state", state: base });
  push(ctx, { t: "state", state: Object.assign({}, base, { phase: "question", round: 1, deadline: Date.now() + 20000, question: { emoji: "🦋👫🎻", options: ["红楼梦", "梁祝", "白蛇传", "牡丹亭"], ans: 1, winner: null, triedNames: [] } }) });
  push(ctx, { t: "private", pending: { kind: "wrong", hint: "化蝶 + 小提琴协奏曲" } });
  push(ctx, { t: "state", state: Object.assign({}, base, { phase: "reveal", round: 1, question: { emoji: "🦋👫🎻", options: ["红楼梦", "梁祝", "白蛇传", "牡丹亭"], ans: 1, winner: "茶客甲", triedNames: ["茶客甲"] }, players: [{ name: "茶客甲", color: "#b03a2e", score: 10 }] }) });
  push(ctx, { t: "state", state: Object.assign({}, base, { phase: "over", standings: [{ name: "茶客甲", score: 10 }] }) });
  ok(true, "Emoji 出题/答错提示/揭晓/结算渲染无异常");
}

/* ============ 4. 谁是卧底 ============ */
console.log("[4] 谁是卧底 UI");
{
  const ctx = freshGame(["ui_common.js", "wodi_ui.js"], {
    GAME: { type: "wodi", minPlayers: 4 },
  });
  const base = {
    phase: "describe", host: "P1", round: 1, turn: "P2",
    players: [
      { name: "P1", color: "#b03a2e", alive: true, score: 0, described: true, voted: false, late: false },
      { name: "P2", color: "#2f6b4f", alive: true, score: 0, described: false, voted: false, late: false },
      { name: "P3", color: "#3f5c8f", alive: true, score: 0, described: false, voted: false, late: false },
      { name: "P4", color: "#8a6d2f", alive: false, score: 0, described: true, voted: false, late: false },
    ],
    descriptions: [{ name: "P1", text: "是一个词" }],
    votedCount: 0, aliveCount: 3, eliminated: [], winner: null, spyName: null,
    log: [], standings: null,
  };
  push(ctx, { t: "welcome", you: { name: "P2", seat: 1, spectator: false, host: false, color: "#2f6b4f" } });
  push(ctx, { t: "room", room: { code: "2046", host: "P1", players: [{ name: "P1", seat: 0, color: "#b03a2e", online: true }, { name: "P2", seat: 1, color: "#2f6b4f", online: true }], spectators: [], started: true } });
  push(ctx, { t: "private", pending: { kind: "word", word: "盖碗茶" } });
  push(ctx, { t: "state", state: base });
  push(ctx, { t: "state", state: Object.assign({}, base, { phase: "vote", turn: null, descriptions: [{ name: "P1", text: "是一个词" }, { name: "P2", text: "都知道的" }, { name: "P3", text: "不多说" }], votedCount: 1, players: base.players.map((p) => Object.assign({}, p, { described: true })) }) });
  push(ctx, { t: "state", state: Object.assign({}, base, { phase: "over", winner: "civilian", spyName: "P3", standings: [{ name: "P1", score: 2, alive: true }, { name: "P2", score: 2, alive: true }] }) });
  ok(true, "发词/描述/投票/结算渲染无异常");
}

/* ============ 5. 脸谱连连看 ============ */
console.log("[5] 脸谱连连看 UI");
async function llkTests() {
  const { sandbox } = makeSandbox();
  sandbox.LlkGame = require("./llk_engine.js").LlkGame;
  sandbox.reshuffle = require("./llk_engine.js").reshuffle;
  sandbox.findOnePair = require("./llk_engine.js").findOnePair;
  sandbox.COLS = 6; sandbox.ROWS = 8; sandbox.TYPES = 12; sandbox.TOTAL_TIME = 240;
  sandbox.mqtt = {
    connect() {
      return {
        on() { return this; }, subscribe() {}, publish() {}, end() {},
      };
    },
  };
  sandbox.window = sandbox;
  sandbox.requestAnimationFrame = (fn) => fn();
  sandbox.setInterval = () => 0;
  sandbox.clearInterval = () => {};
  sandbox.clearTimeout = () => {};
  sandbox.setTimeout = setTimeout;
  sandbox.TextDecoder = TextDecoder;
  const ctx = vm.createContext(sandbox);
  vm.runInContext(fs.readFileSync(path.join(__dirname, "llk.js"), "utf8"), ctx, { filename: "llk.js" });
  ok(true, "连连看启动与棋盘渲染无异常");
  // 12 张脸谱必须两两不同(玩家能一眼区分)
  const faces = vm.runInContext("Array.from({length:12},(_,i)=>faceSvg(i))", ctx);
  ok(new Set(faces).size === 12, "12 张脸谱图样全部唯一(可一眼区分)");
  const inBounds = faces.every((svg) => {
    const cleaned = svg.replace(/#[0-9a-fA-F]{3,8}/g, "");   // 剔除色号,避免十六进制被当成坐标
    const nums = (cleaned.match(/-?\d+(\.\d+)?/g) || []).map(Number);
    return nums.every((n) => n >= -2 && n <= 62);
  });
  ok(inBounds, "所有脸谱 SVG 坐标均在画布范围内(无出界元素)");
  // 点两张"不同型"的牌 → 不消除、有失败反馈、选中移到新点
  vm.runInContext(`
    var t1 = null, t2 = null;
    for (var r = 0; r < ROWS && !t1; r++) for (var c = 0; c < COLS && !t1; c++) if (game.board[r][c] >= 0) t1 = { r: r, c: c };
    for (var r2 = 0; r2 < ROWS && !t2; r2++) for (var c2 = 0; c2 < COLS && !t2; c2++) if (game.board[r2][c2] >= 0 && game.board[r2][c2] !== game.board[t1.r][t1.c]) t2 = { r: r2, c: c2 };
    var pairsBefore = game.pairs;
    onCell(t1.r, t1.c);
    onCell(t2.r, t2.c);
  `, ctx);
  ok(vm.runInContext("game.pairs === pairsBefore", ctx) === true, "点两张不同型的牌不会消除");
  ok(vm.runInContext("sel && sel.r === t2.r && sel.c === t2.c", ctx) === true, "连不上时选中移到新点");
  ok(vm.runInContext("document.getElementById('toasts').children.length > 0", ctx) === true, "连不上给出提示反馈");
  // 点一对同型可连的牌 → 260ms 后消除计数 +1
  vm.runInContext(`
    sel = null;
    var pair = findOnePair(game.board);
    var before = game.pairs;
    onCell(pair[0].r, pair[0].c);
    onCell(pair[1].r, pair[1].c);
  `, ctx);
  await new Promise((r) => setTimeout(r, 400));
  ok(vm.runInContext("game.pairs === before + 1", ctx) === true, "点一对同型可连的牌成功消除(+1 对)");
  ok(vm.runInContext("game.board[pair[0].r][pair[0].c] === -1", ctx) === true, "消除后棋盘格清空");
  // 提示按钮
  vm.runInContext("doHint()", ctx);
  ok(vm.runInContext("hintCount === 1", ctx) === true, "提示可用,次数减一");
}

const finalRun = Promise.all([llkTests()]).then(() => {
  console.log(failures ? "\n✗ UI 冒烟测试失败 " + failures + " 项" : "\n✓ UI 冒烟测试全部通过(5 个游戏渲染路径无异常)");
  process.exit(failures ? 1 : 0);
});
