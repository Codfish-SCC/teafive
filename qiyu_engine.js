/* 茶楼奇遇记 — 策略跑图(飞行棋换皮)引擎。纯逻辑,Node 可测试。
 * 掷骰子沿茶楼地图移动;格子事件:
 *   戏台格:戏曲知识选择题,答对 +10 曲豆
 *   后厨格:特调茶饮抽卡,+5 曲豆
 *   掌柜格:交租 −5 曲豆
 *   茶点格:+3 曲豆 · 空格:无事
 * 胜利:最先到达 VIP 包厢(终点),或最先攒够 100 曲豆。
 */
"use strict";

/* ---------- 棋盘:36 格,6×6 蛇形 ---------- */
const BOARD_SIZE = 36;
const END_TILE = BOARD_SIZE - 1;
const WIN_SCORE = 100;
const TILE = { start: "start", end: "end", quiz: "quiz", card: "card", rent: "rent", tea: "tea", blank: "blank" };
const TILE_TYPES = (function () {
  const t = new Array(BOARD_SIZE).fill(TILE.blank);
  t[0] = TILE.start;
  t[END_TILE] = TILE.end;
  const pool = [];
  for (let i = 0; i < 8; i++) pool.push(TILE.quiz);
  for (let i = 0; i < 8; i++) pool.push(TILE.card);
  for (let i = 0; i < 6; i++) pool.push(TILE.rent);
  for (let i = 0; i < 6; i++) pool.push(TILE.tea);
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  let pi = 0;
  for (let k = 1; k < BOARD_SIZE - 1; k++) {
    if (pi < pool.length) t[k] = pool[pi++];
  }
  return t;
})();
/* 蛇形坐标:格子序号 → {r, c}(用于渲染) */
function tileRC(idx) {
  const r = Math.floor(idx / 6);
  const c = idx % 6;
  return { r, c: r % 2 === 1 ? 5 - c : c };
}

/* ---------- 戏台格题库(戏曲知识选择题) ---------- */
const QUIZ_BANK = [
  { q: "《牡丹亭》的作者是?", options: ["关汉卿", "汤显祖", "孔尚任", "洪昇"], ans: 1 },
  { q: "京剧行当「生旦净末丑」中,「旦」指?", options: ["男性角色", "女性角色", "丑角", "老年角色"], ans: 1 },
  { q: "京剧「四大名旦」不包括哪位?", options: ["梅兰芳", "尚小云", "程砚秋", "谭鑫培"], ans: 3 },
  { q: "粤剧《帝女花·香夭》唱的是谁的故事?", options: ["长平公主", "王昭君", "杨贵妃", "西施"], ans: 0 },
  { q: "川剧最著名的绝活是?", options: ["变脸", "水袖", "翎子功", "跷功"], ans: 0 },
  { q: "昆曲入选联合国人类口头和非物质遗产代表作是哪一年?", options: ["1998", "2001", "2005", "2010"], ans: 1 },
  { q: "「元曲四大家」不包括哪位?", options: ["关汉卿", "马致远", "白朴", "汤显祖"], ans: 3 },
  { q: "京剧脸谱中,红色通常代表?", options: ["忠勇", "奸诈", "莽撞", "阴险"], ans: 0 },
  { q: "《西厢记》的作者是?", options: ["王实甫", "关汉卿", "马致远", "白朴"], ans: 0 },
  { q: "越剧《梁祝》「十八相送」发生在?", options: ["书院求学时", "送别路上", "楼台会上", "化蝶时"], ans: 1 },
  { q: "下列剧种中,发源于安徽的是?", options: ["评剧", "黄梅戏", "豫剧", "越剧"], ans: 1 },
  { q: "「梨园」一词的由来与哪位皇帝有关?", options: ["唐玄宗", "汉武帝", "乾隆", "宋徽宗"], ans: 0 },
];

/* ---------- 后厨特调(抽卡,+5 曲豆) ---------- */
const TEA_CARDS = [
  "桂花乌龙冷萃", "茉莉雪梨茶", "陈皮普洱", "玫瑰洛神饮", "龙井奶盖", "菊花枸杞茶",
];

function rollDie() { return 1 + Math.floor(Math.random() * 6); }

