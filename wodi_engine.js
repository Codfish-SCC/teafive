/* 梨园"谁是卧底" — 文字社交推理引擎。纯逻辑,Node 可测试。
 * 4-6 人房间。系统给多数人发"平民词",给 1 个卧底发相近的"卧底词"。
 * 描述阶段:按座位轮流用一句话描述自己拿到的词(不能出现题目词语)。
 * 投票阶段:所有人投票谁是卧底。卧底被抓 → 平民加分;抓错 → 卧底继续潜伏,
 * 直到场上只剩 2 人仍抓不到 → 卧底胜。
 */
"use strict";

const WORD_PAIRS = [
  { civilian: "盖碗茶", spy: "紫砂壶" },
  { civilian: "京剧", spy: "粤剧" },
  { civilian: "花旦", spy: "青衣" },
  { civilian: "茶馆", spy: "茶楼" },
  { civilian: "折子戏", spy: "整本戏" },
  { civilian: "点茶", spy: "泡茶" },
  { civilian: "评弹", spy: "相声" },
  { civilian: "脸谱", spy: "面具" },
  { civilian: "堂会", spy: "包场" },
  { civilian: "梨园", spy: "戏班" },
];

const SECONDS = { word: 15, describe: 90, vote: 60, reveal: 6 };

function pick(arr) { return arr[Math.floor(Math.random() * arr.length)]; }

function WodiEngine(opts) {
  this.net = opts.net;
  this.hostName = opts.host;
  this.players = opts.players.map((p) => ({ name: p.name, color: p.color, seat: p.seat, alive: true, score: 0, described: false, voted: false }));
  this.pair = pick(WORD_PAIRS);
  this.spyName = pick(this.players).name;
  this.phase = "word";       // word | describe | vote | reveal | over
  this.round = 1;
  this.descIdx = 0;          // 当前描述者(在存活玩家中的序号)
  this.descriptions = [];    // [{name, text}]
  this.votes = {};           // name -> target
  this.eliminated = [];      // [{name, role}]
  this.winner = null;        // "civilian" | "spy"
  this.logLines = [];
  this._timer = null;
  this.log("谁是卧底开场 · " + this.players.length + " 人同席,词语已发放");
  // 发词(私人消息):经典规则里卧底不知道自己身份,所有人只看到自己的词
  for (const p of this.players) {
    const isSpy = p.name === this.spyName;
    this.net.priv(p.name, {
      kind: "word",
      word: isSpy ? this.pair.spy : this.pair.civilian,
    });
  }
  const self = this;
  this._timer = this.net.timer(function () { self._toDescribe(); }, SECONDS.word * 1000);
}
WodiEngine.MIN_PLAYERS = 4;

WodiEngine.prototype.log = function (msg) {
  this.logLines.push(msg);
  if (this.logLines.length > 80) this.logLines.splice(0, this.logLines.length - 80);
};
WodiEngine.prototype._setTimer = function (fn, ms) {
  if (this._timer) clearTimeout(this._timer);
  this._timer = this.net.timer(fn, ms);
};
WodiEngine.prototype.destroy = function () { if (this._timer) clearTimeout(this._timer); };

WodiEngine.prototype.alive = function () { return this.players.filter((p) => p.alive); };
WodiEngine.prototype.curDescriber = function () {
  const a = this.alive();
  return a.length ? a[this.descIdx % a.length] : null;
};

WodiEngine.prototype.join = function (name, seat, color) {
  if (this.players.some((p) => p.name === name)) return;
  this.players.push({ name, color, seat, alive: false, score: 0, described: false, voted: false, late: true });
  this.net.priv(name, { kind: "word", word: "场外观察" });
};
WodiEngine.prototype.leave = function (name) {
  this.players = this.players.filter((p) => p.name !== name);
  if (this.phase !== "over" && this.alive().length < 3) {
    this.phase = "over";
    this.winner = null;
    this.log("人数不足,本局作废");
    return;
  }
  // 离场可能打断当前描述/投票流程,重新武装定时器,避免卡死
  if (this.phase === "describe") {
    const cur = this.curDescriber();
    const self = this;
    if (cur) this._setTimer(function () { self._skipDescriber(cur.name); }, SECONDS.describe * 1000);
    this.net.sync();
  } else if (this.phase === "vote") {
    if (this.alive().every((p) => p.voted)) this._tally(false);
  }
};

