/* 脸谱连连看 — 消除算法引擎(纯逻辑,Node 可测试)。
 * 6 列 × 8 行 = 48 格,12 种 Q 版脸谱各 4 张。
 * 两张相同脸谱可用"最多拐两个弯"的路径连通(途经格必须为空,可绕棋盘外圈)。
 * 计分:每消除一对 +10;结算时剩余秒数 ×2 作为时间奖励。
 */
"use strict";

const COLS = 6, ROWS = 8, TYPES = 12, TOTAL_TIME = 240;

function shuffle(arr) {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

/* 生成初始盘面:12 种 × 4 张,随机打散 */
function newBoard() {
  const cells = [];
  for (let t = 0; t < TYPES; t++) for (let k = 0; k < 4; k++) cells.push(t);
  shuffle(cells);
  const board = [];
  let idx = 0;
  for (let r = 0; r < ROWS; r++) {
    board[r] = [];
    for (let c = 0; c < COLS; c++) board[r][c] = cells[idx++];
  }
  return board;
}

/* 棋盘扩一圈(外圈恒为空,连线可借道) */
const GR = ROWS + 2, GC = COLS + 2;
function at(board, r, c) {
  if (r < 0 || r >= ROWS || c < 0 || c >= COLS) return -1;   // 外圈为空
  return board[r][c];
}

/* 两点是否可连通:最多拐 2 个弯 */
function canConnect(board, a, b) {
  if (!a || !b || a.r === b.r && a.c === b.c) return false;
  if (at(board, a.r, a.c) < 0 || at(board, b.r, b.c) < 0) return false;
  if (at(board, a.r, a.c) !== at(board, b.r, b.c)) return false;
  const DIRS = [[1, 0], [-1, 0], [0, 1], [0, -1]];
  const seen = new Set();
  const queue = [];
  for (let d = 0; d < 4; d++) {
    queue.push([a.r, a.c, d, 0]);
    seen.add(a.r + "," + a.c + "," + d);
  }
  while (queue.length) {
    const [r, c, d, turns] = queue.shift();
    const [dr, dc] = DIRS[d];
    const nr = r + dr, nc = c + dc;
    if (nr < -1 || nr > ROWS || nc < -1 || nc > COLS) continue;
    if (nr === b.r && nc === b.c) return true;               // 到达目标
    const cell = at(board, nr, nc);
    if (cell >= 0) continue;                                 // 非空格不可穿越
    const key = nr + "," + nc + "," + d;
    if (seen.has(key)) continue;
    seen.add(key);
    queue.push([nr, nc, d, turns]);
    if (turns < 2) {
      for (let d2 = 0; d2 < 4; d2++) {
        if (d2 === d) continue;
        const k2 = nr + "," + nc + "," + d2;
        if (seen.has(k2)) continue;
        seen.add(k2);
        queue.push([nr, nc, d2, turns + 1]);
      }
    }
  }
  return false;
}

/* 当前盘面是否存在可消除的一对 */
function findOnePair(board) {
  for (let r = 0; r < ROWS; r++) {
    for (let c = 0; c < COLS; c++) {
      if (board[r][c] < 0) continue;
      for (let r2 = r; r2 < ROWS; r2++) {
        for (let c2 = r2 === r ? c + 1 : 0; c2 < COLS; c2++) {
          if (board[r2][c2] < 0 || board[r2][c2] !== board[r][c]) continue;
          if (canConnect(board, { r, c }, { r: r2, c: c2 })) return [{ r, c }, { r: r2, c: c2 }];
        }
      }
    }
  }
  return null;
}

/* 剩余脸谱重新洗牌 */
function reshuffle(board) {
  const cells = [];
  for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) if (board[r][c] >= 0) cells.push(board[r][c]);
  shuffle(cells);
  let idx = 0;
  for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) if (board[r][c] >= 0) board[r][c] = cells[idx++];
}

/* 对局状态 */
function LlkGame() {
  this.board = newBoard();
  this.pairs = 0;
  this.score = 0;
  this.timeLeft = TOTAL_TIME;
  this.reshuffles = 2;
  this.over = false;
  this.finished = false;   // 全部消除
}
LlkGame.prototype.remove = function (a, b) {
  if (this.over) return false;
  if (!canConnect(this.board, a, b)) return false;
  this.board[a.r][a.c] = -1;
  this.board[b.r][b.c] = -1;
  this.pairs++;
  this.score += 10;
  if (this.pairs >= TYPES * 4 / 2) { this.over = true; this.finished = true; return true; }
  if (!findOnePair(this.board)) {
    if (this.reshuffles > 0) {
      this.reshuffles--;
      reshuffle(this.board);
    } else {
      this.over = true;
    }
  }
  return true;
};
LlkGame.prototype.tick = function (sec) {
  if (this.over) return;
  this.timeLeft = Math.max(0, this.timeLeft - sec);
  if (this.timeLeft <= 0) this.over = true;
};
LlkGame.prototype.finalScore = function () {
  return this.score + (this.finished ? this.timeLeft * 2 : 0);
};
LlkGame.prototype.leftCount = function () {
  let n = 0;
  for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) if (this.board[r][c] >= 0) n++;
  return n;
};

if (typeof module === "object" && module.exports) {
  module.exports = { LlkGame, canConnect, findOnePair, newBoard, reshuffle, COLS, ROWS, TYPES, TOTAL_TIME };
}
