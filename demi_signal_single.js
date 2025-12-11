require('dotenv').config();
const TradingView = require('./main');
const fs = require('fs');
const path = require('path');
const { Pool } = require('pg');

// 创建 PostgreSQL 连接池
const pgPool = new Pool({
  host: process.env.PG_HOST || '127.0.0.1',
  port: Number(process.env.PG_PORT || 5432),
  user: process.env.PG_USER || 'postgres',
  password: process.env.PG_PASSWORD || '',
  database: process.env.PG_DATABASE || 'demi_signal',
});

// 初始化数据库（建表和唯一索引）
async function initPostgres(workerIdLabel) {
  const client = await pgPool.connect();
  try {
    console.log(`\x1b[36m${workerIdLabel} [INIT][DB] 使用 PostgreSQL 数据库 💾, database=${client.database}\x1b[0m`);
    await client.query('BEGIN');
    await client.query(`
      CREATE TABLE IF NOT EXISTS demi_signal (
        id SERIAL PRIMARY KEY,
        symbol TEXT NOT NULL,
        timeframe TEXT NOT NULL,
        open_time BIGINT NOT NULL,
        time TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        "1" DOUBLE PRECISION,
        "Up_Trend" DOUBLE PRECISION,
        "UpTrend_Begins" DOUBLE PRECISION,
        "SuperTrend_Buy" DOUBLE PRECISION,
        "SuperTrend_Sell" DOUBLE PRECISION,
        "SuperTrend_Direction_Change" DOUBLE PRECISION,
        "plot_2" DOUBLE PRECISION,
        "Down_Trend" DOUBLE PRECISION,
        "DownTrend_Begins" DOUBLE PRECISION,
        "_2" DOUBLE PRECISION,
        "_3" DOUBLE PRECISION,
        "fill_0_colorer" DOUBLE PRECISION,
        "fill_1_colorer" DOUBLE PRECISION,
        "1_colorer" DOUBLE PRECISION
      );
    `);
    await client.query(`
      CREATE UNIQUE INDEX IF NOT EXISTS idx_demi_signal_unique
      ON demi_signal(symbol, timeframe, open_time);
    `);
    await client.query('COMMIT');
    console.log(`\x1b[32m${workerIdLabel} [INIT][DB] PostgreSQL 表 demi_signal 和唯一索引准备就绪 ✅\x1b[0m`);
  } catch (err) {
    await client.query('ROLLBACK');
    console.error(`\x1b[31m${workerIdLabel} [ERROR][DB] 初始化 PostgreSQL 表失败 ❌:\x1b[0m`, err.message);
    throw err;
  } finally {
    client.release();
  }
}

