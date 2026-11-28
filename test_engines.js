/* 引擎单元测试(无网络):飞花令/茶楼奇遇记/看图猜戏/谁是卧底/脸谱连连看 */
"use strict";

let failures = 0;
function ok(cond, label) {
  if (cond) console.log("  ✓", label);
  else { failures++; console.error("  ✗ FAIL:", label); }
}

/* 假网络层:记录定时器,手动触发 */
function fakeNet() {
  const net = {
    syncCount: 0, privs: [], timers: [],
    sync() { net.syncCount++; },
    priv(name, obj) { net.privs.push({ name, obj }); },
    timer(fn, ms) { const t = { fn, ms, fired: false }; net.timers.push(t); return t; },
    clearTimers() { net.timers = []; },
    fireLast() { const t = net.timers.pop(); if (t) { t.fired = true; t.fn(); } },
    fireAll() { for (const t of net.timers.splice(0)) { t.fired = true; t.fn(); } },
  };
  return net;
}
function players(n) {
  return Array.from({ length: n }, (_, i) => ({ name: "P" + (i + 1), seat: i, color: "#ccc" }));
}

/* ================= 飞花令 ================= */
console.log("[1] 飞花令");
{
  const { FeilingEngine, QUESTION_BANK, titleFor, normalize } = require("./feiling_engine.js");
  ok(QUESTION_BANK.length === 50, "题库共 50 题");
  ok(new Set(QUESTION_BANK.map((q) => q.id)).size === 50, "题目 id 唯一");
  ok(QUESTION_BANK.every((q) => q.q && q.a && q.a.length && q.source && q.hint), "每题字段完整");
  ok(titleFor(0) === "书童" && titleFor(51) === "票友" && titleFor(101) === "名票", "头衔分段正确");
  ok(normalize(" 赏心乐事谁家院! ") === "赏心乐事谁家院" && normalize("ABC") === "abc", "归一化正确");

  const net = fakeNet();
  const eng = new FeilingEngine({ players: players(3), host: "P1", net });
  ok(eng.players.length === 2, "出题人不在答题榜内");
  const firstQ = eng.bank[0].q;
  ok(eng.action({ name: "P1" }, { a: "ask" }) === true && eng.phase === "question", "出题成功");
  // 答错 → 私人提示
  ok(eng.action({ name: "P2" }, { a: "answer", text: "错的答案" }) === false, "答错不广播");
  ok(net.privs.length === 1 && net.privs[0].obj.kind === "wrong" && !!net.privs[0].obj.hint, "答错收到私人提示");
  ok(eng.players.find((p) => p.name === "P2").score === 0, "答错不扣分");
  // 答对
  const ans = QUESTION_BANK.find((q) => q.q === firstQ).a[0];
  ok(eng.action({ name: "P3" }, { a: "answer", text: ans + "!" }) === true && eng.phase === "reveal", "带标点也判对并揭晓");
  ok(eng.players.find((p) => p.name === "P3").score === 1, "答对 +1");
  ok(eng.stateView().question.winner === "P3", "状态含 winner");
  // 下一题 + 超时
  ok(eng.action({ name: "P1" }, { a: "next" }) === true && eng.phase === "idle", "下一题回到候题");
  ok(eng.action({ name: "P1" }, { a: "ask" }) === true, "再出题");
  net.fireAll();   // 触发倒计时超时
  ok(eng.phase === "reveal" && eng.stateView().question.winner === null, "超时自动揭晓无人答对");
  // 自动出题
  eng.action({ name: "P1" }, { a: "auto", on: true });
  net.fireAll();
  ok(eng.phase === "idle" || eng.phase === "question", "自动出题推进");
  // 打完 50 题 → over
  eng.action({ name: "P1" }, { a: "auto", on: false });
  net.timers = [];
  for (let i = 0; i < 100; i++) {
    if (eng.phase === "idle") eng.action({ name: "P1" }, { a: "ask" });
    if (eng.phase === "question") eng.action({ name: "P2" }, { a: "answer", text: eng.current.a[0] });
    if (eng.phase === "reveal") eng.action({ name: "P1" }, { a: "next" });
    if (eng.phase === "over") break;
  }
  ok(eng.phase === "over" && eng.standings()[0].name === "P2" && eng.standings()[0].score === 48 && eng.standings()[1].score === 1,
    "50 题打完自动结算(P2 答 48 题 + 此前 P3 的 1 分)");
  // 随机顺序:两局首题不同的概率极高
  const eng2 = new FeilingEngine({ players: players(3), host: "P1", net: fakeNet() });
  const eng3 = new FeilingEngine({ players: players(3), host: "P1", net: fakeNet() });
  ok(eng2.bank.map((q) => q.id).sort((a, b) => a - b).join(",") === QUESTION_BANK.map((q) => q.id).sort((a, b) => a - b).join(","), "洗牌不丢题");
  console.log("  首题对比:", eng2.bank[0].q.slice(0, 8), "vs", eng3.bank[0].q.slice(0, 8), "(随机)");
  ok(!(eng2.bank.map((q) => q.id).join(",") === eng3.bank.map((q) => q.id).join(",")), "两局出题顺序不同");
}

