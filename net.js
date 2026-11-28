/* 茶楼飞花令 · 通用联机层(零服务器架构,复用 OverSCCed 的成熟机制)。
 * 开房者的浏览器运行权威游戏引擎,公共 MQTT 中转(默认 wss://broker-cn.emqx.io:8084/mqtt)。
 * 浏览器(全局 ChalouNet)与 Node 测试(module.exports)通用。
 *
 * 游戏引擎接口(由各游戏的 rules_*.js 提供):
 *   new Engine({ players:[{name,seat,color}], host, net })
 *     net.sync()          要求广播状态
 *     net.priv(name, obj) 给单个玩家发私人消息
 *     net.timer(fn, ms)   注册可清理的定时器
 *     net.clearTimers()   清理全部定时器
 *   engine.action(member, msg)  处理动作;返回真值 → 自动 _sync()
 *   engine.stateView()          公共状态视图
 *   engine.join(name, seat, color) / engine.leave(name)  游戏中进/离场(可选)
 *   Engine.MIN_PLAYERS(可选)   开局最少人数,默认 2
 *
 * 话题布局(v1):
 *   chalou/v1/{code}/meta               retained 房信息 {token,host,players,started,game,ts}
 *   chalou/v1/{code}-{token}/room       大厅视图广播
 *   chalou/v1/{code}-{token}/state      公共游戏状态广播
 *   chalou/v1/{code}-{token}/join       {name, spectator}
 *   chalou/v1/{code}-{token}/act/{name} 玩家动作
 *   chalou/v1/{code}-{token}/priv/{name} 私人消息
 *   chalou/v1/{code}-{token}/welcome/{name} / err/{name} / leave/{name} / gone/{name}
 */
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.ChalouNet = factory();
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  const MAX_PLAYERS = 10, MAX_SPECTATORS = 8, RECONNECT_GRACE_MS = 90 * 1000;

  function ChalouNet(opts) {
    if (typeof bootLog === "function") bootLog("net.js loaded");
    this.opts = opts || {};
    this.onMessage = opts.onMessage || function () {};
    this.engines = opts.engines || {};
    this.brokerUrl = opts.brokerUrl || "wss://broker-cn.emqx.io:8084/mqtt";
    this.BROKERS = [
      "wss://broker-cn.emqx.io:8084/mqtt",   // EMQX 中国 (TLS)
      "wss://broker.emqx.io:8084/mqtt",     // EMQX 全球 (TLS)
      "ws://broker-cn.emqx.io:8083/mqtt",   // EMQX 中国 (无 TLS)
      "ws://broker.emqx.io:8083/mqtt",      // EMQX 全球 (无 TLS)
      "wss://test.mosquitto.org:8081/mqtt", // mosquitto (TLS)
    ];
    this.brokerIdx = 0;
    this.client = null;
    this.connected = false;
    this.me = null;          // {name, seat, spectator, host, color}
    this.room = null;        // 房主本地的房状态 {code, token, host, game, players, spectators, engine}
    this.code = null;
    this.token = null;
    this.myName = null;
    this.session = null;     // {code, token, name, spectator, host} 断线重连用
    this.seq = 0;
    this._lastStateSeq = null;
    this._timers = [];
    this._welcomed = false;
    this._joinRetry = null;
    this._heartbeat = null;
    this._hostWatch = null;
    this._lastMetaTs = 0;
    this._hostGoneEmitted = false;
    this._connect();
  }

  /* ---------- MQTT 管线(沿用 OverSCCed 的成熟实现) ---------- */
  ChalouNet.prototype._connect = function () {
    const self = this;
    let mqtt = typeof root !== "undefined" && root.mqtt ? root.mqtt
      : (typeof window !== "undefined" && window.mqtt ? window.mqtt : null);
    if (!mqtt && typeof require === "function") mqtt = this.opts.mqtt;
    if (!mqtt) throw new Error("mqtt client library not found");
    this.brokerUrl = this.BROKERS[this.brokerIdx];
    if (typeof bootLog === "function") bootLog("trying relay " + (this.brokerIdx + 1) + "/" + this.BROKERS.length + "…");
    this.client = mqtt.connect(this.brokerUrl, {
      clientId: "chalou-" + Math.random().toString(36).slice(2, 10) + "-" + Date.now().toString(36),
      clean: true,
      connectTimeout: 15000,
      reconnectPeriod: 2000,
    });
    this.client.on("connect", function () {
      if (typeof bootLog === "function") bootLog("connected ✓");
      self.connected = true;
      self.opts.onConn && self.opts.onConn();
      self._afterConnect();
    });
    this.client.on("reconnect", function () { self.opts.onConn && self.opts.onConn(); });
    this.client.on("close", function () {
      self.connected = false;
      self.opts.onDrop && self.opts.onDrop();
      self._nextBroker();
    });
    this.client.on("offline", function () { self.connected = false; self.opts.onDrop && self.opts.onDrop(); });
    this.client.on("error", function (e) {
      self.opts.onDrop && self.opts.onDrop(e);
      self._nextBroker();
    });
    this.client.on("message", function (topic, payload) {
      if (typeof process !== "undefined" && process.env.DEBUG_MQTT) console.log("[raw]", self.myName || "?", topic.slice(0, 60));
      self._onTopic(topic, payload);
    });
  };

  ChalouNet.prototype._afterConnect = function () {
    if (this.session) {
      const s = this.session;
      this.code = s.code; this.token = s.token;
      if (!this._attached) this._attached = true;
      if (s.host) {
        this._subscribeRoom();
        this._publishMeta();
      } else {
        this._subscribeRoom();
        if (!s._joinedOnce) { s._joinedOnce = true; this._publish("join", { name: s.name, spectator: !!s.spectator }); }
        this._armJoinRetry();
      }
    }
  };

  /* join 消息可能在房主重连的订阅空窗期丢失 → 未收到欢迎则定期重发(幂等) */
  ChalouNet.prototype._armJoinRetry = function () {
    const self = this;
    this._cancelJoinRetry();
    let tries = 0;
    this._joinRetry = setInterval(function () {
      if (self._welcomed || !self.session || self.session.host) { self._cancelJoinRetry(); return; }
      if (++tries >= 8) { self._cancelJoinRetry(); return; }
      self._publish("join", { name: self.session.name, spectator: !!self.session.spectator });
    }, 2000);
  };
  ChalouNet.prototype._cancelJoinRetry = function () {
    if (this._joinRetry) { clearInterval(this._joinRetry); this._joinRetry = null; }
  };

  ChalouNet.prototype._nextBroker = function () {
    const self = this;
    if (this._brokerTimer) return;
    this._brokerTimer = setTimeout(function () {
      self._brokerTimer = null;
      if (self.connected) return;
      self.brokerIdx = (self.brokerIdx + 1) % self.BROKERS.length;
      self.brokerUrl = self.BROKERS[self.brokerIdx];
      if (typeof bootLog === "function") bootLog("trying relay " + (self.brokerIdx + 1) + "/" + self.BROKERS.length + "…");
      try { self.client.end(true); } catch (e) {}
      self._connect();
    }, 1500);
  };
  ChalouNet.prototype._base = function () { return "chalou/v1/" + this.code + "-" + this.token; };
  ChalouNet.prototype._metaTopic = function (code) { return "chalou/v1/" + code + "/meta"; };
  ChalouNet.prototype._subscribeRoom = function (cb) {
    this.client.subscribe(this._base() + "/#", { qos: 0 }, cb);
  };
  ChalouNet.prototype._publish = function (sub, obj, retained) {
    this.client.publish(this._base() + "/" + sub, JSON.stringify(obj), { qos: 1, retain: !!retained });
  };
  ChalouNet.prototype._publishMeta = function () {
    this.client.publish(this._metaTopic(this.code), JSON.stringify({
      token: this.token,
      host: this.room ? this.room.host : (this.me && this.me.name),
      players: this.room ? this.room.players.length : 0,
      started: !!(this.room && this.room.engine),
      game: this.room ? this.room.game : null,
      ts: Date.now(),
    }), { qos: 1, retain: true });
  };

  /* ---------- 房主:开房 ---------- */
  ChalouNet.prototype.create = function (name, gameType) {
    const self = this;
    name = this._clean(name);
    this._createGame = gameType || "feiling";
    const tryCode = function (attempt) {
      const code = String(Math.floor(Math.random() * 9000) + 1000);
      const metaTopic = self._metaTopic(code);
      let settled = false;
      const to = setTimeout(function () {
        settled = true;
        self.client.unsubscribe(metaTopic);
        self._startHost(code, name);
      }, 900);
      const handler = function (t) {
        if (t !== metaTopic || settled) return;
        settled = true;
        clearTimeout(to);
        self.client.unsubscribe(metaTopic);
        self.client.removeListener("message", handler);
        if (attempt < 30) tryCode(attempt + 1);
        else self._emit("err", "茶楼客满,稍后再试");
      };
      self.client.on("message", handler);
      self.client.subscribe(metaTopic);
    };
    setTimeout(function () { tryCode(0); }, 250);
  };

  ChalouNet.prototype._startHost = function (code, name) {
    const self = this;
    this.code = code;
    this.token = Math.random().toString(36).slice(2, 10);
    this.session = { code, token: this.token, name, spectator: false, host: true };
    this._attached = true;
    this.me = { name, seat: 0, spectator: false, host: true, color: this._color(0) };
    this.room = {
      code, token: this.token, host: name, game: this._createGame,
      players: [{ name, seat: 0, color: this._color(0), online: true }],
      spectators: [], engine: null,
    };
    this._subscribeRoom();
    this._publishMeta();
    this.client.options.will = {
      topic: this._metaTopic(code), payload: "", qos: 1, retain: true,
    };
    this.client.reconnect();
    this._welcomed = true;
    // 房主心跳:定期刷新 meta 的 ts,供茶客判断"房主是否还在"
    this._heartbeat = setInterval(function () {
      if (self.room) self._publishMeta();
    }, 10000);
    this._emit("welcome", { you: { name, seat: 0, spectator: false, host: true, color: this._color(0) } });
    this._broadcastRoom();
  };

  /* ---------- 茶客:加入 / 围观 ---------- */
  ChalouNet.prototype.join = function (code, name, spectator) {
    const self = this;
    name = this._clean(name);
    const metaTopic = this._metaTopic(code);
    let attempts = 0;
    let timer = null;
    const handler = function (t, payload) {
      if (t !== metaTopic) return;
      let text = "";
      try {
        text = typeof TextDecoder !== "undefined" ? new TextDecoder().decode(payload) : payload.toString();
      } catch (e) { return; }
      if (!text) return;
      let meta = null;
      try { meta = JSON.parse(text); } catch (e) { return; }
      if (!meta || !meta.token) return;
      if (!meta.ts || Date.now() - meta.ts > RECONNECT_GRACE_MS) return;   // 过期房
      clearInterval(timer);
      self.client.unsubscribe(metaTopic);
      self.client.removeListener("message", handler);
      self.code = code;
      self.token = meta.token;
      self.myName = name;
      self.session = { code, token: meta.token, name, spectator: !!spectator, host: false };
      self._attached = true;
      self._lastMetaTs = meta.ts || Date.now();
      self._subscribeRoom(function () {
        self._publish("join", { name, spectator: !!spectator });
        self._armJoinRetry();
      });
      self._watchHost(metaTopic);
    };
    this.client.on("message", handler);
    // 立即订阅一次,再定时重试(减少首次等待窗口)
    this.client.subscribe(metaTopic);
    timer = setInterval(function () {
      self.client.subscribe(metaTopic);
      if (++attempts >= 8) {
        clearInterval(timer);
        self.client.unsubscribe(metaTopic);
        self.client.removeListener("message", handler);
        self._emit("err", "找不到这间茶楼");
      }
    }, 1500);
  };

  ChalouNet.prototype.leave = function () {
    this._clearTimers();
    this._cancelJoinRetry();
    this._stopHostWatch();
    if (this._heartbeat) { clearInterval(this._heartbeat); this._heartbeat = null; }
    if (this.room && this.room.engine) { try { this.room.engine.destroy(); } catch (e) {} }
    if (this.me) this._publish("leave/" + this.me.name, { name: this.me.name });
    if (this.room) this._clearMeta();
    this.session = null; this.me = null; this.room = null;
    this._attached = false;
    this._welcomed = false;
    if (this.client) { try { this.client.end(); } catch (e) {} }
  };

  /* 主动离开房间但保持连接(房主已离场提示后回到大厅用) */
  ChalouNet.prototype.detach = function () {
    this._cancelJoinRetry();
    this._stopHostWatch();
    this.session = null;
    this.myName = null;
    this.code = null;
    this.token = null;
    this._attached = false;
    this._welcomed = false;
  };

  /* 茶客看门狗:房主断线(遗嘱清空 meta)或 90 秒不刷新 → 判定房主离场 */
  ChalouNet.prototype._watchHost = function (metaTopic) {
    const self = this;
    this._stopHostWatch();
    this._hostGoneEmitted = false;
    const handler = function (t, payload) {
      if (t !== metaTopic) return;
      let text = "";
      try {
        text = typeof TextDecoder !== "undefined" ? new TextDecoder().decode(payload) : payload.toString();
      } catch (e) { return; }
      if (!text) { self._emitHostGone(); return; }   // 遗嘱清空 = 房主离开
      try {
        const meta = JSON.parse(text);
        if (meta && meta.ts) self._lastMetaTs = meta.ts;
      } catch (e) {}
    };
    this.client.on("message", handler);
    this.client.subscribe(metaTopic);
    this._hostWatch = {
      handler,
      timer: setInterval(function () {
        if (!self.session || self.session.host) return;
        if (self._lastMetaTs && Date.now() - self._lastMetaTs > 90000) self._emitHostGone();
      }, 8000),
    };
  };
  ChalouNet.prototype._stopHostWatch = function () {
    if (this._hostWatch) {
      clearInterval(this._hostWatch.timer);
      if (this.client) this.client.removeListener("message", this._hostWatch.handler);
      this._hostWatch = null;
    }
  };
  ChalouNet.prototype._emitHostGone = function () {
    if (this._hostGoneEmitted) return;
    this._hostGoneEmitted = true;
    this._emit("hostgone", {});
  };

  ChalouNet.prototype._clearMeta = function () {
    this.client.publish(this._metaTopic(this.code), "", { qos: 0, retain: true });
  };

  /* ---------- 定时器(引擎用) ---------- */
  ChalouNet.prototype._setTimer = function (fn, ms) {
    const id = setTimeout(fn, ms);
    this._timers.push(id);
    return id;
  };
  ChalouNet.prototype._clearTimers = function () {
    for (const t of this._timers) clearTimeout(t);
    this._timers = [];
  };

  /* ---------- 房主:对局控制 ---------- */
  ChalouNet.prototype.start = function () {
    const room = this.room;
    if (!room) return this._emit("err", "不在房间里");
    if (this.me.name !== room.host) return this._emit("err", "只有房主可以开局");
    if (room.engine) return this._emit("err", "已经开局了");
    const Engine = this.engines[room.game];
    if (!Engine) return this._emit("err", "未知游戏类型: " + room.game);
    const min = Engine.MIN_PLAYERS || 2;
    if (room.players.length < min) return this._emit("err", "至少需要 " + min + " 位玩家才能开局");
    const self = this;
    const engine = new Engine({
      players: room.players.map((p) => ({ name: p.name, seat: p.seat, color: p.color })),
      host: room.host,
      net: {
        sync: function () { self._sync(); },
        priv: function (name, obj) { self._publish("priv/" + name, obj); },
        err: function (msg) { self._emit("err", msg); },
        timer: function (fn, ms) { return self._setTimer(fn, ms); },
        clearTimers: function () { self._clearTimers(); },
      },
    });
    room.engine = engine;
    this._publishMeta();
    this._sync();
  };

  ChalouNet.prototype._deliverState = function (st) {
    if (st.seq != null && this._lastStateSeq != null && st.seq <= this._lastStateSeq) return;
    this._lastStateSeq = st.seq;
    this._emit("state", { state: st });
  };

  ChalouNet.prototype._sync = function () {
    const room = this.room;
    if (!room || !room.engine) return;
    const state = room.engine.stateView();
    state.seq = ++this.seq;
    this._publish("state", state);
    this._deliverState(state);
  };

  ChalouNet.prototype._handleAction = function (member, msg) {
    const room = this.room;
    const a = msg && msg.a;
    // "开局"在引擎存在前也允许
    if (a === "start") {
      if (member.name !== room.host) return this._emit("err", "只有房主可以开局");
      this.start(); return;
    }
    const engine = room && room.engine;
    if (!engine) return this._emit("err", "还没开局");
    try {
      const changed = engine.action(member, msg);
      if (changed) this._sync();
    } catch (e) {
      console.error("[engine-action-error]", e && e.stack || e);
      this._emit("err", (e && e.message) || "操作失败");
    }
  };

  /* ---------- 话题路由 ---------- */
  ChalouNet.prototype._onTopic = function (topic, payload) {
    if (typeof process !== "undefined" && process.env.DEBUG_MQTT) console.log("[topic]", (this.room ? "HOST" : "CLI:" + this.myName), topic.slice(0, 60));
    let text = "";
    try {
      text = typeof TextDecoder !== "undefined"
        ? new TextDecoder().decode(payload)
        : payload.toString();
    } catch (e) { return; }
    const base = this._base();
    if (topic === base + "/state") {
      try { return this._deliverState(JSON.parse(text)); }
      catch (e) { return; }
    }
    if (topic.indexOf(base + "/priv/") === 0) {
      if (topic.slice((base + "/priv/").length) !== this.myName) return;
      try { return this._emit("private", { pending: JSON.parse(text) }); }
      catch (e) { return; }
    }
    if (topic === base + "/room") {
      try { return this._emit("room", JSON.parse(text)); }
      catch (e) { return; }
    }
    if (topic.indexOf(base + "/welcome/") === 0) {
      const target = topic.slice((base + "/welcome/").length);
      if (target !== this.myName) return;
      this._welcomed = true;
      this._cancelJoinRetry();
      try { return this._emit("welcome", { you: JSON.parse(text) }); }
      catch (e) { return; }
    }
    if (topic === base + "/err/" + this.myName) {
      try { return this._emit("err", JSON.parse(text).msg); }
      catch (e) { return; }
    }
    // 以下只有房主处理
    if (!this.room) return;
    const room = this.room;
    if (topic === base + "/join") {
      let m; try { m = JSON.parse(text); } catch (e) { return; }
      return this._onJoin(m);
    }
    if (topic.indexOf(base + "/act/") === 0) {
      const name = topic.slice((base + "/act/").length);
      const member = room.players.find((p) => p.name === name);
      if (typeof process !== "undefined" && process.env.DEBUG_MQTT) console.log("[act]", name, text.slice(0, 60));
      if (!member) return this._emit("err", "不在房间里");
      if (!member.online) { member.online = true; this._broadcastRoom(); }
      let msg; try { msg = JSON.parse(text); } catch (e) { return; }
      try { return this._handleAction(member, msg); }
      catch (e) { console.error("[host-action-error]", e && e.stack || e); }
    }
    if (topic.indexOf(base + "/gone/") === 0) {
      const name = topic.slice((base + "/gone/").length);
      const member = room.players.find((p) => p.name === name);
      if (member) { member.online = false; this._broadcastRoom(); if (room.engine) this._sync(); }
      return;
    }
    if (topic.indexOf(base + "/leave/") === 0) {
      const name = topic.slice((base + "/leave/").length);
      room.players = room.players.filter((p) => p.name !== name);
      room.spectators = room.spectators.filter((s) => s.name !== name);
      if (room.engine && room.engine.leave) room.engine.leave(name);
      this._broadcastRoom();
      this._publishMeta();
      if (room.engine) this._sync();
      if (!room.players.length && !room.spectators.length) this._clearMeta();
      return;
    }
  };

  ChalouNet.prototype._onJoin = function (m) {
    const room = this.room;
    if (!room) return;
    const existing = room.players.find((p) => p.name === m.name);
    if (existing) {
      existing.online = true;
      this._publish("welcome/" + m.name, { name: m.name, seat: existing.seat, spectator: false, host: room.host === m.name, color: existing.color });
      this._broadcastRoom();
      if (room.engine) this._sync();
      return;
    }
    const specExisting = room.spectators.find((s) => s.name === m.name);
    if (specExisting) {
      specExisting.online = true;
      this._publish("welcome/" + m.name, { name: m.name, seat: -1, spectator: true, host: false, color: "#8a8577" });
      this._broadcastRoom();
      if (room.engine) this._sync();
      return;
    }
    if (m.spectator) {
      if (room.spectators.length >= MAX_SPECTATORS) { this._publish("err/" + m.name, { msg: "围观席位已满" }); return; }
      room.spectators.push({ name: m.name, online: true });
      this._publish("welcome/" + m.name, { name: m.name, seat: -1, spectator: true, host: false, color: "#8a8577" });
    } else {
      if (room.players.length >= MAX_PLAYERS) { this._publish("err/" + m.name, { msg: "茶客席位已满" }); return; }
      const seat = room.players.length;
      room.players.push({ name: m.name, seat, color: this._color(seat), online: true });
      if (room.engine && room.engine.join) room.engine.join(m.name, seat, this._color(seat));
      this._publish("welcome/" + m.name, { name: m.name, seat, spectator: false, host: false, color: this._color(seat) });
    }
    this._broadcastRoom();
    this._publishMeta();
    if (room.engine) this._sync();
  };

  ChalouNet.prototype._broadcastRoom = function () {
    const room = this.room;
    if (!room) return;
    const view = {
      seq: ++this.seq,
      code: room.code,
      host: room.host,
      game: room.game,
      players: room.players.map((p) => ({ name: p.name, seat: p.seat, color: p.color, online: !!p.online })),
      spectators: room.spectators.map((s) => ({ name: s.name, online: !!s.online })),
      started: !!room.engine,
    };
    this._publish("room", { room: view });
    this._emit("room", { room: view });
  };

  /* ---------- 工具 ---------- */
  ChalouNet.prototype.act = function (obj) {
    if (this.session && !this.session.host) this._publish("act/" + this.myName, obj);
    else if (this.room && this.me) {
      const member = this.room.players.find((p) => p.name === this.me.name);
      if (member) this._handleAction(member, obj);
    }
  };
  ChalouNet.prototype._emit = function (type, payload) {
    const obj = { t: type };
    if (type === "err") obj.msg = payload;
    else Object.assign(obj, payload);
    this.onMessage(obj);
  };
  ChalouNet.prototype._clean = function (s) {
    const n = String(s || "").trim().replace(/\s+/g, " ").slice(0, 12);
    return n || "茶客" + Math.floor(Math.random() * 1000);
  };
  ChalouNet.prototype._color = function (seat) {
    return ["#b03a2e", "#2f6b4f", "#3f5c8f", "#8a6d2f", "#5b4a8a", "#9a4631", "#3d7a6e", "#7a5b3a", "#4a4a72", "#7a3030"][seat % 10];
  };

  return ChalouNet;
});
