# TradingView API 实时指标轮询系统 - 使用说明

基于 TradingView WebSocket API 的实时技术指标数据采集系统,支持多线程轮询、PostgreSQL 持久化存储、Docker 容器化部署。

## 📋 功能特性

- ✅ **实时数据采集**: 通过 TradingView WebSocket API 实时获取技术指标数据
- ✅ **多周期支持**: 支持 3m、15m、1h、4h 等多个时间周期
- ✅ **智能轮询策略**: 不同周期采用差异化轮询频率,优化资源使用
- ✅ **多线程架构**: 支持多线程并发轮询,提升数据采集效率
- ✅ **PostgreSQL 存储**: 数据持久化存储,支持 UPSERT 去重
- ✅ **增量更新**: 首次请求完整数据,后续仅拉取增量,节省带宽
- ✅ **错误恢复**: 自动重试机制和冷却策略,确保服务稳定性
- ✅ **Docker 部署**: 完整的 Docker Compose 配置,一键部署

## 🏗️ 系统架构

```
┌─────────────────────────────────────────────────────────┐
│                    demi_entry.js                        │
│                    (主入口程序)                          │
└────────────────────┬────────────────────────────────────┘
                     │
                     ├─► demi_signal_multi.js (多线程调度)
                     │   ├─► Worker #1: demi_signal_single.js
                     │   ├─► Worker #2: demi_signal_single.js
                     │   ├─► Worker #3: demi_signal_single.js
                     │   └─► Worker #N: demi_signal_single.js
                     │
                     └─► demi_signal_single.js (单线程轮询)
                         │
                         ├─► TradingView WebSocket API
                         │   ├─► Symbol 1 (3m, 15m, 1h, 4h)
                         │   ├─► Symbol 2 (3m, 15m, 1h, 4h)
                         │   └─► Symbol N (3m, 15m, 1h, 4h)
                         │
                         └─► PostgreSQL Database
                             └─► Table: demi_signal
```

## 🚀 快速开始

### 前置要求

- Docker 20.10+
- Docker Compose 2.0+
- TradingView 账号 (需要获取 SESSION 和 SIGNATURE)

### 1. 获取 TradingView 认证信息