// "得米信号"指标数据获取脚本（轮询版本）
async function getDemiSignalData() {
  const WORKER_ID = process.env.DEMI_WORKER_ID || '1';
  const workerIdLabel = `[#${WORKER_ID}]`;

  console.log(`\x1b[36m${workerIdLabel} [INIT] TradingView API - "得米信号" 指标数据获取（轮询版） 🚀\x1b[0m\n`);

  await initPostgres(workerIdLabel);

  if (!process.env.SESSION) {
    console.error(`\x1b[31m${workerIdLabel} [ERROR][CONFIG] 请在 .env 文件中设置 SESSION 变量 ❌\x1b[0m`);
    await pgPool.end();
    return;
  }

  // 读取 watchlist 只做一次，轮询中复用
  const watchlistPath = process.env.WATCHLIST_PATH || path.join(__dirname, 'watchlist.txt');
  if (!fs.existsSync(watchlistPath)) {
    console.error(`\x1b[31m${workerIdLabel} [ERROR][CONFIG] watchlist.txt 文件不存在于路径 ❌: ${watchlistPath}\x1b[0m`);
    await pgPool.end();
    return;
  }
  const watchlistContent = fs.readFileSync(watchlistPath, 'utf8');
  let symbols = watchlistContent
    .split(',')
    .map((symbol) => symbol.trim())
    .filter((symbol) => symbol);

  const workerSymbolsEnv = process.env.DEMI_WORKER_SYMBOLS;
  if (workerSymbolsEnv) {
    const assigned = workerSymbolsEnv
      .split(',')
      .map((s) => s.trim())
      .filter((s) => s);
    symbols = symbols.filter((s) => assigned.includes(s));
    console.log(`\x1b[36m${workerIdLabel} [CONFIG] Worker 分配到 ${symbols.length} 个币对（来自 DEMI_WORKER_SYMBOLS）📌\x1b[0m`);
  }

  console.log(`\x1b[36m${workerIdLabel} [CONFIG] 成功读取 watchlist.txt，共提取 ${symbols.length} 个币对 📜\x1b[0m`);
  symbols.forEach((symbol, index) => {
    console.log(`   \x1b[36m${workerIdLabel} [CONFIG] #${index + 1}: ${symbol}\x1b[0m`);
  });

  // 指标信息
  const indicatorInfo = {
    name: '得米信号',
    pineId: 'PUB;abd7fbf983f94d28a6a223fb3dd6a199',
    version: 'last',
  };

  console.log(`\n\x1b[36m${workerIdLabel} [INIT] 开始获取指标详情… 🔎\x1b[0m`);
  const indicatorDetails = await TradingView.getIndicator(
    indicatorInfo.pineId,
    indicatorInfo.version,
    process.env.SESSION,
    process.env.SIGNATURE
  );
  global.__demiIndicatorDetails = indicatorDetails;
  console.log(`   \x1b[32m${workerIdLabel} [INIT] 指标: ${indicatorDetails.description} ✅\x1b[0m`);
  console.log(`      \x1b[36m${workerIdLabel} [INIT] Pine 版本: ${indicatorDetails.pineVersion}\x1b[0m`);
  console.log(`      \x1b[36m${workerIdLabel} [INIT] 输出变量: ${Object.keys(indicatorDetails.plots).join(', ')}\x1b[0m`);

  const timeframes = ['3', '15', '60', '240'];
  const pollIntervalMs = Number(process.env.DEMI_POLL_INTERVAL_MS || 60000); // 默认 60s 一轮

  // K线请求数量配置（从环境变量读取）
  const INITIAL_RANGE = Number(process.env.DEMI_INITIAL_RANGE || 100);      // 首次请求，默认100根
  const INCREMENTAL_RANGE = Number(process.env.DEMI_INCREMENTAL_RANGE || 5); // 增量请求，默认5根

  // 为不同 timeframe 设置不同的轮询间隔（单位：ms）
  const timeframePollIntervalMs = {
    '3': 10000,   // 3m: 每 10 秒轮询一次
    '15': 30000,  // 15m: 每 30 秒
    '60': 180000, // 60m: 每 180 秒（3 分钟）
    '240': 600000 // 240m: 每 600 秒（10 分钟）
  };

  console.log(`\n\x1b[36m${workerIdLabel} [POLL] 启动轮询，主循环间隔 ${pollIntervalMs} ms 🔁\x1b[0m`);
  console.log(`\x1b[36m${workerIdLabel} [POLL] K线请求配置: 首次=${INITIAL_RANGE}根, 增量=${INCREMENTAL_RANGE}根 📊\x1b[0m`);
  console.log(`\x1b[36m${workerIdLabel} [POLL] Timeframe 轮询间隔配置：\x1b[0m`);
  console.log(`   \x1b[36m- 3m:  每 ${timeframePollIntervalMs['3'] / 1000}s (${timeframePollIntervalMs['3']}ms)\x1b[0m`);
  console.log(`   \x1b[36m- 15m: 每 ${timeframePollIntervalMs['15'] / 1000}s (${timeframePollIntervalMs['15']}ms)\x1b[0m`);
  console.log(`   \x1b[36m- 60m: 每 ${timeframePollIntervalMs['60'] / 1000}s (${timeframePollIntervalMs['60']}ms) - 1h周期\x1b[0m`);
  console.log(`   \x1b[36m- 240m: 每 ${timeframePollIntervalMs['240'] / 1000}s (${timeframePollIntervalMs['240']}ms) - 4h周期\x1b[0m`);

  const upsertSql = `
    INSERT INTO demi_signal (
      symbol, timeframe, open_time, time, updated_at,
      "1", "Up_Trend", "UpTrend_Begins",
      "SuperTrend_Buy", "SuperTrend_Sell", "SuperTrend_Direction_Change",
      "plot_2", "Down_Trend", "DownTrend_Begins",
      "_2", "_3",
      "fill_0_colorer", "fill_1_colorer", "1_colorer"
    ) VALUES (
      $1, $2, $3, $4, $5,
      $6, $7, $8,
      $9, $10, $11,
      $12, $13, $14,
      $15, $16,
      $17, $18, $19
    )
    ON CONFLICT(symbol, timeframe, open_time) DO UPDATE SET
      time = EXCLUDED.time,
      updated_at = EXCLUDED.updated_at,
      "1" = EXCLUDED."1",
      "Up_Trend" = EXCLUDED."Up_Trend",
      "UpTrend_Begins" = EXCLUDED."UpTrend_Begins",
      "SuperTrend_Buy" = EXCLUDED."SuperTrend_Buy",
      "SuperTrend_Sell" = EXCLUDED."SuperTrend_Sell",
      "SuperTrend_Direction_Change" = EXCLUDED."SuperTrend_Direction_Change",
      "plot_2" = EXCLUDED."plot_2",
      "Down_Trend" = EXCLUDED."Down_Trend",
      "DownTrend_Begins" = EXCLUDED."DownTrend_Begins",
      "_2" = EXCLUDED."_2",
      "_3" = EXCLUDED."_3",
      "fill_0_colorer" = EXCLUDED."fill_0_colorer",
      "fill_1_colorer" = EXCLUDED."fill_1_colorer",
      "1_colorer" = EXCLUDED."1_colorer";
  `;

  const OVERLAP_BARS = parseInt(process.env.OVERLAP_BARS || '2', 10);
  if (Number.isNaN(OVERLAP_BARS) || OVERLAP_BARS < 0) {
    throw new Error('环境变量 OVERLAP_BARS 必须是非负整数');
  }

  const DEMI_DEBUG_LOG = process.env.DEMI_DEBUG_LOG === '1' || process.env.DEMI_DEBUG_LOG === 'true';
  const lastCandleByKey = new Map();

  function getKey(symbol, timeframe) {
    return `${symbol}__${timeframe}`;
  }

  // 失败计数和冷却状态：key 为 `${symbol}|${timeframe}`
  const fetchStateByKey = new Map();

  function getOrCreateFetchState(symbol, timeframe) {
    const key = `${symbol}|${timeframe}`;
    let state = fetchStateByKey.get(key);
    if (!state) {
      state = {
        failCount: 0,
        cooldownUntil: 0,
        lastSuccessAt: 0,  // 记录上次成功时间
        consecutiveFailures: 0  // 连续失败次数
      };
      fetchStateByKey.set(key, state);
    }
    return { key, state };
  }

  // 记录每个 symbol+timeframe 的下一次允许轮询时间
  const nextAllowedAtByKey = new Map();

  function getNextAllowedKey(symbol, timeframe) {
    return `${symbol}|${timeframe}`;
  }

  async function fetchOneSymbolTimeframe(symbol, timeframe) {
    const { key, state: fetchState } = getOrCreateFetchState(symbol, timeframe);
    const nowTs = Date.now();

    // 冷却期内：直接跳过，只打 INFO 日志
    if (fetchState.cooldownUntil && nowTs < fetchState.cooldownUntil) {
      const remainingSeconds = Math.ceil((fetchState.cooldownUntil - nowTs) / 1000);
      if (DEMI_DEBUG_LOG || remainingSeconds % 30 === 0) {  // 每30秒打印一次，或开启调试模式时打印
        console.log(`\x1b[34m${workerIdLabel} [INFO][POLL] 冷却中，跳过: ${symbol} @ ${timeframe}m，剩余 ${remainingSeconds}s\x1b[0m`);
      }
      return;
    }

    // 优化：移除阻塞式退避，改为跳过策略（不阻塞其他币对）
    // 失败后的重试由 fetchOneSymbolTimeframeWithRetry 处理

    return new Promise((resolve, reject) => {
      console.log(`\n\x1b[36m${workerIdLabel} [POLL] 处理: ${symbol} @ ${timeframe}m ⏱\x1b[0m`);
      const client = new TradingView.Client({
        token: process.env.SESSION,
        signature: process.env.SIGNATURE,
      });
      const chart = new client.Session.Chart();

      const state = lastCandleByKey.get(key);

      let settled = false;
      const safeResolve = () => {
        if (settled) return;
        settled = true;
        try {
          chart.delete();
        } catch {}
        try {
          client.end();
        } catch {}
        // 成功则清零失败计数和冷却
        fetchState.failCount = 0;
        fetchState.consecutiveFailures = 0;
        fetchState.cooldownUntil = 0;
        fetchState.lastSuccessAt = Date.now();
        resolve();
      };
      const safeReject = (err) => {
        if (settled) return;
        settled = true;
        try {
          chart.delete();
        } catch {}
        try {
          client.end();
        } catch {}
        reject(err);
      };

      // 防御性超时，防止 onUpdate 永远不触发
      const timeoutMs = Number(process.env.DEMI_FETCH_TIMEOUT_MS || 30000);
      const maxRetries = Number(process.env.DEMI_MAX_RETRIES || 2);
      const cooldownMinutes = Number(process.env.DEMI_COOLDOWN_MINUTES || 3);

      const timer = setTimeout(() => {
        fetchState.failCount += 1;
        fetchState.consecutiveFailures += 1;

        if (fetchState.consecutiveFailures <= maxRetries) {
          console.warn(`\x1b[33m${workerIdLabel} [WARN][POLL] 超时 #${fetchState.consecutiveFailures}/${maxRetries}：${symbol} @ ${timeframe}m 在 ${timeoutMs}ms 内未收到 onUpdate ⏰\x1b[0m`);
        } else {
          // 超过最大重试次数：进入冷却
          const cooldownMs = cooldownMinutes * 60 * 1000;
          fetchState.cooldownUntil = Date.now() + cooldownMs;
          console.error(`\x1b[31m${workerIdLabel} [ERROR][POLL] 连续 ${maxRetries} 次超时，进入冷却 ${cooldownMinutes} 分钟：${symbol} @ ${timeframe}m ❌\x1b[0m`);
        }

        safeReject(new Error('fetchOneSymbolTimeframe timeout'));
      }, timeoutMs);

      chart.onError((...err) => {
        console.error(`\x1b[31m${workerIdLabel} [ERROR][POLL] Chart error ❌:\x1b[0m`, ...err);
        clearTimeout(timer);
        safeReject(new Error(err.join(' ')));
      });

      const now = Date.now();

      // 使用 range 参数（验证有效）：首轮和增量使用环境变量配置
      let marketOptions = { timeframe };
      if (!state) {
        // 首次：使用 INITIAL_RANGE（默认100根）
        marketOptions = {
          timeframe,
          range: INITIAL_RANGE,
          to: Math.floor(now / 1000),
        };
      } else {
        // 增量：使用 INCREMENTAL_RANGE（默认5根）
        marketOptions = {
          timeframe,
          range: INCREMENTAL_RANGE,
          to: Math.floor(now / 1000),
        };
      }

      if (DEMI_DEBUG_LOG) {
        console.log(`\x1b[35m${workerIdLabel} [DEBUG][POLL] setMarket 参数 => symbol=${symbol}, timeframe=${timeframe}m, range=${marketOptions.range}, to=${marketOptions.to}\x1b[0m`);
      }

      chart.setMarket(symbol, marketOptions);

      const indicator = new chart.Study(indicatorDetails);

      indicator.onUpdate(async () => {
        if (settled) {
          return;
        }
        clearTimeout(timer);
        try {
          const periods = indicator.periods;
          if (!periods || periods.length === 0) {
            console.log(`\x1b[33m${workerIdLabel} [POLL] 指标返回空 periods，跳过 ⚠️\x1b[0m`);
            return;
          }

          const keyForState = getKey(symbol, timeframe);
          const lastState = lastCandleByKey.get(keyForState);
          const lastOpenTime = lastState ? lastState.open_time : null; // 毫秒

          // 调试：打印完整 period 结构，确认时间单位和指标字段
          if (DEMI_DEBUG_LOG) {
            const sample = periods[0];
            try {
              console.log(`\x1b[35m${workerIdLabel} [DEBUG][PERIOD_SAMPLE]\x1b[0m`, JSON.stringify(sample));
            } catch {
              console.log(`\x1b[35m${workerIdLabel} [DEBUG][PERIOD_SAMPLE]\x1b[0m`, sample);
            }
          }

          // 按时间升序
          const sortedPeriods = [...periods].sort((a, b) => a.$time - b.$time);

          const tfMinutesLocal = Number(timeframe);
          const tfMsLocal = tfMinutesLocal * 60 * 1000;

          const overlapStart = lastOpenTime != null
            ? lastOpenTime - OVERLAP_BARS * tfMsLocal
            : null;

          let overlapCount = 0;
          let newCount = 0;
          let newLastOpenTime = lastOpenTime;
          let earliestOpenTimeMs = null;
          let latestOpenTimeMs = null;

          const rowsToWrite = [];

          for (const p of sortedPeriods) {
            // TradingView $time 为秒，这里统一转为毫秒
            const rawTime = Number(p.$time || 0);
            const openTimeMs = rawTime * 1000;
            if (!rawTime || Number.isNaN(rawTime)) continue;

            // 调试：输出原始时间和原始指标数组，帮助确认时间和值问题
            if (DEMI_DEBUG_LOG) {
              console.log(`\x1b[35m${workerIdLabel} [DEBUG][RAW] period | $time: ${p.$time} | new Date($time*1000): ${new Date(p.$time * 1000).toISOString()} | $values: ${p.$values}\x1b[0m`);
            }

            // 记录本轮最早/最晚时间
            if (earliestOpenTimeMs === null || openTimeMs < earliestOpenTimeMs) {
              earliestOpenTimeMs = openTimeMs;
            }
            if (latestOpenTimeMs === null || openTimeMs > latestOpenTimeMs) {
              latestOpenTimeMs = openTimeMs;
            }

            if (overlapStart != null && openTimeMs < overlapStart) {
              // 过旧 K 线完全丢弃
              continue;
            }

            if (lastOpenTime != null && openTimeMs < lastOpenTime) {
              // 重叠区间：只计数，不入库
              overlapCount++;
              continue;
            }

            // 新 bar
            const rawOpenTimeSec = Math.floor(openTimeMs / 1000);
            const timeLabel = new Date(openTimeMs).toISOString().replace('T', ' ').slice(0, 19);
            const nowIso = new Date().toISOString();

            const row = {
              symbol,
              timeframe,
              openTimeSec: rawOpenTimeSec,
              timeLabel,
              nowIso,
            };

            rowsToWrite.push({ p, row });
            newCount++;
            newLastOpenTime = openTimeMs;
          }

          if (rowsToWrite.length > 0) {
            for (const { p, row } of rowsToWrite) {
              const cleaned = {};
              for (const [k, v] of Object.entries(p)) {
                cleaned[k] = v === 1e+100 ? null : v;
              }

              const upSafe = cleaned.Up_Trend;
              const downSafe = cleaned.Down_Trend;
              const buySafe = cleaned.SuperTrend_Buy;
              const sellSafe = cleaned.SuperTrend_Sell;

              console.log(
                `\x1b[32m${workerIdLabel} [POLL][新K线] ${row.symbol} @ ${row.timeframe}m | Time: ${row.timeLabel}, Up: ${upSafe}, Down: ${downSafe}, Buy: ${buySafe}, Sell: ${sellSafe} ✅\x1b[0m`
              );

              try {
                await pgPool.query(upsertSql, [
                  row.symbol,
                  row.timeframe,
                  row.openTimeSec,
                  row.timeLabel,
                  row.nowIso,
                  cleaned['1'],
                  upSafe,
                  cleaned.UpTrend_Begins,
                  buySafe,
                  sellSafe,
                  cleaned.SuperTrend_Direction_Change,
                  cleaned.plot_2,
                  downSafe,
                  cleaned.DownTrend_Begins,
                  cleaned._2,
                  cleaned._3,
                  cleaned.fill_0_colorer,
                  cleaned.fill_1_colorer,
                  cleaned['1_colorer'],
                ]);
                if (DEMI_DEBUG_LOG) {
                  console.log(`\x1b[32m${workerIdLabel} [DB] UPSERT 成功 ✅\x1b[0m`, row.symbol, `@ ${row.timeframe}m`, 'Time:', row.timeLabel);
                }
              } catch (err) {
                console.error(`\x1b[31m${workerIdLabel} [ERROR][DB] 写入失败（UPSERT） ❌:\x1b[0m`, row.symbol, `@ ${row.timeframe}m`, 'Time:', row.timeLabel, '错误:', err.message);
                throw err;
              }
            }
          }

          if (earliestOpenTimeMs && latestOpenTimeMs) {
            console.log(
              `\x1b[36m${workerIdLabel} [POLL] 本轮时间范围: ${new Date(earliestOpenTimeMs).toISOString().replace('T', ' ').slice(0, 19)} ~ ${new Date(latestOpenTimeMs).toISOString().replace('T', ' ').slice(0, 19)} ⏳\x1b[0m`
            );
          }

          console.log(
            `\x1b[36m${workerIdLabel} [POLL] 本轮统计 => symbol: ${symbol}, timeframe: ${timeframe}m, 新bar: ${newCount}, 重叠bar: ${overlapCount} 📊\x1b[0m`
          );

          if (newLastOpenTime != null) {
            lastCandleByKey.set(keyForState, {
              symbol,
              timeframe,
              open_time: newLastOpenTime,
            });
          }

          clearTimeout(timer);
          safeResolve();
        } catch (err) {
          console.error(`\x1b[31m${workerIdLabel} [ERROR][POLL] onUpdate 处理异常 ❌:\x1b[0m`, err);
          clearTimeout(timer);
          safeReject(err);
        }
      });
    });
  }

  async function fetchOneSymbolTimeframeWithRetry(symbol, timeframe) {
    const maxRetries = Number(process.env.DEMI_MAX_RETRIES || 2);
    let attempt = 0;

    while (attempt < maxRetries) {
      try {
        attempt += 1;
        if (attempt > 1) {
          console.log(`\x1b[33m${workerIdLabel} [POLL][重试] 第 ${attempt}/${maxRetries} 次尝试 ${symbol} @ ${timeframe}m ⏱\x1b[0m`);
        }
        await fetchOneSymbolTimeframe(symbol, timeframe);
        return;  // 成功，退出
      } catch (err) {
        const isTimeout = err && err.message === 'fetchOneSymbolTimeframe timeout';
        if (!isTimeout) {
          // 非超时错误，直接抛出
          console.error(`\x1b[31m${workerIdLabel} [ERROR][POLL] ${symbol} @ ${timeframe}m 发生非超时错误: ${err.message} ❌\x1b[0m`);
          throw err;
        }
        if (attempt >= maxRetries) {
          console.error(`\x1b[31m${workerIdLabel} [ERROR][POLL] ${symbol} @ ${timeframe}m 连续 ${maxRetries} 次超时，本轮跳过 ❌\x1b[0m`);
          return;
        }
        // 继续下一次重试
      }
    }
  }

  try {
    while (true) {
      console.log(`\n\x1b[36m${workerIdLabel} [POLL] ==================== 新一轮轮询开始 ==================== 🔁\x1b[0m`);
      const nowMs = Date.now();
      let polledCount = 0; // 统计本轮实际轮询的 symbol+timeframe 数量

      for (const symbol of symbols) {
        for (const timeframe of timeframes) {
          // 检查该 symbol+timeframe 是否到达允许轮询的时间
          const pollKey = getNextAllowedKey(symbol, timeframe);
          const nextAllowedAt = nextAllowedAtByKey.get(pollKey) || 0;
          if (nowMs < nextAllowedAt) {
            if (DEMI_DEBUG_LOG) {
              const waitSeconds = Math.ceil((nextAllowedAt - nowMs) / 1000);
              console.log(`\x1b[35m${workerIdLabel} [DEBUG][POLL] 跳过 ${symbol} @ ${timeframe}m（还需等待 ${waitSeconds}s）\x1b[0m`);
            }
            continue;
          }

          if (DEMI_DEBUG_LOG) {
            console.log(`\x1b[35m${workerIdLabel} [DEBUG][POLL] --> 开始处理 ${symbol} @ ${timeframe}m\x1b[0m`);
          }
          await fetchOneSymbolTimeframeWithRetry(symbol, timeframe);
          polledCount++; // 成功轮询一个
          if (DEMI_DEBUG_LOG) {
            console.log(`\x1b[35m${workerIdLabel} [DEBUG][POLL] <-- 结束处理 ${symbol} @ ${timeframe}m\x1b[0m`);
          }

          // 更新该 symbol+timeframe 的下次允许轮询时间
          const intervalForTf = timeframePollIntervalMs[timeframe] || pollIntervalMs;
          nextAllowedAtByKey.set(pollKey, Date.now() + intervalForTf);

          // 请求之间的延迟（从环境变量读取，默认 800ms）
          const requestDelay = Number(process.env.DEMI_REQUEST_DELAY_MS || 800);
          await new Promise((r) => setTimeout(r, requestDelay));
        }
      }

      // 输出本轮统计信息
      if (polledCount === 0) {
        console.log(`\x1b[33m${workerIdLabel} [POLL] 本轮无任何 timeframe 需要轮询，所有周期均在冷却中 💤\x1b[0m`);
      } else {
        console.log(`\x1b[32m${workerIdLabel} [POLL] 本轮完成 ${polledCount} 个 symbol+timeframe 的轮询 ✅\x1b[0m`);
      }

      console.log(`\x1b[36m${workerIdLabel} [POLL] ==================== 本轮轮询结束，等待下一轮 ==================== ⏳\x1b[0m`);
      await new Promise((r) => setTimeout(r, pollIntervalMs));
    }
  } catch (error) {
    console.error(`\x1b[31m${workerIdLabel} [ERROR][POLL] 轮询过程中发生错误 ❌:\x1b[0m`, error.message);
    console.error(`\x1b[31m${workerIdLabel} [ERROR][POLL] 详细错误信息 ℹ️:\x1b[0m`, error);
  } finally {
    await pgPool.end();
    console.log('\x1b[36m[INIT][DB] PostgreSQL 连接池已关闭 🔚\x1b[0m');
  }
}

getDemiSignalData();
