/* 看图猜戏 — Emoji 表情包抢答引擎。纯逻辑,Node 可测试。
 * 出题人广播一组 Emoji,四选一;玩家点击选项抢答,
 * 每题每人只有一次机会,第一个点对者 +10 分。
 */
"use strict";

const EMOJI_BANK = [
  { id: 1, emoji: "🦋👫🎻", options: ["红楼梦", "梁祝", "白蛇传", "牡丹亭"], ans: 1, hint: "化蝶 + 小提琴协奏曲" },
  { id: 2, emoji: "🐍⛰️🌧️☂️", options: ["白蛇传", "牛郎织女", "天仙配", "孟姜女"], ans: 0, hint: "断桥借伞" },
  { id: 3, emoji: "🌸😴🏮", options: ["西厢记", "桃花扇", "牡丹亭", "长生殿"], ans: 2, hint: "游园惊梦" },
  { id: 4, emoji: "📖👧💌🌙", options: ["西厢记", "窦娥冤", "汉宫秋", "梧桐雨"], ans: 0, hint: "红娘传书,待月西厢" },
  { id: 5, emoji: "👑👸🕯️🏔️", options: ["长生殿", "霸王别姬", "贵妃醉酒", "昭君出塞"], ans: 0, hint: "唐明皇与杨贵妃,七夕盟誓" },
  { id: 6, emoji: "🌺🪭💔📜", options: ["桃花扇", "碧玉簪", "玉簪记", "紫钗记"], ans: 0, hint: "定情之物是一把扇子" },
  { id: 7, emoji: "🐒👑🌩️🏔️", options: ["大闹天宫", "三打白骨精", "真假美猴王", "火焰山"], ans: 0, hint: "齐天大圣大闹……" },
  { id: 8, emoji: "👩‍🎤👘🪞🎵", options: ["花旦", "老生", "花脸", "丑角"], ans: 0, hint: "旦行里最俏丽的那一种" },
  { id: 9, emoji: "😡⚪😱🟢", options: ["京剧脸谱", "川剧变脸", "傩戏面具", "皮影戏"], ans: 0, hint: "红忠白奸绿莽撞" },
  { id: 10, emoji: "🔥🎭🫣", options: ["川剧变脸", "喷火", "吐牙", "藏刀"], ans: 0, hint: "川剧绝活,一扭头就换一张" },
  { id: 11, emoji: "🏮🎪🪕🎤", options: ["堂会", "庙会", "灯会", "集会"], ans: 0, hint: "旧时请戏班到家里唱" },
  { id: 12, emoji: "🍐🌳🎼👑", options: ["梨园", "杏坛", "桃林", "梅苑"], ans: 0, hint: "唐玄宗教习歌舞的地方,后指戏班" },
  { id: 13, emoji: "👫💕🚶‍♀️🚶‍♂️", options: ["十八相送", "楼台会", "草桥结拜", "化蝶"], ans: 0, hint: "梁祝路上依依不舍送了一程又一程" },
  { id: 14, emoji: "🌧️🌸🧣🍂", options: ["黛玉葬花", "昭君出塞", "贵妃醉酒", "木兰从军"], ans: 0, hint: "越剧名段,荷锄葬花" },
  { id: 15, emoji: "🍷👸🌙💃", options: ["贵妃醉酒", "昭君出塞", "嫦娥奔月", "穆桂英挂帅"], ans: 0, hint: "梅派名剧,且歌且舞" },
  { id: 16, emoji: "🏹🗡️👩‍⚔️🐎", options: ["木兰从军", "穆桂英挂帅", "梁红玉击鼓", "花田错"], ans: 0, hint: "巾帼不让须眉,替父出征" },
  { id: 17, emoji: "👼🧺🌳👨‍🌾", options: ["天仙配", "牛郎织女", "宝莲灯", "刘海砍樵"], ans: 0, hint: "七仙女下凡配董永" },
  { id: 18, emoji: "🏯🪕🧘‍♂️🚪", options: ["空城计", "借东风", "草船借箭", "失街亭"], ans: 0, hint: "城门大开,城楼抚琴" },
  { id: 19, emoji: "🎭🖌️🎨😀", options: ["画脸谱", "皮影戏", "剪纸", "刺绣"], ans: 0, hint: "一笔一笔勾出忠奸善恶" },
  { id: 20, emoji: "🥁👹🎆🧨", options: ["傩戏", "社火", "舞狮", "龙舟"], ans: 0, hint: "戴面具驱邪的古老仪式剧" },
];

