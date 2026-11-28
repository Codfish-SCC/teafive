/* 端到端测试:飞花令完整联机流程(真实公共 MQTT 中转,房主浏览器即裁判)。
 * 验证新通用传输层 ChalouNet + 可插拔引擎。运行:node test_e2e_feiling.js */
"use strict";

const { FeilingEngine, QUESTION_BANK } = require("./feiling_engine.js");
const ChalouNet = require("./net.js");
const miniMqtt = require("./mqtt_mini.js");

let failures = 0;
function ok(cond, label) {
  if (cond) console.log("  ✓", label);
  else { failures++; console.error("  ✗ FAIL:", label); }
}

function makeNet(name) {
  const queue = [], waiters = [];
  const net = new ChalouNet({
    mqtt: miniMqtt,
    engines: { feiling: FeilingEngine },
    onMessage(msg) {
      if (msg.t === "state") net.lastState = msg.state;
      if (waiters.length) { const w = waiters.shift(); clearTimeout(w.timer); w.resolve(msg); }
      else queue.push(msg);
    },
  });
  net.next = function (timeoutMs = 20000) {
    if (queue.length) return Promise.resolve(queue.shift());
    return new Promise((resolve, reject) => {
      const waiter = { resolve, reject, timer: null };
      waiter.timer = setTimeout(() => reject(new Error(name + " 等待消息超时")), timeoutMs);
      waiters.push(waiter);
    });
  };
  net.nextOfType = async function (type, timeoutMs = 20000) {
    const deadline = Date.now() + timeoutMs;
    while (Date.now() < deadline) {
      const m = await net.next(timeoutMs);
      if (m.t === type) return m;
    }
    throw new Error(name + " 期望收到 " + type);
  };
  return net;
}
async function untilState(net, pred, timeoutMs = 20000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const m = await net.next(timeoutMs);
    if (m.t === "state" && pred(m.state)) return m.state;
  }
  throw new Error("等待特定状态超时");
}

async function main() {
  const host = makeNet("出题人");
  const c1 = makeNet("茶客甲");
  const c2 = makeNet("茶客乙");
  await new Promise((r) => setTimeout(r, 2500));

  host.create("出题人", "feiling");
  await host.nextOfType("welcome", 30000);
  const roomMsg = await host.nextOfType("room", 30000);
  const code = roomMsg.room.code;
  ok(roomMsg.room.game === "feiling", "房 meta 携带游戏类型 feiling");
  console.log("  房号:", code);

  for (const [net, nm] of [[c1, "茶客甲"], [c2, "茶客乙"]]) {
    net.join(code, nm, false);
    await net.nextOfType("welcome", 30000);
    console.log("  " + nm + " 入席");
  }
  await new Promise((r) => setTimeout(r, 600));

  host.act({ a: "start" });
  let st = (await host.nextOfType("state", 15000)).state;
  ok(st.phase === "idle" && st.players.length === 2 && st.host === "出题人" && st.total === 50, "开局:2 位茶客,题库 50 题");

  /* 第 1 题 */
  host.act({ a: "ask" });
  st = await untilState(host, (s) => s.phase === "question");
  ok(st.question && st.deadline > Date.now(), "出题广播:上句与倒计时就位");
  await untilState(c1, (s) => s.phase === "question");
  await untilState(c2, (s) => s.phase === "question");

  c2.act({ a: "answer", text: "风马牛不相及" });
  const priv = await c2.nextOfType("private", 15000);
  ok(priv.pending.kind === "wrong" && !!priv.pending.hint, "答错:仅本人收到私人提示");
  await new Promise((r) => setTimeout(r, 500));
  st = host.lastState;
  ok(st.phase === "question" && st.players.every((p) => p.score === 0), "答错不扣分,题目继续");

  const item = QUESTION_BANK.find((q) => q.q === st.question.q);
  c1.act({ a: "answer", text: item.a[0] });
  st = await untilState(host, (s) => s.phase === "reveal");
  ok(st.question.winner === "茶客甲" && st.players.find((p) => p.name === "茶客甲").score === 1, "首个完全匹配者 +1 分");
  ok(st.log.some((l) => l.indexOf("【茶客甲】抢答成功") >= 0), "公屏广播抢答成功");
  const c2st = await untilState(c2, (s) => s.phase === "reveal");
  ok(c2st.question.a === item.a[0], "所有端同步看到揭晓答案");

  /* 再快速打 3 题,验证计分与随机 */
  let aScore = 1, bScore = 0;
  const qSet = new Set([st.question.q]);   // 加上第 1 题
  for (let i = 1; i <= 3; i++) {
    host.act({ a: "next" });
    await untilState(host, (s) => s.phase === "idle");
    host.act({ a: "ask" });
    st = await untilState(host, (s) => s.phase === "question");
    qSet.add(st.question.q);
    const qq = QUESTION_BANK.find((q) => q.q === st.question.q);
    const who = i % 2 === 1 ? c1 : c2;
    who.act({ a: "answer", text: qq.a[0] });
    st = await untilState(host, (s) => s.phase === "reveal");
    if (i % 2 === 1) aScore++; else bScore++;
    const ap = st.players.find((p) => p.name === "茶客甲");
    const bp = st.players.find((p) => p.name === "茶客乙");
    ok(ap.score === aScore && bp.score === bScore, "第 " + (i + 1) + " 题计分正确(甲 " + aScore + " / 乙 " + bScore + ")");
  }
  ok(qSet.size === 4, "4 道题各不相同(题库为 50 题随机序列的前段)");

  /* 自动出题开关 */
  host.act({ a: "auto", on: true });
  st = await untilState(host, (s) => s.autoAsk === true);
  ok(st.autoAsk === true, "自动出题开关生效");
  host.act({ a: "auto", on: false });

  /* 结束本局 */
  host.act({ a: "end" });
  st = await untilState(host, (s) => s.phase === "over");
  ok(st.standings && st.standings[0].name === "茶客甲", "结算:甲居首");

  /* 修复验证:房主离场 → 茶客收到 hostgone 提示 */
  host.leave();
  const gone = await c1.nextOfType("hostgone", 20000);
  ok(!!gone, "房主离场后茶客收到「房主已离场」提示");
  c1.leave(); c2.leave();
  console.log("  联机流程完成");
}

setTimeout(() => { console.error("看门狗:卡死"); process.exit(2); }, 300000);
main().then(() => {
  console.log(failures ? "\n✗ 端到端失败 " + failures + " 项" : "\n✓ 飞花令端到端测试全部通过");
  process.exit(failures ? 1 : 0);
}).catch((e) => {
  console.error("\n✗ 端到端出错:", e && e.message ? e.message : e);
  if (e && e.stack) console.error(e.stack);
  process.exit(1);
});
