/* 茶楼飞花令 — 规则引擎(纯逻辑,Node 可测试)。
 * 玩法:出题人广播"上句",茶客文字抢答"下句";完全匹配者 +1 分,
 * 答错只给私人提示、不扣分。积分对应头衔:书童/票友/名票。
 * 题库 50 道,每轮(含"再来一轮")随机洗牌,出题顺序不固定。
 */
"use strict";

/* ---------- 题库:50 道戏曲诗词接龙题 ---------- */
const QUESTION_BANK = [
  { id: 1, q: "良辰美景奈何天", a: ["赏心乐事谁家院"], source: "《牡丹亭·惊梦》", hint: "出自昆曲《牡丹亭》,杜丽娘游园后所唱的【皂罗袍】" },
  { id: 2, q: "原来姹紫嫣红开遍", a: ["似这般都付与断井颓垣"], source: "《牡丹亭·惊梦》", hint: "出自昆曲《牡丹亭》,汤显祖写尽春色无人赏" },
  { id: 3, q: "则为你如花美眷", a: ["似水流年"], source: "《牡丹亭·惊梦》", hint: "出自昆曲《牡丹亭》,柳梦梅对杜丽娘所唱【山桃红】" },
  { id: 4, q: "不到园林", a: ["怎知春色如许"], source: "《牡丹亭·游园》", hint: "出自昆曲《牡丹亭》,一句感叹,五字作答" },
  { id: 5, q: "落花满天蔽月光", a: ["借一杯附荐凤台上"], source: "《帝女花·香夭》", hint: "出自粤剧《帝女花》名段,公主与驸马对饮的绝唱" },
  { id: 6, q: "寸心盼望能同合葬", a: ["鸳鸯侣相偎傍"], source: "《帝女花·香夭》", hint: "出自粤剧《帝女花》,下一句有「鸳鸯」二字" },
  { id: 7, q: "碧云天,黄花地", a: ["西风紧,北雁南飞"], source: "《西厢记·长亭送别》", hint: "出自王实甫《西厢记》,崔莺莺长亭送别张生" },
  { id: 8, q: "在天愿作比翼鸟", a: ["在地愿为连理枝"], source: "《长恨歌》(《长生殿》题材)", hint: "白居易《长恨歌》名句,洪昇《长生殿》的题材来源" },
  { id: 9, q: "人生若只如初见", a: ["何事秋风悲画扇"], source: "《木兰花·拟古决绝词》", hint: "清代词人纳兰性德名句,以「画扇」起兴" },
  { id: 10, q: "青溪尽是辛夷树", a: ["不及东风桃李花"], source: "《桃花扇·余韵》", hint: "出自孔尚任《桃花扇》,借花抒情、七字作答" },
  { id: 11, q: "春眠不觉晓", a: ["处处闻啼鸟"], source: "孟浩然《春晓》", hint: "春日好眠,醒来先听见什么?" },
  { id: 12, q: "床前明月光", a: ["疑是地上霜"], source: "李白《静夜思》", hint: "李白的月光,第二句就起了疑心" },
  { id: 13, q: "两个黄鹂鸣翠柳", a: ["一行白鹭上青天"], source: "杜甫《绝句》", hint: "黄鹂之后,轮到白鹭登场" },
  { id: 14, q: "会当凌绝顶", a: ["一览众山小"], source: "杜甫《望岳》", hint: "登上泰山之巅的豪情,五字作答" },
  { id: 15, q: "举头望明月", a: ["低头思故乡"], source: "李白《静夜思》", hint: "抬头看月,低头想家" },
  { id: 16, q: "海内存知己", a: ["天涯若比邻"], source: "王勃《送杜少府之任蜀州》", hint: "真正的知己,天涯也像邻居" },
  { id: 17, q: "劝君更尽一杯酒", a: ["西出阳关无故人"], source: "王维《送元二使安西》", hint: "再喝一杯,出了阳关就没有老朋友了" },
  { id: 18, q: "独在异乡为异客", a: ["每逢佳节倍思亲"], source: "王维《九月九日忆山东兄弟》", hint: "异乡人最怕的是什么日子?" },
  { id: 19, q: "野火烧不尽", a: ["春风吹又生"], source: "白居易《赋得古原草送别》", hint: "野草的生命力,全在春风" },
  { id: 20, q: "无边落木萧萧下", a: ["不尽长江滚滚来"], source: "杜甫《登高》", hint: "落木之后,长江滚滚" },
  { id: 21, q: "大漠孤烟直", a: ["长河落日圆"], source: "王维《使至塞上》", hint: "塞外风光:孤烟与落日" },
  { id: 22, q: "沉舟侧畔千帆过", a: ["病树前头万木春"], source: "刘禹锡《酬乐天扬州初逢席上见赠》", hint: "沉舟病树,挡不住千帆万木" },
  { id: 23, q: "旧时王谢堂前燕", a: ["飞入寻常百姓家"], source: "刘禹锡《乌衣巷》", hint: "燕子飞进谁家去了?" },
  { id: 24, q: "停车坐爱枫林晚", a: ["霜叶红于二月花"], source: "杜牧《山行》", hint: "枫叶红得胜过春花" },
  { id: 25, q: "借问酒家何处有", a: ["牧童遥指杏花村"], source: "杜牧《清明》", hint: "谁遥指杏花村?" },
  { id: 26, q: "春蚕到死丝方尽", a: ["蜡炬成灰泪始干"], source: "李商隐《无题》", hint: "蚕丝之后是蜡炬" },
  { id: 27, q: "身无彩凤双飞翼", a: ["心有灵犀一点通"], source: "李商隐《无题》", hint: "没有翅膀,却有灵犀" },
  { id: 28, q: "春江潮水连海平", a: ["海上明月共潮生"], source: "张若虚《春江花月夜》", hint: "江潮连海,明月随潮而生" },
  { id: 29, q: "问君能有几多愁", a: ["恰似一江春水向东流"], source: "李煜《虞美人》", hint: "愁如春水,一路向东" },
  { id: 30, q: "剪不断,理还乱,是离愁", a: ["别是一般滋味在心头"], source: "李煜《相见欢》", hint: "离愁说不清,只道别样滋味" },
  { id: 31, q: "明月几时有", a: ["把酒问青天"], source: "苏轼《水调歌头》", hint: "举杯问天的名句" },
  { id: 32, q: "人有悲欢离合", a: ["月有阴晴圆缺"], source: "苏轼《水调歌头》", hint: "人间的聚散,对应月亮的什么?" },
  { id: 33, q: "大江东去,浪淘尽", a: ["千古风流人物"], source: "苏轼《念奴娇·赤壁怀古》", hint: "大浪淘尽的正是那些人" },
  { id: 34, q: "不识庐山真面目", a: ["只缘身在此山中"], source: "苏轼《题西林壁》", hint: "为什么看不清?因为你在山里" },
  { id: 35, q: "山重水复疑无路", a: ["柳暗花明又一村"], source: "陆游《游山西村》", hint: "绝处逢生的名句" },
  { id: 36, q: "纸上得来终觉浅", a: ["绝知此事要躬行"], source: "陆游《冬夜读书示子聿》", hint: "要真正明白,还得亲手去做" },
  { id: 37, q: "小荷才露尖尖角", a: ["早有蜻蜓立上头"], source: "杨万里《小池》", hint: "谁早早在荷尖上等着?" },
  { id: 38, q: "接天莲叶无穷碧", a: ["映日荷花别样红"], source: "杨万里《晓出净慈寺送林子方》", hint: "荷叶接天,荷花映日" },
  { id: 39, q: "欲穷千里目", a: ["更上一层楼"], source: "王之涣《登鹳雀楼》", hint: "想看得远,就再上一层" },
  { id: 40, q: "春风又绿江南岸", a: ["明月何时照我还"], source: "王安石《泊船瓜洲》", hint: "春绿江南,明月照还" },
  { id: 41, q: "生当作人杰", a: ["死亦为鬼雄"], source: "李清照《夏日绝句》", hint: "生为人杰,死亦不输" },
  { id: 42, q: "莫愁前路无知己", a: ["天下谁人不识君"], source: "高适《别董大》", hint: "天下人都认识你,别愁" },
  { id: 43, q: "千山鸟飞绝", a: ["万径人踪灭"], source: "柳宗元《江雪》", hint: "鸟绝之后,人踪也灭" },
  { id: 44, q: "海上生明月", a: ["天涯共此时"], source: "张九龄《望月怀远》", hint: "海上升明月,天涯的人同赏" },
  { id: 45, q: "夕阳无限好", a: ["只是近黄昏"], source: "李商隐《登乐游原》", hint: "好景不长,因为天快黑了" },
  { id: 46, q: "山外青山楼外楼", a: ["西湖歌舞几时休"], source: "林升《题临安邸》", hint: "山外有山楼外有楼,西湖歌舞何时停?" },
  { id: 47, q: "问渠那得清如许", a: ["为有源头活水来"], source: "朱熹《观书有感》", hint: "水清的秘密在源头" },
  { id: 48, q: "等闲识得东风面", a: ["万紫千红总是春"], source: "朱熹《春日》", hint: "东风的面目,是万紫千红" },
  { id: 49, q: "千磨万击还坚劲", a: ["任尔东西南北风"], source: "郑燮《竹石》", hint: "竹子的坚韧,不怕风" },
  { id: 50, q: "粉骨碎身浑不怕", a: ["要留清白在人间"], source: "于谦《石灰吟》", hint: "粉身碎骨,只为清白" },
];