const EMOJI_SECONDS = 20;

function EmojiEngine(opts) {
  this.net = opts.net;
  this.hostName = opts.host;
  this.bank = opts.bank ? opts.bank.slice() : EMOJI_BANK.slice();
  for (let i = this.bank.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [this.bank[i], this.bank[j]] = [this.bank[j], this.bank[i]];
  }
  this.players = opts.players
    .filter((p) => p.name !== this.hostName)
    .map((p) => ({ name: p.name, color: p.color, score: 0 }));
  this.phase = "idle";       // idle | question | reveal | over
  this.round = 0;
  this.idx = 0;
  this.current = null;       // { id, emoji, options, ans, hint, deadline, winner, tried:{} }
  this.logLines = [];
  this.autoAsk = false;
  this._qTimer = null;
  this._autoTimer = null;
  this.log("看图猜戏开锣 · 共 " + this.bank.length + " 组表情(顺序随机)");
}
EmojiEngine.MIN_PLAYERS = 2;

EmojiEngine.prototype.log = function (msg) {
  this.logLines.push(msg);
  if (this.logLines.length > 80) this.logLines.splice(0, this.logLines.length - 80);
};
EmojiEngine.prototype._clearTimers = function () {
  if (this._qTimer) { clearTimeout(this._qTimer); this._qTimer = null; }
  if (this._autoTimer) { clearTimeout(this._autoTimer); this._autoTimer = null; }
};
EmojiEngine.prototype.destroy = function () { this._clearTimers(); };

EmojiEngine.prototype.join = function (name, seat, color) {
  if (this.players.some((p) => p.name === name)) return;
  this.players.push({ name, color, score: 0 });
};
EmojiEngine.prototype.leave = function (name) {
  this.players = this.players.filter((p) => p.name !== name);
};

EmojiEngine.prototype._maybeAutoNext = function () {
  const self = this;
  if (this._autoTimer) { clearTimeout(this._autoTimer); this._autoTimer = null; }
  if (!this.autoAsk || this.phase !== "reveal") return;
  this._autoTimer = this.net.timer(function () {
    if (self.phase !== "reveal") return;
    self.next();
    if (self.phase === "idle") self.ask();
  }, 5000);
};

EmojiEngine.prototype.ask = function () {
  if (this.phase === "question" || this.phase === "reveal") return false;
  if (this.idx >= this.bank.length) return false;
  const item = this.bank[this.idx];
  this.current = {
    id: item.id, emoji: item.emoji, options: item.options, ans: item.ans, hint: item.hint,
    deadline: Date.now() + EMOJI_SECONDS * 1000,
    winner: null, tried: {},
  };
  this.idx += 1;
  this.round += 1;
  this.phase = "question";
  this.log("第" + this.round + "题 · " + item.emoji);
  const self = this;
  this._qTimer = this.net.timer(function () {
    if (self.phase === "question") { self.reveal(); self._maybeAutoNext(); }
  }, EMOJI_SECONDS * 1000);
  return true;
};

EmojiEngine.prototype.pick = function (name, idx) {
  if (this.phase !== "question" || !this.current) return { ok: false };
  if (this.current.winner) return { ok: false };
  if (name === this.hostName) return { ok: false };
  if (Date.now() > this.current.deadline) return { ok: false };
  if (this.current.tried[name]) return { ok: false, tried: true };
  this.current.tried[name] = true;
  if (+idx === this.current.ans) {
    this.current.winner = name;
    const p = this.players.find((x) => x.name === name);
    if (p) p.score += 10;
    this._clearTimers();
    this.phase = "reveal";
    this.log("【" + name + "】秒答!「" + this.current.options[this.current.ans] + "」 +10 分");
    return { ok: true };
  }
  return { ok: false, wrong: true };
};

