// demi_signal_multi.js
// 多进程调度脚本：按 DEMI_THREADS 把 tv_watchlist.txt 中的 symbol 均匀分配给多个 worker
require('dotenv').config();

const fs = require('fs');
const path = require('path');
const { fork } = require('child_process');

const DEMI_THREADS = parseInt(process.env.DEMI_THREADS || '1', 10);
const WATCHLIST_PATH = process.env.WATCHLIST_PATH || path.join(__dirname, 'watchlist.txt');

function readWatchlistSymbols() {
  if (!fs.existsSync(WATCHLIST_PATH)) {
    console.error(`[MASTER] ❌ WATCHLIST_PATH not found: ${WATCHLIST_PATH}`);
    process.exit(1);
  }
  const raw = fs.readFileSync(WATCHLIST_PATH, 'utf-8');
  // 支持逗号分隔或换行分隔
  return raw
    .split(/[,\r\n]+/)  // 按逗号或换行符分割
    .map((s) => s.trim())
    .filter((s) => s && !s.startsWith('#'));
}

function splitSymbols(symbols, threads) {
  const result = [];
  const total = symbols.length;
  if (threads <= 0) return [symbols];
  const base = Math.floor(total / threads);
  const extra = total % threads;
  let start = 0;
  for (let i = 0; i < threads; i++) {
    const size = base + (i < extra ? 1 : 0);
    const end = start + size;
    result.push(symbols.slice(start, end));
    start = end;
  }
  return result;
}

function main() {
  const symbols = readWatchlistSymbols();
  if (symbols.length === 0) {
    console.error('[MASTER] ❌ No symbols found in watchlist');
    process.exit(1);
  }

  const threads = Number.isFinite(DEMI_THREADS) && DEMI_THREADS > 1 ? DEMI_THREADS : 1;

  if (threads === 1) {
    console.log(`[MASTER] 🧵 DEMI_THREADS=${DEMI_THREADS}, falling back to single process demi_signal_single.js`);
    require('./demi_signal_single.js');
    return;
  }

  const groups = splitSymbols(symbols, threads);

  console.log(`[MASTER] 🧵 DEMI_THREADS=${threads}, total symbols=${symbols.length}`);
  groups.forEach((group, idx) => {
    console.log(`[MASTER] ▶️ Start worker #${idx + 1} with ${group.length} symbols`);
  });

  groups.forEach((group, idx) => {
    const workerId = idx + 1;
    const childEnv = {
      ...process.env,
      DEMI_WORKER_ID: String(workerId),
      DEMI_WORKER_SYMBOLS: group.join(','),
    };

    const child = fork(path.join(__dirname, 'demi_signal_single.js'), {
      env: childEnv,
    });

    child.on('exit', (code, signal) => {
      console.error(`[MASTER] ⚠️ Worker #${workerId} exited, code=${code}, signal=${signal || 'null'}`);
    });
  });
}

main();
