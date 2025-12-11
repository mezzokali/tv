// test_kline_count.js
// 验证 TradingView API 的 from/to 参数实际返回的K线数量
require('dotenv').config();
const TradingView = require('./main');

const TEST_SYMBOL = 'BINANCE:BTCUSDT.P';
const TEST_TIMEFRAMES = ['3', '15', '60', '240'];

async function testKlineCount() {
  console.log('========================================');
  console.log('📊 TradingView K线数量验证测试');
  console.log('========================================\n');

  if (!process.env.SESSION) {
    console.error('❌ 请在 .env 文件中设置 SESSION 变量');
    return;
  }

  // 获取指标详情
  console.log('🔎 正在获取指标详情...');
  const indicatorDetails = await TradingView.getIndicator(
    'PUB;abd7fbf983f94d28a6a223fb3dd6a199',
    'last',
    process.env.SESSION,
    process.env.SIGNATURE
  );
  console.log(`✅ 指标: ${indicatorDetails.description}\n`);

  // 测试每个周期
  for (const timeframe of TEST_TIMEFRAMES) {
    await testOneTimeframe(timeframe, indicatorDetails);
  }

  console.log('\n========================================');
  console.log('✅ 测试完成！');
  console.log('========================================');
}

async function testOneTimeframe(timeframe, indicatorDetails) {
  console.log(`\n━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━`);
  console.log(`🔬 测试周期: ${timeframe}m`);
  console.log(`━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━`);

  const now = Date.now();

  // 测试1: 使用 range=300
  console.log('\n【测试1：使用 range 参数 - 请求300根K线】');
  const test1Options = {
    timeframe,
    range: 300,
    to: Math.floor(now / 1000),
  };

  console.log(`📏 参数: range=${test1Options.range}, to=${test1Options.to}`);
  console.log(`📏 预期: ${test1Options.range}根K线`);

  const result1 = await fetchAndCount(TEST_SYMBOL, test1Options, indicatorDetails);
  console.log(`📊 实际返回: ${result1.count}根K线`);
  console.log(`⚖️  差异: ${result1.count - 300}根 (${((result1.count / 300 - 1) * 100).toFixed(1)}%)`);
  if (result1.earliest && result1.latest) {
    console.log(`📅 时间跨度: ${result1.earliest} ~ ${result1.latest}`);
  }

  // 等待一下
  await sleep(2000);

  // 测试2: 使用 range=10（增量请求场景）
  console.log('\n【测试2：使用 range 参数 - 请求10根K线（模拟增量）】');
  const test2Options = {
    timeframe,
    range: 10,
    to: Math.floor(Date.now() / 1000),
  };

  console.log(`📏 参数: range=${test2Options.range}, to=${test2Options.to}`);
  console.log(`📏 预期: ${test2Options.range}根K线`);

  const result2 = await fetchAndCount(TEST_SYMBOL, test2Options, indicatorDetails);
  console.log(`📊 实际返回: ${result2.count}根K线`);
  console.log(`⚖️  差异: ${result2.count - 10}根 (${((result2.count / 10 - 1) * 100).toFixed(1)}%)`);
  if (result2.earliest && result2.latest) {
    console.log(`📅 时间跨度: ${result2.earliest} ~ ${result2.latest}`);
  }

  // 测试3: 使用 range=5（极小范围）
  console.log('\n【测试3：使用 range 参数 - 只请求5根K线】');
  const test3Options = {
    timeframe,
    range: 5,
    to: Math.floor(Date.now() / 1000),
  };

  console.log(`📏 参数: range=${test3Options.range}, to=${test3Options.to}`);
  console.log(`📏 预期: ${test3Options.range}根K线`);

  const result3 = await fetchAndCount(TEST_SYMBOL, test3Options, indicatorDetails);
  console.log(`📊 实际返回: ${result3.count}根K线`);
  console.log(`⚖️  差异: ${result3.count - 5}根 (${((result3.count / 5 - 1) * 100).toFixed(1)}%)`);
  if (result3.earliest && result3.latest) {
    console.log(`📅 时间跨度: ${result3.earliest} ~ ${result3.latest}`);
  }

  // 测试4: 不使用任何参数（测试默认值）
  console.log('\n【测试4：不指定 range - 测试默认返回数量】');
  const test4Options = {
    timeframe,
  };

  console.log(`📏 参数: 只有 timeframe（无 range, 无 to）`);
  console.log(`📏 预期: 默认值（应该是100根）`);

  const result4 = await fetchAndCount(TEST_SYMBOL, test4Options, indicatorDetails);
  console.log(`📊 实际返回: ${result4.count}根K线`);
  if (result4.earliest && result4.latest) {
    console.log(`📅 时间跨度: ${result4.earliest} ~ ${result4.latest}`);
  }
}

function fetchAndCount(symbol, options, indicatorDetails) {
  return new Promise((resolve, reject) => {
    const client = new TradingView.Client({
      token: process.env.SESSION,
      signature: process.env.SIGNATURE,
    });
    const chart = new client.Session.Chart();

    let settled = false;
    const timeout = setTimeout(() => {
      if (settled) return;
      settled = true;
      try { chart.delete(); } catch {}
      try { client.end(); } catch {}
      reject(new Error('Timeout after 30 seconds'));
    }, 30000);

    chart.onError((...err) => {
      if (settled) return;
      settled = true;
      clearTimeout(timeout);
      try { chart.delete(); } catch {}
      try { client.end(); } catch {}
      reject(new Error(err.join(' ')));
    });

    chart.setMarket(symbol, options);
    const indicator = new chart.Study(indicatorDetails);

    indicator.onUpdate(() => {
      if (settled) return;
      settled = true;
      clearTimeout(timeout);

      try {
        const periods = indicator.periods;
        const count = periods ? periods.length : 0;

        let earliest = null;
        let latest = null;
        let latestTimestamp = null;

        if (periods && periods.length > 0) {
          // 按时间排序
          const sorted = [...periods].sort((a, b) => a.$time - b.$time);
          const earliestPeriod = sorted[0];
          const latestPeriod = sorted[sorted.length - 1];

          earliest = new Date(earliestPeriod.$time * 1000).toISOString();
          latest = new Date(latestPeriod.$time * 1000).toISOString();
          latestTimestamp = latestPeriod.$time * 1000;
        }

        try { chart.delete(); } catch {}
        try { client.end(); } catch {}

        resolve({
          count,
          earliest,
          latest,
          latestTimestamp,
        });
      } catch (err) {
        try { chart.delete(); } catch {}
        try { client.end(); } catch {}
        reject(err);
      }
    });
  });
}

function sleep(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

// 运行测试
testKlineCount().catch(err => {
  console.error('\n❌ 测试失败:', err.message);
  process.exit(1);
});