/* ---------- 引擎 ---------- */
function QiyuEngine(opts) {
  this.net = opts.net;
  this.hostName = opts.host;
  this.players = opts.players.map((p) => ({ name: p.name, color: p.color, seat: p.seat, pos: 0, score: 0 }));
  this.turnIdx = 0;
  this.phase = "roll";      // roll | move | quiz | card | event | over
  this.dice = null;         // [d1] 或总和展示用
  this.question = null;     // 戏台答题
  this.card = null;         // 后厨抽卡
  this.winner = null;
  this.logLines = [];
  this._timer = null;
  this._rollTimer = null;
  this.log("茶楼奇遇记开场 · 先到 VIP 包厢或先攒满 " + WIN_SCORE + " 曲豆者胜");
  this._armRollTimer();
}
QiyuEngine.MIN_PLAYERS = 2;

QiyuEngine.prototype.log = function (msg) {
  this.logLines.push(msg);
  if (this.logLines.length > 80) this.logLines.splice(0, this.logLines.length - 80);
};
QiyuEngine.prototype._setTimer = function (fn, ms) {
  if (this._timer) clearTimeout(this._timer);
  this._timer = this.net.timer(fn, ms);
};
/* 防挂机:60 秒不掷骰,自动替当前玩家掷 */
QiyuEngine.prototype._armRollTimer = function () {
  const self = this;
  if (this._rollTimer) clearTimeout(this._rollTimer);
  this._rollTimer = this.net.timer(function () {
    if (self.phase !== "roll") return;
    const cur = self.cur();
    self.log("【" + cur.name + "】迟迟不掷,由掌柜代掷");
    self.roll(cur.name);
    self.net.sync();
  }, 60000);
};
QiyuEngine.prototype.destroy = function () {
  if (this._timer) clearTimeout(this._timer);
  if (this._rollTimer) clearTimeout(this._rollTimer);
};

QiyuEngine.prototype.cur = function () { return this.players[this.turnIdx % this.players.length]; };

QiyuEngine.prototype._checkWin = function (p, byScore) {
  if (this.phase === "over") return;
  if (p.pos >= END_TILE || p.score >= WIN_SCORE) {
    this.phase = "over";
    this.winner = p.name;
    this.log("【" + p.name + "】" + (byScore ? "攒满 " + WIN_SCORE + " 曲豆" : "抵达 VIP 包厢") + ",拔得头筹!");
  }
};

QiyuEngine.prototype._nextTurn = function (delay) {
  const self = this;
  if (this.phase === "over") return;
  this._setTimer(function () {
    if (self.phase === "over") return;
    self.turnIdx = (self.turnIdx + 1) % self.players.length;
    self.phase = "roll";
    self.dice = null;
    self.question = null;
    self.card = null;
    self._armRollTimer();
    self.net.sync();
  }, delay);
};

QiyuEngine.prototype.roll = function (name) {
  if (this.phase !== "roll" || this.cur().name !== name) return false;
  const d = rollDie();
  this.dice = d;
  this.phase = "move";
  this.log("【" + name + "】掷出 " + d + " 点");
  const self = this;
  this._setTimer(function () { self._move(name); }, 1400);
  return true;
};

QiyuEngine.prototype._move = function (name) {
  const p = this.cur();
  if (this.phase !== "move" || p.name !== name) return;
  p.pos = Math.min(END_TILE, p.pos + this.dice);
  this.log("【" + name + "】来到第 " + (p.pos + 1) + " 格");
  const type = TILE_TYPES[p.pos];
  if (type === TILE.end || p.pos >= END_TILE) {
    this._checkWin(p, false);
    if (this.phase === "over") { this.net.sync(); return; }
  }
  if (type === TILE.quiz) {
    const q = QUIZ_BANK[Math.floor(Math.random() * QUIZ_BANK.length)];
    this.question = q;
    this.phase = "quiz";
    this.log("【" + name + "】登台答题:戏台格");
    this.net.sync();
    return;
  }
  if (type === TILE.card) {
    const card = TEA_CARDS[Math.floor(Math.random() * TEA_CARDS.length)];
    p.score += 5;
    this.card = { name: card, gain: 5 };
    this.phase = "card";
    this.log("【" + name + "】后厨抽中「" + card + "」 +5 曲豆");
    this._checkWin(p, true);
    if (this.phase !== "over") this._nextTurn(2200);
    this.net.sync();
    return;
  }
  if (type === TILE.rent) {
    p.score = Math.max(0, p.score - 5);
    this.phase = "event";
    this.log("【" + name + "】撞见掌柜,交租 −5 曲豆");
    this._nextTurn(1600);
    this.net.sync();
    return;
  }
  if (type === TILE.tea) {
    p.score += 3;
    this.phase = "event";
    this.log("【" + name + "】品到茶点 +3 曲豆");
    this._checkWin(p, true);
    if (this.phase !== "over") this._nextTurn(1300);
    this.net.sync();
    return;
  }
  // blank
  this.phase = "event";
  this._nextTurn(1000);
  this.net.sync();
};