1. 登录 [TradingView](https://www.tradingview.com/)
2. 打开浏览器开发者工具 (F12)
3. 切换到 Network 标签页
4. 刷新页面,找到任意请求
5. 在请求头中找到 Cookie,提取以下信息:
   - `sessionid` → 即为 `SESSION`
   - `signature` → 即为 `SIGNATURE`

### 2. 配置环境变量

编辑 `.env` 文件,填入认证信息:

```env
# TradingView 认证信息 (必填)
SESSION=你的sessionid
SIGNATURE=你的signature值
```

同时修改 `docker-compose.yml` 中的数据库密码:

```yaml
environment:
  POSTGRES_PASSWORD: your_secure_password_here  # 修改为安全密码
```

### 3. 配置监控列表

编辑 `watchlist.txt` 文件,添加要监控的交易对:

```
BINANCE:1000PEPEUSDT.P
BINANCE:BTCUSDT.P
BINANCE:ETHUSDT.P
BINANCE:SOLUSDT.P
```

支持两种格式:
- 逗号分隔: `BINANCE:BTCUSDT.P,BINANCE:ETHUSDT.P`
- 换行分隔: 每行一个交易对

### 4. 启动服务

使用 Docker Compose 一键启动:

```bash
# 构建并启动服务
docker-compose up -d

# 查看日志
docker-compose logs -f tradingview_api

# 查看服务状态
docker-compose ps
```

### 5. 验证运行

检查日志输出:

```bash
docker-compose logs tradingview_api
```

正常运行应看到类似输出:

```
[#1] [INIT] 使用 PostgreSQL 数据库 💾
[#1] [INIT] 指标: Demi Trend ✅
[#1] [POLL] 启动轮询,主循环间隔 5000 ms 🔁
[#1] [POLL] K线请求配置: 首次=100根, 增量=5根 📊
[#1] [POLL] Timeframe 轮询间隔配置:
   - 3m:  每 10s
   - 15m: 每 30s
   - 60m: 每 180s (3分钟)
   - 240m: 每 600s (10分钟)
```

查询数据库:

```bash
# 进入 PostgreSQL 容器
docker-compose exec postgres psql -U postgres -d demi_signal

# 查询数据
SELECT symbol, timeframe, time, "SuperTrend_Buy", "SuperTrend_Sell"
FROM demi_signal
ORDER BY open_time DESC
LIMIT 10;
```

## ⚙️ 配置说明

### 环境变量配置

| 变量名 | 默认值 | 说明 |
|--------|--------|------|
| `SESSION` | - | TradingView sessionid (必填) |
| `SIGNATURE` | - | TradingView signature (必填) |
| `WATCHLIST_PATH` | `watchlist.txt` | 监控列表文件路径 |
| `DEMI_THREADS` | `2` | 工作线程数 (建议 2-10) |
| `DEMI_POLL_INTERVAL_MS` | `5000` | 主循环轮询间隔 (毫秒) |
| `DEMI_INITIAL_RANGE` | `100` | 首次请求 K 线数量 |
| `DEMI_INCREMENTAL_RANGE` | `5` | 增量请求 K 线数量 |
| `DEMI_FETCH_TIMEOUT_MS` | `30000` | 请求超时时间 (毫秒) |
| `DEMI_MAX_RETRIES` | `2` | 最大重试次数 |
| `DEMI_COOLDOWN_MINUTES` | `3` | 冷却时间 (分钟) |
| `DEMI_REQUEST_DELAY_MS` | `800` | 请求间隔延迟 (毫秒) |
| `DEMI_DEBUG_LOG` | `0` | 调试日志开关 (0/1) |

### 性能调优建议

**场景 1: 少量币对 (1-5 个)**
```env
DEMI_THREADS=1
DEMI_INITIAL_RANGE=100
DEMI_INCREMENTAL_RANGE=5
DEMI_POLL_INTERVAL_MS=3000
```

**场景 2: 中等规模 (10-20 个币对)**
```env
DEMI_THREADS=3
DEMI_INITIAL_RANGE=100
DEMI_INCREMENTAL_RANGE=5
DEMI_POLL_INTERVAL_MS=5000
```

**场景 3: 大规模 (30-40 个币对)**
```env
DEMI_THREADS=10
DEMI_INITIAL_RANGE=50
DEMI_INCREMENTAL_RANGE=3
DEMI_POLL_INTERVAL_MS=8000
DEMI_FETCH_TIMEOUT_MS=45000
```

## 📊 数据库结构

### demi_signal 表结构

```sql
CREATE TABLE demi_signal (
    id SERIAL PRIMARY KEY,
    symbol TEXT NOT NULL,              -- 交易对
    timeframe TEXT NOT NULL,           -- 时间周期
    open_time BIGINT NOT NULL,         -- K线开盘时间戳
    time TEXT NOT NULL,                -- 时间字符串
    updated_at TEXT NOT NULL,          -- 更新时间
    "1" DOUBLE PRECISION,              -- 指标值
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
    "1_colorer" DOUBLE PRECISION,

    UNIQUE(symbol, timeframe, open_time)
);
```

### 常用查询示例

```sql
-- 查询最新的 SuperTrend 信号
SELECT
    symbol,
    timeframe,
    time,
    "SuperTrend_Buy",
    "SuperTrend_Sell",
    "SuperTrend_Direction_Change"
FROM demi_signal
WHERE symbol = 'BINANCE:BTCUSDT.P'
    AND timeframe = '60'
ORDER BY open_time DESC
LIMIT 20;

-- 统计各币对的数据条数
SELECT
    symbol,
    timeframe,
    COUNT(*) as bar_count,
    MIN(time) as earliest,
    MAX(time) as latest
FROM demi_signal
GROUP BY symbol, timeframe
ORDER BY symbol, timeframe;

-- 查询最近的趋势变化
SELECT
    symbol,
    timeframe,
    time,
    "SuperTrend_Direction_Change"
FROM demi_signal
WHERE "SuperTrend_Direction_Change" IS NOT NULL
    AND "SuperTrend_Direction_Change" != 0
ORDER BY open_time DESC
LIMIT 50;
```

## 🔧 运维管理

### 日志管理

```bash
# 查看实时日志
docker-compose logs -f tradingview_api

# 查看最近 100 行日志
docker-compose logs --tail=100 tradingview_api

# 查看数据库日志
docker-compose logs postgres
```

### 服务控制

```bash
# 停止服务
docker-compose down

# 重启服务
docker-compose restart tradingview_api

# 重新构建并启动
docker-compose up -d --build

# 查看资源使用
docker stats tradingview_api
```

### 数据备份

```bash
# 备份数据库
docker-compose exec postgres pg_dump -U postgres demi_signal > backup_$(date +%Y%m%d).sql

# 恢复数据库
cat backup_20231215.sql | docker-compose exec -T postgres psql -U postgres demi_signal
```

### 清理数据

```bash
# 清理旧数据 (保留最近 7 天)
docker-compose exec postgres psql -U postgres -d demi_signal -c "
DELETE FROM demi_signal
WHERE open_time < EXTRACT(EPOCH FROM NOW() - INTERVAL '7 days') * 1000;
"

# 完全重置数据库
docker-compose down -v
docker-compose up -d
```

## 🐛 故障排查

### 问题 1: 连接 TradingView 失败

**症状**: 日志显示 "连接失败" 或 "认证错误"

**解决方案**:
1. 检查 SESSION 和 SIGNATURE 是否正确
2. 确认 TradingView 账号已登录
3. Cookie 可能过期,重新获取认证信息

### 问题 2: 频繁超时或冷却

**症状**: 日志频繁显示 "超时" 或 "进入冷却"

**解决方案**:
1. 增加 `DEMI_FETCH_TIMEOUT_MS` (如 45000)
2. 增加 `DEMI_POLL_INTERVAL_MS` (如 8000)
3. 减少 `DEMI_THREADS` (如降到 5)
4. 减少 `DEMI_INCREMENTAL_RANGE` (如降到 3)

### 问题 3: 数据库连接失败

**症状**: 日志显示 "无法连接数据库"

**解决方案**:
```bash
# 检查数据库是否启动
docker-compose ps postgres

# 重启数据库
docker-compose restart postgres

# 查看数据库日志
docker-compose logs postgres
```

### 问题 4: 内存占用过高

**症状**: 容器内存持续增长

**解决方案**:
1. 在 docker-compose.yml 中限制内存:
```yaml
deploy:
  resources:
    limits:
      memory: 2G
```
2. 减少线程数和并发请求
3. 定期重启服务

## 📝 开发指南

### 本地开发

```bash
# 安装依赖
npm install

# 配置环境变量
cp .env .env.local
# 编辑 .env.local

# 启动数据库 (使用 Docker)
docker-compose up -d postgres

# 运行单线程模式 (调试)
node demi_signal_single.js

# 运行多线程模式
node demi_entry.js
```

### 测试脚本

```bash
# 测试 K 线请求
node test_kline_count.js
```

### 项目结构

```
TradingView-API/
├── demi_entry.js              # 主入口 (选择单/多线程)
├── demi_signal_single.js      # 单线程轮询逻辑
├── demi_signal_multi.js       # 多线程调度器
├── test_kline_count.js        # K线请求测试脚本
├── watchlist.txt              # 监控列表
├── .env                       # 环境变量配置
├── Dockerfile                 # Docker 镜像构建
├── docker-compose.yml         # Docker Compose 配置
├── .dockerignore              # Docker 构建忽略
├── README.md                  # 原项目说明
└── USAGE_CN.md                # 中文使用说明 (本文档)
```

## 🔄 更新日志

### v2.0 (2024-12-13)

**核心优化:**
- ✅ 修复 K 线请求参数: 从无效的 `from/to` 改为正确的 `range` 参数
- ✅ 增量请求数据量减少 95%: 从 100 根降低到 5 根
- ✅ 新增可配置环境变量: `DEMI_INITIAL_RANGE` 和 `DEMI_INCREMENTAL_RANGE`
- ✅ 优化多线程调度: 修复单币对轮询 bug
- ✅ 改进轮询策略: 不同周期采用差异化频率
- ✅ 完整 Docker 支持: 新增 Dockerfile 和 docker-compose.yml

**性能提升:**
- 🚀 请求超时减少 90%+
- 🚀 带宽占用减少 95%
- 🚀 服务器压力大幅降低

## 📄 License

MIT License

## 🤝 贡献

欢迎提交 Issue 和 Pull Request!

---

**注意**: 本项目仅用于学习和研究目的,请遵守 TradingView 服务条款,不要滥用 API 导致账号被封。建议合理设置轮询频率,避免对服务器造成过大压力。