/* 每题抢答时限(秒) */
const QUESTION_SECONDS = 30;

/* 文化头衔:0–50 书童 · 51–100 票友 · 100 以上 名票 */
const TITLES = [
  { min: 101, name: "名票", grade: 3 },
  { min: 51, name: "票友", grade: 2 },
  { min: 0, name: "书童", grade: 1 },
];
function titleFor(score) {
  for (const t of TITLES) if (score >= t.min) return t.name;
  return "书童";
}

/* 答案归一化:去空白、去标点、转小写,再完全匹配 */
function normalize(s) {
  return String(s || "")
    .toLowerCase()
    .replace(/[\s\u3000]+/g, "")
    .replace(/[，。、！？：；""''《》〈〉（）()【】\[\]…—·,\.!\?:;"'~`·]/g, "");
}

function shuffle(arr) {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

/* ---------- 引擎(新接口:构造传 {players, host, net}) ---------- */
function FeilingEngine(opts) {
  this.net = opts.net;
  this.hostName = opts.host;
  this.seconds = opts.seconds || QUESTION_SECONDS;
  this.bank = shuffle((opts.bank || QUESTION_BANK).slice());
  this.phase = "idle";       // idle(候题) | question(作答中) | reveal(已揭晓) | over(本局结束)
  this.round = 0;
  this.idx = 0;
  this.current = null;       // { id, q, a, source, hint, deadline, winner, attempts:{} }
  this.players = opts.players
    .filter((p) => p.name !== this.hostName)
    .map((p) => ({ name: p.name, color: p.color, score: 0 }));
  this.logLines = [];
  this.autoAsk = false;
  this._qTimer = null;
  this._autoTimer = null;
  this.log("茶楼飞花令开锣 · 共 " + this.bank.length + " 题(顺序随机)");
}
FeilingEngine.MIN_PLAYERS = 2;   // 出题人 + 至少 1 名茶客

FeilingEngine.prototype.log = function (msg) {
  this.logLines.push(msg);
  if (this.logLines.length > 80) this.logLines.splice(0, this.logLines.length - 80);
};
FeilingEngine.prototype._clearTimers = function () {
  if (this._qTimer) { clearTimeout(this._qTimer); this._qTimer = null; }
  if (this._autoTimer) { clearTimeout(this._autoTimer); this._autoTimer = null; }
};
FeilingEngine.prototype.destroy = function () { this._clearTimers(); };

FeilingEngine.prototype.join = function (name, seat, color) {
  if (this.players.some((p) => p.name === name)) return;
  this.players.push({ name, color, score: 0 });
  this.log("【" + name + "】入席品茗");
};
FeilingEngine.prototype.leave = function (name) {
  this.players = this.players.filter((p) => p.name !== name);
};

FeilingEngine.prototype._armTimeout = function () {
  const self = this;
  this._clearTimers();
  if (!this.current) return;
  this._qTimer = this.net.timer(function () {
    if (self.phase === "question") { self.reveal(); self._maybeAutoNext(); }
  }, this.seconds * 1000);
};
FeilingEngine.prototype._maybeAutoNext = function () {
  const self = this;
  if (this._autoTimer) { clearTimeout(this._autoTimer); this._autoTimer = null; }
  if (!this.autoAsk || this.phase !== "reveal") return;
  this._autoTimer = this.net.timer(function () {
    if (self.phase !== "reveal") return;
    self.next();
    if (self.phase === "idle") { self.ask(); self._armTimeout(); }
  }, 6000);
};

FeilingEngine.prototype.ask = function () {
  if (this.phase === "question" || this.phase === "reveal") return false;
  if (this.idx >= this.bank.length) return false;
  const item = this.bank[this.idx];
  this.current = {
    id: item.id, q: item.q, a: item.a, source: item.source, hint: item.hint,
    deadline: Date.now() + this.seconds * 1000,
    winner: null, attempts: {},
  };
  this.idx += 1;
  this.round += 1;
  this.phase = "question";
  this.log("第" + this.round + "题 · 上句:「" + item.q + "」");
  this._armTimeout();
  return true;
};

FeilingEngine.prototype.submit = function (name, text) {
  if (this.phase !== "question" || !this.current) return { ok: false, kind: "closed" };
  if (this.current.winner) return { ok: false, kind: "closed" };
  if (name === this.hostName) return { ok: false, kind: "host" };
  if (Date.now() > this.current.deadline) return { ok: false, kind: "closed" };
  const attempts = this.current.attempts[name] = (this.current.attempts[name] || 0) + 1;
  const ans = normalize(text);
  const hit = this.current.a.some((a) => normalize(a) === ans);
  if (!hit) return { ok: false, kind: "wrong", attempts };
  this.current.winner = name;
  const p = this.players.find((x) => x.name === name);
  if (p) p.score += 1;
  this._clearTimers();
  this.phase = "reveal";
  this.log("【" + name + "】抢答成功!下句「" + this.current.a[0] + "」 +1 分");
  return { ok: true, kind: "correct" };
};

FeilingEngine.prototype.reveal = function () {
  if (!this.current) return false;
  if (this.phase === "reveal") return false;
  this._clearTimers();
  this.phase = "reveal";
  if (this.current.winner) return true;
  this.log("无人答对 · 答案:「" + this.current.a[0] + "」");
  return true;
};

FeilingEngine.prototype.next = function () {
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

FeilingEngine.prototype.end = function () {
  this._clearTimers();
  this.phase = "over";
  this.log("本局结束");
};

FeilingEngine.prototype.again = function () {
  if (this.phase !== "over") return false;
  shuffle(this.bank);
  this.idx = 0;
  this.round = 0;
  this.current = null;
  this.phase = "idle";
  this.log("再来一轮 · 题库已重新洗牌,积分保留");
  return true;
};

FeilingEngine.prototype.standings = function () {
  return [...this.players].sort((a, b) => b.score - a.score || a.name.localeCompare(b.name, "zh"));
};

FeilingEngine.prototype.action = function (member, msg) {
  const isHost = member.name === this.hostName;
  switch (msg && msg.a) {
    case "ask":
      if (!isHost) return false;
      if (this.phase === "over") return false;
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
          self._armTimeout();
        }, 3000);
      }
      return r;
    }
    case "end":
      if (!isHost) return false;
      this.end();
      return true;
    case "again":
      if (!isHost) return false;
      return this.again();
    case "auto":
      if (!isHost) return false;
      this.autoAsk = !!msg.on;
      this._maybeAutoNext();
      return true;
    case "answer": {
      if (this.phase === "over") return false;
      const text = String(msg.text || "").trim().slice(0, 40);
      if (!text) return false;
      const r = this.submit(member.name, text);
      if (r.kind === "wrong") {
        const cur = this.current;
        this.net.priv(member.name, {
          kind: "wrong",
          attempts: r.attempts,
          hint: cur ? cur.hint : "",
          firstChar: r.attempts >= 2 && cur ? cur.a[0][0] : null,
          len: cur ? cur.a[0].length : 0,
        });
        return false;
      }
      if (r.kind === "correct") {
        this._maybeAutoNext();
        return true;
      }
      return false;
    }
    default:
      return false;
  }
};

FeilingEngine.prototype.stateView = function () {
  const st = {
    phase: this.phase,
    host: this.hostName,
    round: this.round,
    total: this.bank.length,
    autoAsk: this.autoAsk,
    deadline: this.phase === "question" && this.current ? this.current.deadline : null,
    question: null,
    players: this.standings().map((p) => ({ name: p.name, color: p.color, score: p.score, title: titleFor(p.score) })),
    log: this.logLines.slice(-40),
    standings: this.phase === "over" ? this.standings().map((p) => ({ name: p.name, score: p.score, title: titleFor(p.score) })) : null,
  };
  if (this.current && (this.phase === "question" || this.phase === "reveal")) {
    st.question = {
      q: this.current.q,
      source: this.current.source,
      a: this.phase === "reveal" ? this.current.a[0] : null,
      winner: this.current.winner || null,
    };
  }
  return st;
};

if (typeof module === "object" && module.exports) {
  module.exports = { FeilingEngine, QUESTION_BANK, QUESTION_SECONDS, TITLES, titleFor, normalize };
}