/* ================= 茶楼奇遇记 ================= */
console.log("[2] 茶楼奇遇记");
{
  const { QiyuEngine, TILE_TYPES, END_TILE, WIN_SCORE, QUIZ_BANK } = require("./qiyu_engine.js");
  ok(TILE_TYPES.length === 36 && TILE_TYPES[0] === "start" && TILE_TYPES[35] === "end", "棋盘 36 格,首尾正确");
  ok(TILE_TYPES.filter((t) => t === "quiz").length === 8 && TILE_TYPES.filter((t) => t === "card").length === 8, "戏台/后厨各 8 格");

  // 用固定骰子:每次 6 点
  const realRandom = Math.random;
  Math.random = () => 0.999;
  const net = fakeNet();
  const eng = new QiyuEngine({ players: players(3), host: "P1", net });
  const P1 = eng.players[0];
  ok(eng.phase === "roll" && eng.cur().name === "P1", "开局 P1 先掷");
  ok(eng.action({ name: "P2" }, { a: "roll" }) === false, "未轮到的玩家不能掷");
  ok(eng.action({ name: "P1" }, { a: "roll" }) === true && eng.dice === 6, "掷出 6 点(伪随机)");
  net.fireAll();   // 触发移动
  ok(P1.pos === 6, "移动到第 7 格");
  const landed = TILE_TYPES[P1.pos];
  console.log("  落点:", landed);
  if (landed === "quiz") {
    ok(eng.phase === "quiz" && eng.question && eng.question.options.length === 4, "戏台格触发选择题");
    const q = eng.question;
    eng.action({ name: "P2" }, { a: "pick", idx: q.ans });
    ok(eng.phase === "quiz" || eng.phase === "event", "别人不能替答");
    eng.action({ name: "P1" }, { a: "pick", idx: q.ans });
    ok(P1.score === 10, "答对 +10 曲豆");
  }
  // 事件结算推进(若有)
  net.fireAll();
  ok(eng.phase === "roll" && eng.cur().name === "P2", "回合轮转到 P2");
  // 胜利条件一:抵达终点(落点确定)
  P1.pos = 34;
  eng.turnIdx = 0; eng.phase = "roll"; eng.dice = null;
  eng.action({ name: "P1" }, { a: "roll" });   // 6 点 → 35 终点
  net.fireAll();
  ok(eng.phase === "over" && eng.winner === "P1", "抵达 VIP 包厢获胜");
  // 胜利条件二:攒满 100 曲豆(规则直测)
  const engW = new QiyuEngine({ players: players(3), host: "P1", net: fakeNet() });
  const pw = engW.players[0];
  pw.score = 100; pw.pos = 10;
  engW._checkWin(pw, true);
  ok(engW.phase === "over" && engW.winner === pw.name, "攒满 100 曲豆获胜");
  // 修复验证:再来一局 / 中途加入 / 答案不外泄
  ok(engW.action({ name: "P2" }, { a: "again" }) === false, "非房主不能重开");
  ok(engW.action({ name: "P1" }, { a: "again" }) === true && engW.phase === "roll" && engW.winner === null && engW.players.every((p) => p.score === 0 && p.pos === 0), "再来一局:重置棋盘与积分");
  engW.join("P4", 3, "#ccc");
  ok(engW.players.length === 4 && engW.players[3].name === "P4", "中途入局加入引擎");
  engW.leave("P4");
  engW.leave("P3");
  ok(engW.players.length === 2, "离场后引擎同步移除");
  engW.leave("P2");
  ok(engW.phase === "over" && engW.winner === null, "人数不足自动作废");
  // 戏台答题阶段状态不含答案
  const engQ = new QiyuEngine({ players: players(2), host: "P1", net: fakeNet() });
  engQ.question = { q: "测试", options: ["A", "B", "C", "D"], ans: 1 };
  engQ.phase = "quiz";
  ok(engQ.stateView().question && engQ.stateView().question.ans === undefined, "作答阶段不广播答案(防作弊)");
  // 修复验证:挂机 60 秒自动代掷
  const netR = fakeNet();
  const engR = new QiyuEngine({ players: players(2), host: "P1", net: netR });
  ok(engR.phase === "roll" && engR.dice === null, "开局待掷");
  netR.fireAll();   // 触发代掷
  ok(engR.phase === "move" && engR.dice !== null, "60 秒不掷由掌柜代掷");
  Math.random = realRandom;
}