QiyuEngine.prototype.pick = function (name, idx) {
  if (this.phase !== "quiz" || !this.question) return false;
  if (this.cur().name !== name) return false;
  const q = this.question;
  const p = this.cur();
  const correct = +idx === q.ans;
  if (correct) {
    p.score += 10;
    this.log("【" + name + "】答对!「" + q.options[q.ans] + "」 +10 曲豆");
  } else {
    this.log("【" + name + "】答错,正确答案是「" + q.options[q.ans] + "」");
  }
  this.question = null;
  this.phase = "event";
  this._checkWin(p, true);
  if (this.phase !== "over") this._nextTurn(1800);
  this.net.sync();
  return true;
};

QiyuEngine.prototype.standings = function () {
  return [...this.players].sort((a, b) => b.score - a.score || b.pos - a.pos);
};

QiyuEngine.prototype.join = function (name, seat, color) {
  if (this.players.some((p) => p.name === name)) return;
  this.players.push({ name, color, seat, pos: 0, score: 0 });
  this.log("【" + name + "】中途入局,从大厅出发");
};
QiyuEngine.prototype.leave = function (name) {
  this.players = this.players.filter((p) => p.name !== name);
  if (this.players.length > 0) this.turnIdx = this.turnIdx % this.players.length;
  if (this.phase !== "over" && this.players.length < 2) {
    this.phase = "over";
    this.winner = null;
    this.log("人数不足,本局作废");
  }
};

QiyuEngine.prototype.action = function (member, msg) {
  switch (msg && msg.a) {
    case "roll": return this.roll(member.name);
    case "pick": return this.pick(member.name, msg.idx);
    case "again":
      if (member.name !== this.hostName || this.phase !== "over") return false;
      this.phase = "roll";
      this.turnIdx = 0;
      this.dice = null;
      this.question = null;
      this.card = null;
      this.winner = null;
      for (const p of this.players) { p.pos = 0; p.score = 0; }
      this.log("再来一局 · 众人重回大厅");
      this._armRollTimer();
      return true;
    case "end":
      if (member.name !== this.hostName) return false;
      this.phase = "over";
      this.winner = this.winner || null;
      this.log("房主提前散场");
      return true;
    default: return false;
  }
};

QiyuEngine.prototype.stateView = function () {
  const cur = this.cur();
  return {
    phase: this.phase,
    turn: cur ? cur.name : null,
    host: this.hostName,
    boardSize: BOARD_SIZE,
    endTile: END_TILE,
    winScore: WIN_SCORE,
    dice: this.dice,
    // 作答阶段不广播答案,防止客户端抓包作弊
    question: this.question && this.phase === "quiz"
      ? { q: this.question.q, options: this.question.options }
      : null,
    card: this.card,
    winner: this.winner,
    players: this.players.map((p) => ({ name: p.name, color: p.color, pos: p.pos, score: p.score })),
    log: this.logLines.slice(-40),
    standings: this.phase === "over" ? this.standings().map((p) => ({ name: p.name, pos: p.pos, score: p.score })) : null,
  };
};

if (typeof module === "object" && module.exports) {
  module.exports = { QiyuEngine, BOARD_SIZE, END_TILE, WIN_SCORE, TILE, TILE_TYPES, tileRC, QUIZ_BANK, TEA_CARDS, rollDie };
}
