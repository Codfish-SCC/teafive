/* 回归测试:用真正的浏览器版 MQTT 客户端(mqtt_browser.js,浏览器里实际跑的那个)
 * 在 Node 中(打 window 桩)完整走一遍"开房→入席→出题→抢答"。
 * 用于防止浏览器环境特有问题回归(如未定义全局变量导致的异常)。
 * 运行:node test_browser_client.js(需联网) */
"use strict";
global.window = {};
const vm = require("vm");
const fs = require("fs");
vm.runInThisContext(fs.readFileSync("mqtt_browser.js", "utf8"), { filename: "mqtt_browser.js" });
const browserMqtt = global.window.mqtt;

const ChalouNet = require("./net.js");
const { FeilingEngine } = require("./feiling_engine.js");

function makeNet(name) {
  const queue = [], waiters = [];
  const net = new ChalouNet({
    mqtt: browserMqtt,
    engines: { feiling: FeilingEngine },
    onMessage(msg) {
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

async function main() {
  const host = makeNet("H");
  const c1 = makeNet("C1");
  await new Promise((r) => setTimeout(r, 3000));
  console.log("host connected:", host.connected, "| c1 connected:", c1.connected);

  host.create("出题人", "feiling");
  await host.nextOfType("welcome", 30000);
  const code = (await host.nextOfType("room", 30000)).room.code;
  console.log("房号:", code);

  c1.join(code, "茶客甲", false);
  await c1.nextOfType("welcome", 30000);
  console.log("茶客甲入席 OK");

  await new Promise((r) => setTimeout(r, 600));
  host.act({ a: "start" });
  await host.nextOfType("state", 15000);
  host.act({ a: "ask" });
  let qState = null;
  const qDeadline = Date.now() + 20000;
  while (Date.now() < qDeadline && !qState) {
    const m = await host.next(20000);
    if (m.t === "state" && m.state.phase === "question") qState = m.state;
  }
  if (!qState) throw new Error("没等到题目");
  console.log("题目广播 OK:", qState.question.q);

  let gotQ = false;
  const cDeadline = Date.now() + 15000;
  while (Date.now() < cDeadline && !gotQ) {
    const m = await c1.next(15000);
    if (m.t === "state" && m.state.phase === "question") gotQ = true;
  }
  console.log("茶客收到题目:", gotQ ? "OK" : "FAIL");
  if (!gotQ) throw new Error("茶客没收到题目");

  const { QUESTION_BANK } = require("./feiling_engine.js");
  const item = QUESTION_BANK.find((q) => q.q === qState.question.q);
  c1.act({ a: "answer", text: item.a[0] });
  let reveal = null;
  const rDeadline = Date.now() + 15000;
  while (Date.now() < rDeadline && !reveal) {
    const m = await host.next(15000);
    if (m.t === "state" && m.state.phase === "reveal") reveal = m.state;
  }
  console.log("抢答判定:", reveal ? "OK winner=" + reveal.question.winner : "FAIL");
  if (!reveal) throw new Error("抢答判定失败");

  host.leave(); c1.leave();
  console.log("浏览器版客户端联机流程完成");
  process.exit(0);
}
setTimeout(() => { console.error("看门狗"); process.exit(2); }, 120000);
main().catch((e) => { console.error("ERR:", e.message); process.exit(1); });