/* ================= 看图猜戏 ================= */
console.log("[3] 看图猜戏");
{
  const { EmojiEngine, EMOJI_BANK } = require("./emoji_engine.js");
  ok(EMOJI_BANK.length === 20, "Emoji 题库 20 题");
  ok(EMOJI_BANK.every((q) => q.options.length === 4 && q.ans >= 0 && q.ans < 4 && q.emoji), "每题 4 选项结构完整");
  const net = fakeNet();
  const eng = new EmojiEngine({ players: players(3), host: "P1", net });
  eng.action({ name: "P1" }, { a: "ask" });
  ok(eng.phase === "question" && eng.stateView().question.emoji, "出题广播 Emoji");
  const cur = eng.current;
  // P2 答错 → 锁定
  eng.action({ name: "P2" }, { a: "pick", idx: (cur.ans + 1) % 4 });
  ok(net.privs.length === 1 && net.privs[0].obj.kind === "wrong", "答错收到私人提示");
  ok(eng.players.find((p) => p.name === "P2").score === 0, "答错不扣分");
  ok(eng.action({ name: "P2" }, { a: "pick", idx: cur.ans }) === false, "答错者本题锁定");
  // P3 答对
  ok(eng.action({ name: "P3" }, { a: "pick", idx: cur.ans }) === true && eng.phase === "reveal", "P3 抢答成功");
  ok(eng.players.find((p) => p.name === "P3").score === 10, "+10 分");
  ok(eng.stateView().question.winner === "P3", "状态含 winner");
  eng.action({ name: "P1" }, { a: "next" });
  ok(eng.phase === "idle", "下一题");
  net.fireAll();
  // 超时揭晓
  eng.action({ name: "P1" }, { a: "ask" });
  net.fireAll();
  ok(eng.phase === "reveal" && eng.stateView().question.winner === null, "超时无人答对");
  // 修复验证:再来一局
  eng.action({ name: "P1" }, { a: "end" });
  ok(eng.action({ name: "P2" }, { a: "again" }) === false, "非出题人不能重开");
  ok(eng.action({ name: "P1" }, { a: "again" }) === true && eng.phase === "idle" && eng.round === 0 &&
     eng.players.every((p) => p.score === 0), "再来一局:题库洗牌、积分清零");
  // 修复验证:自动出题模式下,手动"下一题"不断自动链
  const netE = fakeNet();
  const engE = new EmojiEngine({ players: players(3), host: "P1", net: netE });
  engE.autoAsk = true;
  engE.action({ name: "P1" }, { a: "ask" });
  engE.action({ name: "P1" }, { a: "reveal" });
  netE.timers = [];   // 丢弃自动链定时器,模拟用户手动接管
  ok(engE.action({ name: "P1" }, { a: "next" }) === true && engE.phase === "idle", "手动下一题");
  ok(netE.timers.length > 0, "手动下一题后自动链已重新安排");
  netE.fireAll();
  ok(engE.phase === "question", "自动出题恢复");
}