EmojiEngine.prototype.reveal = function () {
  if (!this.current) return false;
  if (this.phase === "reveal") return false;
  this._clearTimers();
  this.phase = "reveal";
  if (this.current.winner) return true;
  this.log("无人答对 · 答案:「" + this.current.options[this.current.ans] + "」");
  return true;
};

EmojiEngine.prototype.next = function () {
  if (this.phase !== "reveal") return false;
  this.current = null;
  if (this.idx >= this.bank.length) {
    this.phase = "over";
    this.log("本局结束");
    return true;
  }
  this.phase = "idle";
  return true;
};

EmojiEngine.prototype.end = function () {
  this._clearTimers();
  this.phase = "over";
  this.log("本局结束");
};

EmojiEngine.prototype.standings = function () {
  return [...this.players].sort((a, b) => b.score - a.score || a.name.localeCompare(b.name, "zh"));
};

EmojiEngine.prototype.action = function (member, msg) {
  const isHost = member.name === this.hostName;
  switch (msg && msg.a) {
    case "ask":
      if (!isHost || this.phase === "over") return false;
      return this.ask();
    case "reveal":
      if (!isHost) return false;
      if (!this.reveal()) return false;
      this._maybeAutoNext();
      return true;
    case "next": {
      if (!isHost) return false;
      const r = this.next();
      // 自动出题开着时,手动"下一题"也要延续自动链
      if (r && this.phase === "idle" && this.autoAsk) {
        const self = this;
        if (this._autoTimer) { clearTimeout(this._autoTimer); this._autoTimer = null; }
        this._autoTimer = this.net.timer(function () {
          if (self.phase !== "idle") return;
          self.ask();
        }, 3000);
      }
      return r;
    }
    case "end":
      if (!isHost) return false;
      this.end();
      return true;
    case "again":
      if (!isHost || this.phase !== "over") return false;
      for (let i = this.bank.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [this.bank[i], this.bank[j]] = [this.bank[j], this.bank[i]];
      }
      this.idx = 0;
      this.round = 0;
      this.current = null;
      this._clearTimers();
      for (const p of this.players) p.score = 0;
      this.phase = "idle";
      this.log("再来一局 · 题库已洗牌,积分清零");
      return true;
    case "auto":
      if (!isHost) return false;
      this.autoAsk = !!msg.on;
      this._maybeAutoNext();
      return true;
    case "pick": {
      if (this.phase === "over") return false;
      const r = this.pick(member.name, msg.idx);
      if (r.wrong) {
        this.net.priv(member.name, { kind: "wrong", hint: this.current ? this.current.hint : "" });
        return false;
      }
      if (r.ok) {
        this._maybeAutoNext();
        return true;
      }
      return false;
    }
    default:
      return false;
  }
};

EmojiEngine.prototype.stateView = function () {
  const st = {
    phase: this.phase,
    host: this.hostName,
    round: this.round,
    total: this.bank.length,
    autoAsk: this.autoAsk,
    deadline: this.phase === "question" && this.current ? this.current.deadline : null,
    question: null,
    myTried: null,
    players: this.standings().map((p) => ({ name: p.name, color: p.color, score: p.score })),
    log: this.logLines.slice(-40),
    standings: this.phase === "over" ? this.standings().map((p) => ({ name: p.name, score: p.score })) : null,
  };
  if (this.current && (this.phase === "question" || this.phase === "reveal")) {
    st.question = {
      emoji: this.current.emoji,
      options: this.current.options,
      ans: this.phase === "reveal" ? this.current.ans : null,
      winner: this.current.winner || null,
      triedNames: Object.keys(this.current.tried),
    };
  }
  return st;
};

if (typeof module === "object" && module.exports) {
  module.exports = { EmojiEngine, EMOJI_BANK, EMOJI_SECONDS };
}