WodiEngine.prototype._toDescribe = function () {
  if (this.phase === "over") return;
  this.phase = "describe";
  this.descIdx = 0;
  this.descriptions = [];
  for (const p of this.alive()) { p.described = false; p.voted = false; }
  this.votes = {};
  this.log("第 " + this.round + " 轮 · 请按座位依次描述");
  const self = this;
  const cur = this.curDescriber();
  if (cur) this._timer = this.net.timer(function () { self._skipDescriber(cur.name); }, SECONDS.describe * 1000);
  this.net.sync();
};

WodiEngine.prototype._skipDescriber = function (name) {
  if (this.phase !== "describe") return;
  const cur = this.curDescriber();
  if (!cur || cur.name !== name) return;
  cur.described = true;
  this.descriptions.push({ name, text: "" });
  this.log("【" + name + "】沉默不语");
  this._advanceDescribe();
};

WodiEngine.prototype._advanceDescribe = function () {
  const a = this.alive();
  this.descIdx++;
  if (this.descriptions.length >= a.length) {
    this._toVote();
    return;
  }
  const cur = this.curDescriber();
  const self = this;
  this._timer = this.net.timer(function () { self._skipDescriber(cur.name); }, SECONDS.describe * 1000);
  this.net.sync();
};

WodiEngine.prototype.describe = function (name, text) {
  if (this.phase !== "describe") return false;
  const cur = this.curDescriber();
  if (!cur || cur.name !== name) return false;
  text = String(text || "").trim().slice(0, 40);
  if (!text) return false;
  // 描述中不能出现题目里的两个词
  if (text.indexOf(this.pair.civilian) >= 0 || text.indexOf(this.pair.spy) >= 0) {
    this.net.priv(name, { kind: "reject", msg: "描述中不能出现题目词语" });
    return false;
  }
  cur.described = true;
  this.descriptions.push({ name, text });
  this.log("【" + name + "】:" + text);
  this._advanceDescribe();
  return true;
};

WodiEngine.prototype._toVote = function () {
  if (this.phase === "over") return;
  this.phase = "vote";
  for (const p of this.alive()) p.voted = false;
  this.votes = {};
  this.log("描述完毕,请投票谁是卧底");
  const self = this;
  this._timer = this.net.timer(function () { self._tally(true); }, SECONDS.vote * 1000);
  this.net.sync();
};

WodiEngine.prototype.vote = function (name, target) {
  if (this.phase !== "vote") return false;
  const voter = this.players.find((p) => p.name === name);
  if (!voter || !voter.alive || voter.voted) return false;
  const t = this.players.find((p) => p.name === target);
  if (!t || !t.alive || t.name === name) return false;
  voter.voted = true;
  this.votes[name] = target;
  if (this.alive().every((p) => p.voted)) { this._tally(false); return true; }
  this.net.sync();
  return true;
};

WodiEngine.prototype._tally = function (byTimeout) {
  if (this.phase !== "vote") return;
  if (byTimeout) this.log("投票时间到");
  const counts = {};
  for (const target of Object.values(this.votes)) counts[target] = (counts[target] || 0) + 1;
  let top = null, max = 0, tie = false;
  for (const t in counts) {
    if (counts[t] > max) { max = counts[t]; top = t; tie = false; }
    else if (counts[t] === max) tie = true;
  }
  this.phase = "reveal";
  const self = this;
  if (!top || tie) {
    this.log("平票,无人出局");
    this._timer = this.net.timer(function () { self._nextRound(); }, SECONDS.reveal * 1000);
    this.net.sync();
    return;
  }
  const eliminated = this.players.find((p) => p.name === top);
  eliminated.alive = false;
  const wasSpy = eliminated.name === this.spyName;
  this.eliminated.push({ name: eliminated.name, role: wasSpy ? "卧底" : "平民" });
  this.log("【" + eliminated.name + "】被投出局 — " + (wasSpy ? "正是卧底!" : "是平民,抓错了"));
  if (wasSpy) {
    this.phase = "over";
    this.winner = "civilian";
    for (const p of this.players) if (p.name !== this.spyName && !p.late) p.score += 2;
    this.log("平民获胜!每人 +2 分");
    this.net.sync();
    return;
  }
  if (this.alive().length <= 2) {
    this.phase = "over";
    this.winner = "spy";
    const spy = this.players.find((p) => p.name === this.spyName);
    if (spy) spy.score += 3;
    this.log("卧底潜伏成功!卧底 +3 分");
    this.net.sync();
    return;
  }
  this._timer = this.net.timer(function () { self._nextRound(); }, SECONDS.reveal * 1000);
  this.net.sync();
};

