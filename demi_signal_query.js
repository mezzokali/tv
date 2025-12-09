require('dotenv').config();

const { Pool } = require('pg');

// 查询脚本：从 PostgreSQL 的 demi_signal 表中按条件查看最近 N 条记录
async function queryDemiSignal() {
  const pgPool = new Pool({
    host: process.env.PG_HOST || '127.0.0.1',
    port: Number(process.env.PG_PORT || 5432),
    user: process.env.PG_USER || 'postgres',
    password: process.env.PG_PASSWORD || '',
    database: process.env.PG_DATABASE || 'demi_signal',
  });

  // 简单参数：可以按需改成从命令行读取
  const symbol = process.env.DEMI_QUERY_SYMBOL || 'BINANCE:BTCUSDT.P';
  const timeframe = process.env.DEMI_QUERY_TIMEFRAME || '3';
  const limit = Number(process.env.DEMI_QUERY_LIMIT || 10);

  console.log(`使用 PostgreSQL 数据库: ${process.env.PG_DATABASE || 'demi_signal'}`);
  console.log(`查询 symbol=${symbol}, timeframe=${timeframe}, limit=${limit}`);

  const client = await pgPool.connect();
  try {
    console.log('\n1. 查询最近记录（按 time 倒序）:');

    const sql = `
      SELECT
        symbol,
        timeframe,
        open_time,
        time,
        updated_at,
        "1",
        "Up_Trend",
        "UpTrend_Begins",
        "SuperTrend_Buy",
        "SuperTrend_Sell",
        "SuperTrend_Direction_Change",
        "plot_2",
        "Down_Trend",
        "DownTrend_Begins",
        "_2",
        "_3",
        "fill_0_colorer",
        "fill_1_colorer",
        "1_colorer"
      FROM demi_signal
      WHERE symbol = $1
        AND timeframe = $2
      ORDER BY time DESC
      LIMIT $3
    `;

    const params = [symbol, timeframe, limit];

    const start = Date.now();
    const res = await client.query(sql, params);
    const duration = Date.now() - start;

    console.log(`\x1b[32m[QUERY] 查询完成 ✅ 共返回 ${res.rowCount} 条记录，用时 ${duration} ms\x1b[0m`);

    if (res.rowCount === 0) {
      console.log('   ⚠️ 没有查询到记录');
    } else {
      res.rows.forEach((row, idx) => {
        console.log('------------------------------');
        console.log(`#${idx + 1}`, {
          symbol: row.symbol,
          timeframe: row.timeframe,
          open_time: row.open_time,
          time: row.time,
          Up_Trend: row.Up_Trend,
          Down_Trend: row.Down_Trend,
          SuperTrend_Buy: row.SuperTrend_Buy,
          SuperTrend_Sell: row.SuperTrend_Sell,
        });
      });
    }
  } catch (err) {
    console.error('❌ 查询出错:', err.message);
  } finally {
    client.release();
    await pgPool.end();
    console.log('\n🔚 PostgreSQL 连接池已关闭');
  }
}

queryDemiSignal().catch((err) => {
  console.error('未捕获错误:', err);
});