/* ================= 谁是卧底 ================= */
console.log("[4] 谁是卧底");
{
  const { WodiEngine, WORD_PAIRS } = require("./wodi_engine.js");
  ok(WORD_PAIRS.length >= 10, "词对至少 10 组");
  const net = fakeNet();
  const eng = new WodiEngine({ players: players(4), host: "P1", net });
  ok(net.privs.length === 4, "4 人各收到词语");
  ok(net.privs.every((p) => p.obj.kind === "word" && p.obj.word && p.obj.role === undefined),
    "发词不泄露身份(卧底不知道自己是谁)");
  const spyWord = net.privs.find((p) => p.obj.word === eng.pair.spy);
  ok(!!spyWord, "卧底收到的是卧底词");
  ok(net.privs.filter((p) => p.obj.word === eng.pair.civilian).length === 3, "3 名平民收到平民词");

  net.fireAll();   // word → describe
  ok(eng.phase === "describe" && eng.curDescriber().name === "P1", "进入描述,P1 先描述");
  ok(eng.action({ name: "P2" }, { a: "describe", text: "抢先描述" }) === false, "未轮到的不能描述");
  ok(eng.action({ name: "P1" }, { a: "describe", text: "它是一个词" }) === true, "P1 描述成功");
  ok(eng.action({ name: "P2" }, { a: "describe", text: "我用" + eng.pair.civilian + "喝茶" }) === false, "描述含题词被拒");
  ok(net.privs.some((p) => p.obj.kind === "reject"), "收到拒收提示");
  // 中性描述,避免随机词对恰好命中
  eng.action({ name: "P2" }, { a: "describe", text: "是一个词" });
  eng.action({ name: "P3" }, { a: "describe", text: "都知道的" });
  eng.action({ name: "P4" }, { a: "describe", text: "不多说" });
  ok(eng.phase === "vote", "全部描述完进入投票");
  // 全员投给卧底(被投者不能投自己,投别人)
  function voteAllOut(e, target) {
    for (const p of e.players) {
      if (!p.alive) continue;
      if (p.name === target) {
        const other = e.players.find((x) => x.alive && x.name !== target);
        e.action({ name: p.name }, { a: "vote", target: other.name });
      } else {
        e.action({ name: p.name }, { a: "vote", target });
      }
    }
  }
  const spy = eng.spyName;
  voteAllOut(eng, spy);
  ok(eng.phase === "over" && eng.winner === "civilian", "卧底被抓,平民获胜");
  ok(eng.players.filter((p) => p.name !== spy).every((p) => p.score === 2), "平民每人 +2");
  ok(eng.stateView().spyName === spy, "结算揭示卧底身份");

  // 抓错 → 卧底潜伏到 2 人 → 卧底胜
  const net2 = fakeNet();
  const eng2 = new WodiEngine({ players: players(4), host: "P1", net: net2 });
  const spy2 = eng2.spyName;
  net2.fireAll();   // → describe
  // 快速完成 4 人描述
  for (let i = 0; i < 4; i++) {
    const cur = eng2.curDescriber();
    eng2.action({ name: cur.name }, { a: "describe", text: "描述" + i });
  }
  ok(eng2.phase === "vote", "第二轮局进入投票");
  // 先投错一个平民
  const civilian = eng2.players.find((p) => p.alive && p.name !== spy2);
  voteAllOut(eng2, civilian.name);
  net2.fireAll();
  ok(eng2.phase === "describe" && eng2.alive().length === 3, "抓错平民,继续下一轮描述");
  // 再抓错一个平民 → 剩 2 人 → 卧底胜
  for (let i = 0; i < 3; i++) {
    const cur = eng2.curDescriber();
    eng2.action({ name: cur.name }, { a: "describe", text: "再描述" + i });
  }
  const c2 = eng2.players.find((p) => p.alive && p.name !== spy2);
  voteAllOut(eng2, c2.name);
  ok(eng2.phase === "over" && eng2.winner === "spy", "卧底潜伏到最后获胜");
  ok(eng2.players.find((p) => p.name === spy2).score === 3, "卧底 +3");
  // 修复验证:再来一局(重新发词、积分清零)
  const privsBefore = net2.privs.length;
  ok(eng2.action({ name: "P2" }, { a: "again" }) === false, "非房主不能重开");
  ok(eng2.action({ name: "P1" }, { a: "again" }) === true && eng2.phase === "word" && eng2.round === 1 &&
     eng2.players.every((p) => p.score === 0) && eng2.alive().length === 4, "再来一局:重新发词、积分清零");
  ok(net2.privs.length - privsBefore === 4, "新一局重新给 4 人发词");
  ok(net2.privs.slice(privsBefore).every((p) => p.obj.role === undefined), "重开后的发词同样不泄露身份");

  // 修复验证:当前描述者中途离场不卡死
  const net3 = fakeNet();
  const eng3 = new WodiEngine({ players: players(4), host: "P1", net: net3 });
  net3.fireAll();   // → describe,P1 先描述
  eng3.action({ name: "P1" }, { a: "describe", text: "先说" });
  ok(eng3.curDescriber().name === "P2", "轮到 P2 描述");
  eng3.leave("P2");
  ok(eng3.phase === "describe" && eng3.alive().length === 3, "描述者离场后流程继续");
  net3.fireAll();
  ok(eng3.phase !== "describe" || eng3.curDescriber(), "离场后定时器重新武装,不卡死");
}

