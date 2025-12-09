require('dotenv').config();

const TradingView = require('./main');

// 简单测试脚本：输出单个币对、单个周期下指标的原始字段名和原始值
(async () => {
  const symbol = process.env.DEMI_TEST_SYMBOL || 'BINANCE:ARBUSDT.P';
  const timeframe = process.env.DEMI_TEST_TIMEFRAME || '3'; // 分钟

  if (!process.env.SESSION) {
    console.error('[ERROR][CONFIG] 请在 .env 中配置 SESSION');
    process.exit(1);
  }

  console.log(`\n[INIT] demi_signal_raw_test 启动，symbol=${symbol}, timeframe=${timeframe}m`);

  // 复用 demi_signal_test.js 中的指标信息
  const indicatorInfo = {
    name: '得米信号',
    pineId: 'PUB;abd7fbf983f94d28a6a223fb3dd6a199',
    version: 'last',
  };

  console.log('[INIT] 获取指标详情…');
  const indicatorDetails = await TradingView.getIndicator(
    indicatorInfo.pineId,
    indicatorInfo.version,
    process.env.SESSION,
    process.env.SIGNATURE
  );

  console.log('[INIT] 指标描述:', indicatorDetails.description);
  console.log('[INIT] Pine 版本:', indicatorDetails.pineVersion);
  console.log('[INIT] 指标输出变量 keys:', Object.keys(indicatorDetails.plots));

  const client = new TradingView.Client({
    token: process.env.SESSION,
    signature: process.env.SIGNATURE,
  });

  const chart = new client.Session.Chart();

  const tfMinutes = Number(timeframe);
  const tfMs = tfMinutes * 60 * 1000;
  const now = Date.now();
  const countback = 50; // 拉最近 50 根K
  const fromTs = now - countback * tfMs;

  console.log('[INIT] setMarket 参数:', {
    symbol,
    timeframe,
    from: Math.floor(fromTs / 1000),
    to: Math.floor(now / 1000),
  });

  chart.setMarket(symbol, {
    timeframe,
    from: Math.floor(fromTs / 1000),
    to: Math.floor(now / 1000),
  });

  const indicator = new chart.Study(indicatorDetails);

  let settled = false;
  const safeExit = () => {
    if (settled) return;
    settled = true;
    try {
      chart.delete();
    } catch {}
    try {
      client.end();
    } catch {}
    console.log('\n[EXIT] 测试结束');
    process.exit(0);
  };

  const timeoutMs = Number(process.env.DEMI_TEST_TIMEOUT_MS || 20000);
  const timer = setTimeout(() => {
    console.error(`[ERROR][TEST] 超时：${symbol} @ ${timeframe}m 在 ${timeoutMs}ms 内未收到 onUpdate`);
    safeExit();
  }, timeoutMs);

  indicator.onUpdate(() => {
    if (settled) {
      return;
    }

    try {
      const periods = indicator.periods;
      if (!periods || periods.length === 0) {
        console.log('[TEST] onUpdate 收到空 periods');
        return;
      }

      console.log(`\n[TEST] 收到 periods 长度: ${periods.length}`);

      // 取最后一根K线，通常是最新bar
      const last = periods[periods.length - 1];

      console.log('\n[TEST] 原始 period 对象结构:');
      try {
        console.log(JSON.stringify(last, null, 2));
      } catch {
        console.log(last);
      }

      // 如果存在 $values 数组，就按索引+plot 名称打印
      if (Array.isArray(last.$values)) {
        console.log('\n[TEST] $values 数组明细（index -> plotName -> rawValue）:');
        const plotKeys = Object.keys(indicatorDetails.plots || {});
        last.$values.forEach((v, idx) => {
          const plotName = plotKeys[idx] || `(未知plot index=${idx})`;
          console.log(`  [${idx}] ${plotName} =`, v);
        });
      } else {
        console.log('\n[TEST] period.$values 不是数组，当前值:', last.$values);
      }

      // 同时尝试直接按字段名访问几个重要字段
      const fieldNames = [
        'Up_Trend',
        'Down_Trend',
        'SuperTrend_Buy',
        'SuperTrend_Sell',
        'SuperTrend_Direction_Change',
        'plot_2',
      ];

      console.log('\n[TEST] 直接按字段名访问的原始值:');
      for (const name of fieldNames) {
        console.log(`  ${name} =`, last[name]);
      }

      clearTimeout(timer);
      safeExit();
    } catch (err) {
      console.error('[ERROR][TEST] onUpdate 处理异常:', err);
      clearTimeout(timer);
      safeExit();
    }
  });
})();