WodiEngine.prototype._nextRound = function () {
  if (this.phase === "over") return;
  this.round++;
  this._toDescribe();
};

WodiEngine.prototype.standings = function () {
  return [...this.players].sort((a, b) => b.score - a.score || a.name.localeCompare(b.name, "zh"));
};

WodiEngine.prototype.action = function (member, msg) {
  const isHost = member.name === this.hostName;
  switch (msg && msg.a) {
    case "skip":
      if (!isHost) return false;
      if (this.phase === "word") { this._toDescribe(); return true; }
      if (this.phase === "describe") { const cur = this.curDescriber(); if (cur) { this._skipDescriber(cur.name); return true; } return false; }
      if (this.phase === "vote") { this._tally(true); return true; }
      if (this.phase === "reveal") { this._nextRound(); return true; }
      return false;
    case "describe":
      return this.describe(member.name, msg.text);
    case "vote":
      return this.vote(member.name, msg.target);
    case "end":
      if (!isHost) return false;
      this.phase = "over";
      this.winner = this.winner || null;
      this.log("房主提前散场");
      return true;
    case "again": {
      if (!isHost || this.phase !== "over") return false;
      const participants = this.players.filter((p) => !p.late);
      if (participants.length < 4) {
        if (this.net.err) this.net.err("至少需要 4 名玩家才能再来一局");
        return false;
      }
      this.pair = pick(WORD_PAIRS);
      this.spyName = pick(participants).name;
      this.round = 1;
      this.descIdx = 0;
      this.descriptions = [];
      this.votes = {};
      this.eliminated = [];
      this.winner = null;
      for (const p of this.players) {
        p.alive = !p.late;
        p.score = 0;
        p.described = false;
        p.voted = false;
      }
      for (const p of participants) {
        const isSpy = p.name === this.spyName;
        this.net.priv(p.name, {
          kind: "word",
          word: isSpy ? this.pair.spy : this.pair.civilian,
        });
      }
      this.phase = "word";
      this.log("再来一局 · 重新发词,积分清零");
      const self = this;
      this._setTimer(function () { self._toDescribe(); }, SECONDS.word * 1000);
      return true;
    }
    default:
      return false;
  }
};

WodiEngine.prototype.stateView = function () {
  const cur = this.curDescriber();
  return {
    phase: this.phase,
    host: this.hostName,
    round: this.round,
    turn: cur ? cur.name : null,
    players: this.players.map((p) => ({
      name: p.name, color: p.color, alive: p.alive, score: p.score,
      described: p.described, voted: p.voted, late: !!p.late,
    })),
    descriptions: this.phase === "vote" || this.phase === "reveal" ? this.descriptions
      : this.descriptions.filter((d) => d.text),   // 描述阶段只显示已提交的
    votedCount: Object.keys(this.votes).length,
    aliveCount: this.alive().length,
    eliminated: this.eliminated,
    winner: this.winner,
    spyName: this.phase === "over" ? this.spyName : null,
    log: this.logLines.slice(-40),
    standings: this.phase === "over" ? this.standings().map((p) => ({ name: p.name, score: p.score, alive: p.alive })) : null,
  };
};

if (typeof module === "object" && module.exports) {
  module.exports = { WodiEngine, WORD_PAIRS, SECONDS };
}