/* ================= 脸谱连连看 ================= */
console.log("[5] 脸谱连连看");
{
  const { LlkGame, canConnect, newBoard, findOnePair, COLS, ROWS } = require("./llk_engine.js");
  const g = new LlkGame();
  ok(g.board.length === ROWS && g.board[0].length === COLS, "棋盘 8×6");
  const types = {};
  for (const row of g.board) for (const t of row) types[t] = (types[t] || 0) + 1;
  ok(Object.values(types).every((n) => n === 4) && Object.keys(types).length === 12, "12 种脸谱各 4 张");
  ok(g.leftCount() === 48, "初始 48 张");
  // 人工构造已知盘面验证连通算法
  const b = Array.from({ length: 8 }, () => new Array(6).fill(-1));
  b[0][0] = 1; b[0][5] = 1;
  ok(canConnect(b, { r: 0, c: 0 }, { r: 0, c: 5 }), "直线连通");
  b[1][5] = 2; b[5][5] = 2;
  ok(canConnect(b, { r: 1, c: 5 }, { r: 5, c: 5 }), "竖线连通");
  // 空旷盘面上,外圈是"高速公路",两点可经 ≤2 弯连通
  b[2][2] = 3; b[4][4] = 3;
  ok(canConnect(b, { r: 2, c: 2 }, { r: 4, c: 4 }), "空旷盘面经 2 弯连通");
  // 负例:四面被围的牌无法与任何牌连通
  const b3 = Array.from({ length: 8 }, () => new Array(6).fill(-1));
  b3[2][2] = 3; b3[1][2] = 8; b3[3][2] = 8; b3[2][1] = 8; b3[2][3] = 8; b3[5][5] = 3;
  ok(!canConnect(b3, { r: 2, c: 2 }, { r: 5, c: 5 }), "四面被围的牌不可连");
  // L 形与外圈
  const b2 = Array.from({ length: 8 }, () => new Array(6).fill(-1));
  b2[3][0] = 7; b2[3][5] = 7;   // 可绕外圈
  ok(canConnect(b2, { r: 3, c: 0 }, { r: 3, c: 5 }), "绕外圈连通(拐 2 弯)");
  // 专项:只能"绕棋盘下沿"的通路(用户反馈下沿连不上的回归用例)
  const bB = Array.from({ length: 8 }, () => new Array(6).fill(-1));
  bB[7][0] = 1; bB[7][5] = 1;
  for (let c = 0; c < 6; c++) bB[6][c] = 9;
  for (let c = 1; c <= 4; c++) bB[7][c] = 9;
  ok(canConnect(bB, { r: 7, c: 0 }, { r: 7, c: 5 }), "只能绕下沿的一对可连通");
  const bT = Array.from({ length: 8 }, () => new Array(6).fill(-1));
  bT[0][0] = 1; bT[0][5] = 1;
  for (let c = 0; c < 6; c++) bT[1][c] = 9;
  for (let c = 1; c <= 4; c++) bT[0][c] = 9;
  ok(canConnect(bT, { r: 0, c: 0 }, { r: 0, c: 5 }), "只能绕上沿的一对可连通");
  // 消除一对
  const before = g.score;
  const pair = findOnePair(g.board);
  ok(pair && g.remove(pair[0], pair[1]) && g.score === before + 10, "找到并消除一对 +10");
  // 洗牌重排不丢牌
  const g2 = new LlkGame();
  const left = g2.leftCount();
  require("./llk_engine.js").reshuffle(g2.board);
  ok(g2.leftCount() === left, "洗牌不丢牌");
  // 结算
  g2.over = true; g2.finished = true; g2.timeLeft = 100; g2.pairs = 24; g2.score = 240;
  ok(g2.finalScore() === 240 + 200, "时间奖励 = 剩余秒 ×2");
}

console.log(failures ? "\n✗ 引擎测试失败 " + failures + " 项" : "\n✓ 引擎单元测试全部通过");
process.exit(failures ? 1 : 0);
